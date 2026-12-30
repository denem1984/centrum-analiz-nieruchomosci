import { streetName } from "../../location/shared.js";
import { wholeCity } from "../../location/start-client.js";

// Szablony eksportu AMRON. Kolumny rozpoznajemy po nagłówkach, więc nazwa pliku jest dowolna.
const unitArea = "Powierzchnia użytkowa lokalu [m²]";
const landArea = "Powierzchnia gruntu ogółem [m²]";
export const AMRON_TYPES = Object.freeze({
  LM: { label: "Lokal mieszkalny", area: unitArea },
  LNM: { label: "Lokal niemieszkalny", area: unitArea },
  NK: { label: "Nieruchomość komercyjna", area: landArea },
  GNZ: { label: "Grunt niezabudowany", area: landArea },
});
const SHEET = "Dane podstawowe";
const REQUIRED = ["Typ nieruchomości", "Data transakcji/wyceny", "Cena/wartość", "TERYT", "Miejscowość"];
const key = (value) => String(value ?? "").normalize("NFKC").toLocaleLowerCase("pl").replace(/\s+/g, " ").trim();
const areaNumber = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });

function numberOf(value) {
  const number = typeof value === "number" ? value : Number(String(value ?? "").replace(/\s/g, "").replace(",", ".") || NaN);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function amronDate(value) {
  if (typeof value === "number" && value > 0) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000).toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim(), polish = /^(\d{1,2})[.-](\d{1,2})[.-](\d{4})/.exec(text);
  if (polish) return [polish[3], polish[2].padStart(2, "0"), polish[1].padStart(2, "0")].join("-");
  return /^\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? "";
}

export function parseAmron(xlsx, data, type) {
  const template = AMRON_TYPES[type];
  let book;
  try { book = xlsx.read(new Uint8Array(data), { type: "array" }); }
  catch { throw new Error("Nie udało się odczytać pliku Excel."); }
  const name = book.SheetNames.find(sheet => key(sheet) === key(SHEET)) ?? book.SheetNames[0];
  const [headers = [], ...rows] = xlsx.utils.sheet_to_json(book.Sheets[name] ?? {}, { header: 1, defval: "", blankrows: false });
  const columns = new Map(headers.map((header, index) => [key(header), index]));
  const missing = REQUIRED.filter(header => !columns.has(key(header)));
  if (missing.length) throw new Error("To nie jest plik z AMRON. Brakuje kolumn: " + missing.join(", ") + ".");
  const items = [], repeats = new Map();
  for (const row of rows) {
    const cell = header => row[columns.get(key(header))] ?? "";
    const text = header => String(cell(header)).trim();
    if (!text("TERYT") && !text("Miejscowość")) continue;
    const kind = text("Typ nieruchomości");
    if (kind.split(/\s*-\s*/)[0].toUpperCase() !== type) throw new Error("Wybrano: " + template.label + ". W pliku jest: " + (kind || "brak typu") + ".");
    const [terc = "", simc = "", ulic = ""] = text("TERYT").split("/").map(part => part.trim());
    const area = numberOf(cell(template.area));
    const item = {
      terc, simc, ulic, place: text("Miejscowość"), street: text("Ulica"), number: text("Numer budynku"),
      price: String(numberOf(cell("Cena/wartość")) ?? ""), date: amronDate(cell("Data transakcji/wyceny")),
      area: area == null ? "" : areaNumber.format(area) + " m²",
    };
    // Ten sam plik wczytany drugi raz nie powiela pozycji, a dwa takie same wiersze w pliku zostają.
    const base = JSON.stringify(["amron", type, item]);
    repeats.set(base, (repeats.get(base) ?? 0) + 1);
    items.push({ ...item, key: base + "#" + repeats.get(base) });
  }
  if (!items.length) throw new Error("Plik nie zawiera nieruchomości.");
  return items;
}

export function amronTitle({ place, street, number }) {
  return [place + (street ? "," : ""), street, number].filter(Boolean).join(" ");
}

// Tego adresu nie ma, więc ponowne pytanie nic nie zmieni.
const notFound = message => Object.assign(new Error(message), { notFound: true });

// Najpierw dokładny adres, potem ulica, na końcu miejscowość — zawsze po kodach TERYT.
export async function locateAmron(client, item, signal) {
  const province = item.terc.slice(0, 2);
  const places = /^\d{2}$/.test(province) ? await client.places(province) : [];
  const row = wholeCity(places, places.find(([simc]) => simc === item.simc));
  if (!row) throw notFound("Nie znaleziono miejscowości z pliku.");
  const place = { simc7: row[0], name: row[1], terc7: row[2] };
  const code = item.ulic && (await client.streets(province, row[0])).find(([ulic]) => ulic === item.ulic);
  const street = code ? { ulic5: code[0], name: code[1] } : null;
  const attempts = [];
  if (item.number && (street || !item.street)) attempts.push([{ ulic5: null, ...street, number: item.number }, ""]);
  if (street) attempts.push([street, "Punkt orientacyjny ulicy"]);
  attempts.push([null, "Punkt orientacyjny miejscowości"]);
  for (const [target, precision] of attempts) {
    const point = await client.address(place, target, signal);
    if (!point) continue;
    const title = amronTitle({ place: place.name, street: streetName(street) || item.street, number: item.number });
    return { point: [point.lat, point.lon], title, detail: [item.area, precision].filter(Boolean).join(" · ") };
  }
  throw notFound("Brak położenia w usłudze adresowej.");
}

// Po cztery adresy naraz, aby nie obciążać usługi. Po serii błędów czekamy i pytamy tylko o brakujące.
export async function locateAll(items, locate, { onFound, onMissing, onWait, pause, signal, parallel = 4, maxErrors = 6, passes = 3 }) {
  let waiting = [...items];
  for (let pass = 1; waiting.length; pass += 1) {
    const queue = waiting;
    let errors = 0;
    waiting = [];
    const worker = async () => {
      while (queue.length && errors < maxErrors && !signal.aborted) {
        const item = queue.shift();
        try {
          const location = await locate(item);
          errors = 0;
          if (!signal.aborted) onFound(item, location);
        } catch (error) {
          if (signal.aborted) return;
          if (error.notFound) {
            errors = 0;
            onMissing(item, error);
          } else {
            errors += 1;
            waiting.push(item);
          }
        }
      }
    };
    await Promise.all(Array.from({ length: parallel }, worker));
    waiting.push(...queue);
    if (signal.aborted || !waiting.length) return;
    if (pass === passes) {
      for (const item of waiting) onMissing(item, null);
      return;
    }
    onWait(waiting.length);
    await pause();
    if (signal.aborted) return;
  }
}
