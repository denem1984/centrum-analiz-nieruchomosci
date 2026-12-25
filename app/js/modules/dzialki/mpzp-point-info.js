// Odczyt odpowiedzi GetFeatureInfo o planie miejscowym. Usługi zwracają te same treści w różnych układach i pod różnymi nazwami pól.
// Wyłącznie tekst i adresy https; obcy HTML nigdy nie trafia na stronę.
import { lowered } from "./pog-acts.js";

export const GENERIC_TITLE = "Miejscowy plan zagospodarowania przestrzennego";

const TITLE = ["nazwampzp", "nazwaplanu", "nazwapelnaplan", "nazwaoficjalna", "tytul", "nazwaplan", "tytulakt"];
const ACT = ["uchwalenie", "nruchwaly", "numeruchwaly", "uchwala", "nruchwala", "nruchwuc", "nruchuch", "nruchw", "uchwnr"];
const SYMBOL = ["oznaczenie", "identyfikatorterenu", "symbol", "symbolwplanie", "symprzeznr", "nrterel", "symbolter", "sygnplan", "oznaczenieterenu", "oznaczeniewplanie", "funsymb", "oznraster", "oznteren"];
const USE = ["opisoznac", "przeznaczenie", "nazwaterenu", "opisterenu", "symbolterenu", "funkcjaop", "przeznacz", "opisprzez", "opisprzezn", "ternazwa", "funnazwa", "przezn", "podstawoweprzeznaczenie"];
const STATUS = ["statusplanu", "status", "state", "statusterenu", "etapszcz", "statustitle", "statusnazwa", "statusakt"];
const LINKS = [["Uchwała", "tekstuchwaly"], ["Tekst jednolity", "tekstjednolity"], ["Dokument planu", "www", "link", "linkdotekstu", "linkdouchwaly", "uchwalaodn", "bip", "linkdobi", "laczedodokumentu1"],
  ["Ustalenia dla terenu", "linkdokartyterenu", "txtustsz"], ["Rysunek planu", "rysuneklink", "laczedorysunku"], ["GML", "laczegml", "gml", "laczedoplikugml"]];

export function plainText(raw) {
  const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return raw.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]*>/g, "").replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[0-9a-f]+);/gi, (original, entity) => {
    if (entity[0] !== "#") return entities[entity.toLowerCase()];
    const code = Number(entity.slice(1).replace(/^x/i, "0x"));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  }).trim();
}

const fieldName = raw => plainText(raw).toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[^a-z0-9]/g, "");
const ENGLISH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isoDate = (day, month, year) => [year, String(month + 1).padStart(2, "0"), day.padStart(2, "0")].join("-");
// Sosnowiec: część tekstów miasto zakodowało dwa razy, np. „KONSTANTYNĂ“W”. Litery da się odtworzyć dokładnie, a nieczytelny znak zostaje bez zmian.
const BYTES = new Map(Array.from({ length: 256 }, (_, byte) => [new TextDecoder("windows-1250").decode(Uint8Array.of(byte)), byte]));
const readable = text => text.replace(/[ÄĂĹ].|â€./gu, found => {
  const bytes = [...found].map(letter => BYTES.get(letter));
  if (bytes.includes(undefined)) return found;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes)); } catch { return found; }
});
function fieldValue(raw) {
  const value = readable(plainText(raw)).replace(/\s+/g, " ");
  // GeoServer Świdnicy zapisuje datę jako „2010 Jun 16 00:00:00”.
  const [, year, month, day] = value.match(/^(\d{4}) ([A-Z][a-z]{2}) (\d{1,2}) [\d:]{8}$/) ?? [];
  if (ENGLISH.includes(month)) return isoDate(day, ENGLISH.indexOf(month), year);
  return /^(?:null|n;)$/i.test(value) ? "" : value;
}

function tableRecords(html) {
  const records = [];
  let layer = "";
  for (const [table] of html.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row =>
      [...row[1].matchAll(/<(t[dh])\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => ({ head: /^th$/i.test(cell[1]), text: cell[2] })));
    // Układ pionowy: w każdym wierszu nazwa pola i jego wartość.
    if (rows.length && rows.every(cells => cells.length === 2 && cells[0].head && !cells[1].head)) {
      const record = new Map(rows.map(([name, value]) => [fieldName(name.text), fieldValue(value.text)]));
      if (record.has("layer")) { layer = record.get("layer"); record.delete("layer"); }
      if (record.size) records.push(record.set("layer", layer));
      continue;
    }
    // Częstochowa: ten sam układ bez nagłówków. Nazwa kończy się dwukropkiem, a dokument jest odnośnikiem.
    if (rows.length && rows.every(cells => cells.length === 2 && /:$/.test(plainText(cells[0].text)))) {
      records.push(new Map(rows.map(([name, value]) => [fieldName(name.text), fieldValue(value.text.match(/<a\s[^>]*href="(https:[^"]+)"/i)?.[1] ?? value.text)])));
      continue;
    }
    const names = rows.shift()?.map(cell => fieldName(cell.text)) ?? [];
    for (const cells of rows) {
      const record = new Map();
      cells.forEach((cell, i) => { if (names[i] && !record.get(names[i])) record.set(names[i], fieldValue(cell.text)); });
      records.push(record);
    }
  }
  return records;
}

// Świętokrzyskie: <Attribute Name="Tytuł">…</Attribute>; „Oznaczenie” jest tu numerem planu, a nie terenu.
function gmlRecords(xml) {
  return [...xml.matchAll(/<gml:featureMember\b[^>]*>([\s\S]*?)<\/gml:featureMember>/gi)].map(([, member]) => {
    const record = new Map([...member.matchAll(/<Attribute\s+Name="([^"]*)"([^>]*?)(?:\/>|>([\s\S]*?)<\/Attribute>)/gi)].map(([, name, rest, value = ""]) =>
      [fieldName(name), fieldValue(rest.match(/xlink:href="(https:[^"]*)"/i)?.[1] ?? value)]));
    record.delete("oznaczenie");
    return record;
  });
}

// Warszawa: <ROW><FUN_NAZWA>…</FUN_NAZWA>…</ROW>
const rowRecords = xml => [...xml.matchAll(/<ROW\b[^>]*>([\s\S]*?)<\/ROW>/g)].map(([, row]) =>
  new Map([...row.matchAll(/<([A-Z_0-9]+)>([\s\S]*?)<\/\1>/g)].map(([, name, value]) => [fieldName(name), fieldValue(value)])));

// Katowice: teren i plan to osobne wiersze połączone numerem planu. „97: 2009-01-10” znaczy, że od tego dnia fragment planu zastąpił plan nr 97.
// Data wygaśnięcia planu dotyczy tu tylko takich fragmentów: miasto usuwa je z obszaru, a reszta planu nadal obowiązuje.
const REPLACED = "datywygasnieciaczesciplanu";
function linkedRecords(records, today) {
  const acts = records.filter(record => record.has(REPLACED));
  if (!acts.length) return records;
  const newer = new Set(acts.filter(act => dateValue(act.get("datawejscia")) <= today).map(act => act.get("nrrejestru")));
  const known = new Set(acts.map(act => act.get("planid")));
  return [...acts.filter(act => ![...act.get(REPLACED).matchAll(/(\d+)\s*:/g)].some(([, number]) => newer.has(number))).flatMap(act => {
    const short = act.get("nazwaskroconaplanu"), document = act.get("linkdoplanu") ?? "";
    // Nowsze plany mają zamiast nazwy skrót „<Murcki>”.
    if (short && !short.startsWith("<")) act.set("nazwaplanu", short.replace(/^miejscowy planu\b/i, "Miejscowy plan"));
    // Dokumenty miasta otwierają się tylko przez https. Pozostałe odnośniki prowadzą do strony głównej BIP.
    if (/\/Attachments\//.test(document)) act.set("linkdouchwaly", document.replace(/^http:/, "https:"));
    const zones = records.filter(record => !record.has(REPLACED) && record.get("planid") === act.get("planid"));
    return zones.length ? zones.map(zone => new Map([...zone, ...act])) : [act];
  }), ...records.filter(record => !record.has(REPLACED) && !known.has(record.get("planid")))];
}

// Bielsko-Biała: teren podaje numer planu („51, 190” to plan i jego zmiana), a akt ma ten numer w identyfikatorze „051_G_2”.
// Akt bez daty obowiązywania jest dopiero przygotowywany.
function terrainRecords(records) {
  const acts = records.filter(record => record.get("fid")?.startsWith("aktplanowaniaprzestrzennego"));
  const terrains = records.filter(record => record.has("nazwajedn"));
  for (const act of acts) if (!act.get("obowiazujeod")) act.set("status", "projekt");
  for (const terrain of terrains) {
    const use = terrain.get("uwagi");
    terrain.set("oznaczenie", terrain.get("nazwajedn")).set("status", terrain.get("stan")).set("przeznaczenie", /\p{L}{3}/u.test(use ?? "") ? lowered(use) : "");
  }
  const numbers = terrain => (terrain.get("lp") ?? "").split(/\D+/).filter(Boolean).map(Number);
  const own = act => act.get("status") ? [] : terrains.filter(terrain => numbers(terrain).includes(parseInt(act.get("lokalnyid"), 10)));
  const joined = new Set(acts.flatMap(own));
  return [...acts.flatMap(act => own(act).length ? own(act).map(terrain => new Map([...terrain, ...act])) : [act]), ...records.filter(record => !acts.includes(record) && !joined.has(record))];
}

// Gdynia: numer i data uchwały są tylko na końcu tytułu planu.
const MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
const DAY = "(\\d{1,2})\\s+(\\p{L}+)\\s+(\\d{4})(?!\\d)";
function polishDate(day, month, year) {
  const index = MONTHS.indexOf(month?.toLowerCase());
  return index < 0 ? "" : isoDate(day, index, year);
}
function enactedTitle(title = "") {
  const [, name, number, day, month, year] = title.match(/^(.+?),?\s+uchwalon\p{L}+\s+uchwałą\s+nr\s+(\S+)\s+Rady\s.+?\sz dnia\s+(\d{1,2})\s+(\p{L}+)\s+(\d{4})\s*r\.?$/iu) ?? [];
  const data = polishDate(day, month, year);
  return data ? { tytul: name, uchwala: number, data } : null;
}

// „w sprawie uchwalenia miejscowego planu…” → „Miejscowy plan…”
function subjectTitle(text = "") {
  const subject = text.match(/\bw sprawie:?\s+(?:uchwalenia\s+)?((?:zmiany\s.*?)?miejscow(?:ego planu|ych planów)\s.+)$/i)?.[1];
  if (!subject) return "";
  return subject.replace(/miejscow(ego planu|ych planów) zagospodarowania przestrzennego/gi, found => found.toLowerCase())
    .replace(/^zmiany\s/i, "Zmiana ").replace(/^miejscowego planu/, "Miejscowy plan").replace(/^miejscowych planów/, "Miejscowe plany")
    .replace(/^(Miejscowy plan zagospodarowania przestrzennego (?:obejmując|zmieniając))ego\b/, "$1y").replace(/\s*\.$/, "");
}

// Częstochowa: uchwała o planie stoi w osobnym polu, bo tytuł bywa uchwałą o przystąpieniu do planu. „Data” to data podkładu mapowego.
function resolutionRecords(records) {
  const acts = records.filter(record => record.has("tytuluchwaly"));
  const joined = new Set();
  for (const act of acts) {
    const text = act.get("tytuluchwaly"), title = subjectTitle(text);
    const number = text.match(/^uchwała\s+nr\s+(\S+)/i)?.[1];
    const [, ...day] = text.match(new RegExp("\\sz dnia\\s+" + DAY, "iu")) ?? [];
    if (!number || !title || /przystąpieni/i.test(text)) { act.set("status", "projekt"); continue; }
    act.set("nazwaplanu", title).set("nruchwaly", number).set("datauchwalenia", polishDate(...day));
    act.delete("data");
    // Data obowiązywania wcześniejsza od uchwały należy do innego aktu. Bez czytelnej daty uchwały nie da się tego sprawdzić.
    if (!act.get("datauchwalenia") || dateValue(act.get("obowiazujeod")) < act.get("datauchwalenia")) act.delete("obowiazujeod");
    if (!/tekstu jednolitego/i.test(text)) continue;
    // Tekst jednolity ogłasza ten sam plan pod nowym numerem. Planem jest uchwała, której dotyczy.
    const own = act.get("tytulalternatywny")?.match(/uchwały\s+nr\s+(\S+)/i)?.[1];
    act.set("tekstjednolity", act.get("tekstuchwaly")).set("nruchwaly", own);
    for (const field of ["datauchwalenia", "obowiazujeod", "tekstuchwaly", "gml"]) act.delete(field);
    const base = acts.find(other => other !== act && own && other.get("tytuluchwaly").includes(own) && !other.has("tekstjednolity"));
    if (base) { base.set("tekstjednolity", act.get("tekstjednolity")); joined.add(act); }
  }
  return records.filter(record => !joined.has(record));
}

// Sosnowiec: teren i zasięg planu to osobne wiersze. Nazwa planu bywa w nich zapisana inaczej, więc łączy je numer i rok uchwały.
// O późniejszych zmianach planu mówi tylko nazwa zasięgu: „… wraz ze zmianą U. 480/XXXI/2026”.
const CHANGES = "#zmiany";
const actKey = record => record.get("nruchw")?.match(/^(\d+)\/[IVXLCDM]+\/(\d{4})$/)?.slice(1).join("/");
function extentRecords(records) {
  const extents = records.filter(record => record.has("nruchwd") && record.has("typoprac"));
  const terrains = records.filter(record => record.has("nruchwd") && record.has("symbol"));
  const joined = new Set();
  for (const extent of extents) {
    const [, name, changes = ""] = (extent.get("nazwa") ?? "").match(/^(.*?)(?:\s+wraz(?:\s+ze zmianą(.*))?)?$/);
    const acts = [...new Set(changes.match(/\d+\/[IVXLCDM]+\/\d{4}/g))].map(nr => ({ nr }));
    extent.set("nazwa", name).set("datauchwalenia", dateValue(extent.get("data")));
    if (acts.length) extent.set(CHANGES, [{ nazwa: "Zmieniony przez", akty: acts }]);
    for (const terrain of terrains) {
      if (!actKey(extent) || actKey(terrain) !== actKey(extent)) continue;
      for (const field of ["nruchw", "datauchwalenia", CHANGES]) terrain.set(field, extent.get(field));
      if (/\ufffd|ďż˝/.test(terrain.get("nazwa") ?? "")) terrain.set("nazwa", name);
      joined.add(extent);
    }
  }
  return records.filter(record => !joined.has(record));
}

function dateValue(value = "") {
  const iso = value.match(/^(\d{4})[-/.](\d\d)[-/.](\d\d)/);
  const polish = value.match(/^(\d\d)[./-](\d\d)[./-](\d{4})/);
  return iso ? iso.slice(1).join("-") : polish ? polish.slice(1).reverse().join("-") : "";
}

const withoutTime = value => value?.replace(/[T,\s]+\d\d:\d\d\S*$/, "") || undefined;
// „1 MN” + „1 MN - teren zabudowy” → „1 MN – teren zabudowy”
function zoneText(symbol, use) {
  if (!symbol || !use || symbol === use) return symbol || use || "";
  return symbol + " – " + (use.startsWith(symbol + " - ") ? use.slice(symbol.length + 3) : use);
}

// iGeoMap odpowiada na punkt bez planu szablonem strony, w którym jest tylko kodowanie znaków.
export const emptyTemplate = html => /^\s*<html>\s*<head>\s*<meta http-equiv="Content-Type"[^>]*>\s*<\/head>\s*<body>\s*<\/body>\s*<\/html>\s*$/i.test(html);

function knownEmpty(text) {
  return !text.trim() || emptyTemplate(text) || /<html>\s*<body\s*\/>\s*<\/html>\s*$/i.test(text) || (!/<table\b/i.test(text) && /brak wyniku dla wskazanego obszaru/i.test(text))
    || (/xmlns:esri_wms=["']http:\/\/www\.esri\.com\/wms["']/i.test(text) && /<body>\s*<\/body>/i.test(text))
    || (/<title>\s*Geoserver GetFeatureInfo output\s*<\/title>/i.test(text) && /<body>\s*<\/body>/i.test(text))
    || (/<title>\s*GetFeatureInfo results\s*<\/title>/i.test(text) && /<th\b[^>]*>Layer<\/th>/i.test(text))
    || /<FeatureCollection\b[^>]*(?:\/>|>\s*<\/FeatureCollection>)/i.test(text)
    || /<GetFeatureInfo_Result\b/.test(text);
}

export function nationalPointPlans(text) {
  if (/<(?:\w+:)?(?:ServiceException|ExceptionReport)/i.test(text)) throw new Error("Usługa planu zwróciła błąd.");
  const today = new Date().toISOString().slice(0, 10);
  const records = /<GetFeatureInfo_Result\b/.test(text) ? rowRecords(text) : /<gml:featureMember\b/i.test(text) ? gmlRecords(text) : extentRecords(resolutionRecords(terrainRecords(linkedRecords(tableRecords(text), today))));
  if (!records.length) {
    if (knownEmpty(text)) return [];
    throw new Error("Nierozpoznana informacja punktowa KIMPZP.");
  }
  const plans = new Map(), zonesByAct = new Map();
  let ignored = 0;
  for (const record of records) {
    const get = names => names.map(name => record.get(name)).find(Boolean);
    const status = /\p{L}{3}/u.test(get(STATUS) ?? "") ? get(STATUS).replace(/^obowi[aą]zuj(?:[aą]cy|e)$/i, "obowiązujący") : undefined;
    const end = dateValue(get(["obowiazujedo", "waznedo", "datawygasniecia", "wersjado"]));
    // „dod_info” to dodatkowe strefy (np. ochrona wód), a nie przeznaczenie terenu.
    if (/^dod_info/.test(record.get("layer") ?? "") || (end && end < today) || /nie\s?obowi|uchylon|archiw|nieaktual|projekt|opracow/i.test(status ?? "")) { ignored++; continue; }
    const enacted = enactedTitle(get(TITLE));
    const uchwala = ACT.map(name => record.get(name)).find(value => /\d/.test(value ?? "") && !/\.[a-z]\w{2,3}$|^https?:/i.test(value))
      || get(["dokumentuchwalajacy"])?.match(/\bnr\s+([A-Z\d][A-Z\d/.-]+)/i)?.[1]
      || (/^[IVXLCDM]+\/\d+/.test(record.get("numer") ?? "") ? record.get("numer") : undefined) || enacted?.uchwala;
    const name = uchwala && record.get("nazwa");
    const tytul = enacted?.tytul || get(TITLE) || subjectTitle(get(["wsprawie", "nazwa2"])) || (name && !/plan|m\.?p\.?z\.?p/i.test(name) ? "Miejscowy plan – " + name : name) || undefined;
    const use = get(USE) || (/^mpzp(?:$|_przeznaczenie)/.test(record.get("layer") ?? "") ? record.get("opis") : "");
    const zone = zoneText(get(SYMBOL), use);
    const act = JSON.stringify([uchwala, record.get("numerplanu")]);
    const plan = { act, tytul, uchwala, zone, status,
      data: withoutTime(get(["datauchwalenia", "datauchwalenie", "uchwaladata", "datauchu", "uchwd", "zdnia"])) || enacted?.data,
      obowiazujeOd: get(["dataobowiazywania", "datawejsciawzycie"])
        || dateValue(get(["obowiazujeod", "obowiazuje", "dataobow", "dataob", "wazneod", "obowd", "datawejscia", "datawejscie", "dwejscia"])) || undefined,
      links: LINKS.map(([label, ...names]) => ({ label, href: names.map(name => record.get(name)).find(href => href?.startsWith("https://")) })).filter(link => link.href),
      ...(record.get(CHANGES) ? { zmiany: record.get(CHANGES) } : {}) };
    if (tytul) plans.set(JSON.stringify([tytul, uchwala || "", zone]), plan);
    else if (zone) zonesByAct.set(act, [...(zonesByAct.get(act) ?? []), plan]);
  }
  // Usługa może podać ten sam plan dwa razy: przy terenie i przy granicy planu.
  const bare = title => title.replace(/^Miejscowy plan – /, "");
  for (const [key, plan] of [...plans]) {
    const full = !plan.zone && plan.uchwala && [...plans.values()].find(other => other.zone && other.uchwala === plan.uchwala && bare(other.tytul) === bare(plan.tytul));
    if (!full) continue;
    full.data ||= plan.data;
    full.obowiazujeOd ||= plan.obowiazujeOd;
    full.links.push(...plan.links.filter(link => !full.links.some(item => item.href === link.href)));
    plans.delete(key);
  }
  // Punkt na granicy terenów: jeden plan z dwoma oznaczeniami, a nie dwa plany.
  for (const [key, plan] of [...plans]) {
    const first = plan.zone && plan.uchwala && [...plans.values()].find(other => other.zone && other.act === plan.act && other.tytul === plan.tytul && other.status === plan.status);
    if (!first || first === plan) continue;
    first.zone += "; " + plan.zone;
    first.links.push(...plan.links.filter(link => !first.links.some(item => item.href === link.href)));
    plans.delete(key);
  }
  const titled = new Set([...plans.values()].map(plan => plan.act));
  // Teren bez numeru uchwały należy do planu tylko wtedy, gdy w tym punkcie jest jeden plan.
  if (titled.size === 1) for (const [act, zones] of [...zonesByAct]) if (!titled.has(act) && !zones[0].uchwala) {
    const [only] = titled;
    zonesByAct.set(only, [...(zonesByAct.get(only) ?? []), ...zones]);
    zonesByAct.delete(act);
  }
  // Usługa może podać samo przeznaczenie terenu, bez nazwy planu.
  for (const [act, zones] of zonesByAct) if (!titled.has(act)) plans.set(act, { ...zones[0], tytul: GENERIC_TITLE, zone: "" });
  if (!plans.size) {
    if (ignored === records.length) return [];
    throw new Error("Nierozpoznana informacja punktowa KIMPZP.");
  }
  return [...plans.values()].map(({ act, ...plan }) => ({ ...plan, zone: plan.zone || [...new Set((zonesByAct.get(act) ?? []).map(item => item.zone))].join(", ") }));
}

// rastry.gison.pl: krótka lista pól, akty rozdzielone linią kropek.
export function gisonPlans(html) {
  if (/ServiceException|MapServer Message/i.test(html)) throw new Error("Błąd gminnego WMS.");
  const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  if (!body.trim()) return [];
  const plans = [];
  for (const block of body.split(/\.{10,}/)) {
    const get = label => block.match(new RegExp("<b>\\s*" + label + "\\s*:?\\s*</b>\\s*:?([\\s\\S]*?)</?br", "i"))?.[1] ?? "";
    const tytul = plainText(get("NAZWA"));
    if (!tytul || !/^MPZP$/i.test(plainText(get("Typ")))) continue;
    const href = get("Uchwała").match(/href="(https:\/\/[^"]+)"/i)?.[1];
    plans.push({ tytul, uchwala: plainText(get("Numer uchwały")) || undefined, zone: "", data: dateValue(plainText(get("Data uchwalenia"))) || undefined,
      links: href ? [{ label: "Uchwała", href: plainText(href) }] : [] });
  }
  // Studium (SUIKZP) i plan ogólny (POG) to inne akty: rozpoznane, ale nie są planem miejscowym.
  if (!plans.length && /<b>/i.test(body) && !/<b>\s*Typ:?\s*<\/b>\s*:?\s*(?:SUIKZP|POG)\b/i.test(body)) throw new Error("Nierozpoznana odpowiedź gminnego WMS.");
  return plans;
}
