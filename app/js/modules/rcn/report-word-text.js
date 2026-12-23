import { updateMethod, updateText } from "./price-update.js";
import { gapSentence } from "./offers-gap.js";
import { trendParagraph } from "./report-word-chart.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RATE_COLUMN = "Cena/m² bud.*";
const NOTES_COLUMN = "Uwagi podobieństwa", SIMILARITY_COLUMN = "Podobieństwo";
const UNIT_AREA = {
  usable: "powierzchni użytkowej budynków",
  footprint: "powierzchni zabudowy",
  converted: "powierzchni przeliczonej",
};
const UNIT_METHOD = {
  usable: "powierzchnię użytkową budynków podaną w Rejestrze",
  footprint: "powierzchnię zabudowy; uwzględniono tylko domy z jedną kondygnacją",
  converted: "powierzchnię zabudowy, a przy więcej niż jednej kondygnacji przez powierzchnię zabudowy pomnożoną przez liczbę kondygnacji i 0,8",
};

function amount(value, unit) {
  const digits = unit === "zł" || value >= 1000 ? 0 : 2;
  return value.toLocaleString("pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" }) + "\u00a0" + unit;
}

// Podpis i opis powstają z tych samych danych co wykres.
export function priceChartText(series, { unit, homes = false, updated = false }) {
  const price = (unit === "zł" ? "ceny transakcji" : "ceny m²") + (updated ? " z aktów" : "");
  const markets = series.trend.some(({ label }) => label);
  const caption = (markets ? "Mediana " + price + " na rynku wtórnym i pierwotnym"
    : (unit === "zł" ? "Mediana " : "Średnia i mediana ") + price + " w czasie") + (homes ? " – budynki mieszkalne" : "");
  const trend = series.trend.filter(({ first, second }) => first != null && second != null).map(({ label, first, second }) => {
    const change = (second / first - 1) * 100;
    return (label ? label + ": mediana " : homes ? "Budynki mieszkalne: mediana " : "Mediana ") + price + " wynosiła " + amount(first, unit)
      + " w pierwszej połowie okresu i " + amount(second, unit) + " w drugiej ("
      + change.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }) + "%).";
  }).join(" ");
  return { caption, trend };
}

// Udogodnienia z opisu lokalizacji: nazwa w usłudze i nazwa w raporcie.
const AMENITIES = [
  ["placówki edukacyjne i opiekuńcze", "placówki edukacyjne i opiekuńcze"],
  ["handel i usługi codzienne", "sklepy i usługi"],
  ["komunikację publiczną", "komunikacja publiczna"],
  ["podstawowe usługi zdrowotne lub apteki", "apteki lub placówki zdrowia"],
  ["tereny zielone, rekreacyjne lub zbiorniki wodne", "tereny zielone lub woda"],
];
const surroundings = /^(?:W bezpośrednim otoczeniu, do około 500 m|W promieniu około 500 m od środka skupienia transakcji w miejscowości (.+?)), (rozpoznano|nie rozpoznano) (.+?)\. (?:Dalej|W dalszym otoczeniu), (.+?)\.(?= |$)/;

// Dalsze otoczenie dopisujemy tylko wtedy, gdy wnosi coś, czego nie ma bliżej.
function describeSurroundings(all, place, found, near, far) {
  const named = text => AMENITIES.filter(([name]) => text.includes(name)).map(([, name]) => name);
  const list = names => names.length > 1 ? names.slice(0, -1).join(", ") + " oraz " + names.at(-1) : names[0];
  const close = found === "rozpoznano" ? named(near) : [];
  const further = named(far).filter(name => !close.includes(name));
  if (!close.length && !further.length) return all;
  const centre = " od środka " + (place ? "skupienia transakcji w miejscowości " + place : "obszaru transakcji");
  return "Udogodnienia w promieniu " + (close.length ? 500 : 1200) + " m" + centre + ": " + list(close.length ? close : further) + "."
    + (close.length && further.length ? " Dodatkowo w promieniu 1200 m: " + list(further) + "." : "");
}

function rules({ kind, unit, trend, count, trimmed = 0, premisesHomes = 0, similarity = true, weights, byUnit = true, location, nearby, update, purpose }) {
  const trimmedText = trimmed ? " Pominięto transakcje z cenami skrajnymi: " + trimmed + "." : "";
  const list = [
    [/Rynekpierwotny/g, "Rynek pierwotny"],
    [/Rynekwtorny/g, "Rynek wtórny"],
    [/rynek: rynekPierwotny/g, "rynek: pierwotny"],
    [/rynek: rynekWtorny/g, "rynek: wtórny"],
    [/zprawem zwi[aą]zanym/g, "z prawem związanym"],
    [/dla lokalizacji analizowanym obszarze/, "dla wybranego obszaru"],
    [/Wszystkie (\d+) transakcji przyjętych do analizy dotyczą jednej miejscowości: /, (all, known) =>
      Number(known) < count ? "Miejscowość podano dla " + known + " z " + count + " transakcji: " : all],
    [/Przyjęte do analizy transakcje \((\d+)\) dotyczą (\d+) miejscowości/, (all, known, places) =>
      Number(known) < count ? "Miejscowość podano dla " + known + " z " + count + " transakcji. Dotyczą one " + places + " miejscowości" : all],
    [trendParagraph, () => trend],
    [surroundings, describeSurroundings],
    [/Poniższe wykresy pokazują zmianę średniej ceny jednostkowej w czasie oraz rozkład cen m² w przyjętym zbiorze transakcji\./,
      "Wykresy pokazują ceny w czasie oraz rozkład cen m²."],
  ];
  if (location) list.push(
    [/^Atrakcyjność lokalizacji oceniono na .*$/s, () => location.summary],
    [/oceniono osobno dla największych miejscowości, w promieniu/, "oceniono w promieniu"],
    [/od środka (?:obszaru|skupienia) transakcji/, () => "od " + location.centre],
  );
  list.push(
    [/(powierzchnia - \d+%, Lokalizacja - \d+%), Rynek - \d+%/, "$1"],
    [/(Podob\. oznacza ocenę.*na podstawie powierzchni), lokalizacji i rodzaju rynku/s, "$1 i lokalizacji"],
  );
  if (weights) list.push([/powierzchnia - \d+%, Lokalizacja - \d+%/, () => {
    const [area, place] = weights.map(value => Math.round(value) + "%");
    return "powierzchnia " + (byUnit ? "porównawcza " : "") + "- " + area + ", Lokalizacja - " + place;
  }]);
  if (nearby) list.push(
    [/(Wagi podobieństwa zastosowane.*)Lokalizacja - /s, "$1odległość od nieruchomości analizowanej - "],
    [/(Podob\. oznacza ocenę.*na podstawie powierzchni) i lokalizacji/s, "$1 i odległości (do 1,5 km)"],
  );
  if (weights && byUnit) list.push([/(Podob\. oznacza ocenę.*na podstawie powierzchni) i /s, "$1 porównawczej i "]);
  if (!similarity) list.push([/^Podobieństwo transakcji$/, ""], [/^Wagi podobieństwa zastosowane.*$/s, ""]);
  if (kind === "flats") list.push([/^Analizę oparto na transakcjach .*$/s, all => all
    + " Gdy Rejestr podaje tylko cenę całego aktu z kilkoma mieszkaniami, podzielono ją przez ich łączną powierzchnię."]);
  if (kind === "land") list.push(
    [/; cenę całej transakcji wykorzystano tylko wtedy, gdy obejmowała ona dokładnie jedną działkę\./,
      ". Gdy akt obejmuje kilka działek, cenę całego aktu podzielono przez ich łączną powierzchnię."],
    [/^Analizę oparto na transakcjach .*$/s, all => all + trimmedText],
  );
  if (purpose) list.push([/^Analizę oparto na transakcjach .*$/s, all => all + " Uwzględniono działki o przeznaczeniu: " + purpose + "."]);
  if (update) list.push(
    [/^(Analizę nieruchomości .*?)(?= (?:Średnia|Mediana) cen)/s, all => all + " Ceny zaktualizowano " + updateText(update) + "."],
    [/^Analizę oparto na transakcjach .*$/s, all => all + updateMethod(update,
    update.median && amount(update.median, unit === "none" ? "zł" : "zł/m²"))]);
  if (kind !== "built") return list;

  // Bez jednostki porównawczej raport nie podaje żadnej ceny za m².
  const rated = unit !== "none";
  list.push(
    // Działki analizowanej nieruchomości nie podaje się w module, więc te wiersze byłyby puste.
    [/^Powierzchnia gruntu(?: analizowanej nieruchomości)?$/, ""],
    [/Uwzględniono wyłącznie transakcje, w których wszystkie budynki są rodzaju: mieszkalny lub gospodarczy lub [^.]*\./i,
      "Uwzględniono budynki mieszkalne, także z garażem lub budynkami gospodarczymi, bez obiektów komercyjnych."],
    [/^Analizę oparto na transakcjach .*$/s, all => all + trimmedText
      + (premisesHomes ? " Dołączono domy sprzedane jako lokale: " + premisesHomes + "." : "")],
    [/ ?Raport nie wyznacza zweryfikowanej wartości.*$/s, ""],
    [/^Dlaczego raport nie wyznacza zweryfikowanej wartości$/, ""],
    [/^W przypadku nieruchomości zabudowanych cena transakcji obejmuje.*$/s, ""],
    [/^Do wyznaczenia zweryfikowanej wartości na podstawie ceny za m².*$/s, ""],
    [/^Rejestr nie podaje powierzchni użytkowej budynków dla transakcji w zbiorze.*$/s, ""],
    [/^\* Wskaźnik pomocniczy:.*$/s, ""],
    [/^Wskaźnik pomocniczy – liczba transakcji$/, ""],
    [/ \(wskaźnik pomocniczy: [^)]*\)$/, ""],
    [/Wskaźnik pomocniczy i przebieg cen/, "Przebieg cen"],
    [/Wynik porównania i ograniczenia analizy/, "Wynik porównania"],
    [/ Powierzchnię gruntu analizowanej nieruchomości porównano z sumą powierzchni działek w transakcjach\./, ""],
    [/liczbę i rodzaj budynków, kompletność danych o powierzchni budynków oraz rodzaj rynku/, "liczbę i rodzaj budynków oraz rodzaj rynku"],
    [/, a zbiór porównawczy dobrano według zbliżonej powierzchni gruntu, lokalizacji i rodzaju rynku, dlatego porównanie ma charakter orientacyjny\./, "."],
    [/ Dodatkowo, dla transakcji, w których Rejestr podaje powierzchnię użytkową budynków, wyznaczono wskaźnik pomocniczy.*$/s,
      rated ? " Cenę m² obliczono, dzieląc cenę całej nieruchomości przez " + UNIT_METHOD[unit] + "." : " Porównano ceny całych nieruchomości, bez jednostki porównawczej."],
    [/^Pomocniczy wskaźnik ceny łącznej .*?\(średnio ([^)]+)\).*$/s,
      (_, average) => rated ? "Cena całej nieruchomości w przeliczeniu na 1 m² " + UNIT_AREA[unit] + " wynosi średnio " + average + "." : ""],
    [/^Poniższe wykresy dotyczą wskaźnika pomocniczego.*$/s, rated
      ? "Wykresy pokazują cenę całej nieruchomości (gruntu wraz z budynkami) w przeliczeniu na 1 m² " + UNIT_AREA[unit] + "."
      : "Wykres pokazuje ceny całych nieruchomości (gruntu wraz z budynkami)."],
    [/^(Średnia|Mediana) cen[ay] łączn(?:a|ej) \/ m² budynków \(pomocniczo\)$/, (_, name) =>
      rated ? (name === "Średnia" ? "Średnia cena" : "Mediana ceny") + " za m² " + UNIT_AREA[unit] : ""],
  );
  if (!rated) list.push([/^Rozkład cen jednostkowych pozwala ocenić.*$/s, ""]);
  return list;
}

export function reportTextEditor(details) {
  const list = rules(details), { offers } = details;
  if (offers) list.push([/^Analizę nieruchomości .*$/s, all => all + gapSentence(offers)]);
  return text => list.reduce((value, [from, to]) => value.replace(from, to), text);
}

function writeText(node, edit) {
  const runs = Array.from(node.getElementsByTagNameNS(word, "t"));
  const text = runs.map(run => run.textContent).join("");
  const updated = text && edit(text.trim());
  if (!text || updated === text.trim()) return true;
  runs.forEach((run, index) => { run.textContent = index ? "" : updated; });
  return Boolean(updated);
}

const cells = (row) => Array.from(row.children).filter(node => node.localName === "tc");

// Szerokość usuniętej kolumny przejmuje kolumna z adresem.
function dropColumn(table, index, target) {
  const widen = (nodes, read) => {
    const [from, to] = [nodes[index], nodes[target]].map(read);
    if (from && to) to.setAttributeNS(word, "w:w", String(Number(to.getAttributeNS(word, "w")) + Number(from.getAttributeNS(word, "w"))));
    nodes[index].remove();
  };
  widen(Array.from(table.getElementsByTagNameNS(word, "gridCol")), node => node);
  for (const row of Array.from(table.children).filter(node => node.localName === "tr")) {
    widen(cells(row), node => node.getElementsByTagNameNS(word, "tcW")[0]);
  }
}

export function updateReportText(body, details) {
  const edit = reportTextEditor(details);
  const { unit, similarity = true } = details;
  // Tabela o podstawie wskaźnika ma sens tylko przy mieszanych jednostkach, a tu jednostka jest jedna.
  // Bez powierzchni nieruchomości podobieństwo wszystkich transakcji jest prawie takie samo.
  const blocks = [["Podstawa wskaźnika pomocniczego", "Wskaźnik pomocniczy dzieli cenę"],
    ...(similarity ? [] : [["Transakcje najbardziej zbliżone", "Podob. oznacza ocenę"]])];
  const dropped = [NOTES_COLUMN, ...(unit === "none" ? [RATE_COLUMN] : []), ...(similarity ? [] : [SIMILARITY_COLUMN])];
  let end = "";
  for (const node of Array.from(body.children)) {
    const text = node.localName === "p" ? node.textContent.trim() : "";
    end ||= blocks.find(([start]) => text.startsWith(start))?.[1] ?? "";
    if (end) {
      if (text.startsWith(end)) end = "";
      node.remove();
    } else if (node.localName === "p") {
      if (!writeText(node, edit)) node.remove();
    } else if (node.localName === "tbl") {
      const rows = Array.from(node.children).filter(row => row.localName === "tr");
      const find = name => cells(rows[0]).findIndex(cell => cell.textContent.trim() === name);
      for (const name of dropped) if (find(name) >= 0) dropColumn(node, find(name), 2);
      for (const [name, short] of [[RATE_COLUMN, "Cena/m²"], [SIMILARITY_COLUMN, "Podob."]]) {
        if (find(name) >= 0) writeText(cells(rows[0])[find(name)], () => short);
      }
      for (const row of rows) {
        cells(row).forEach((cell, index) => { if (!writeText(cell, edit) && !index) row.remove(); });
      }
    }
  }
}
