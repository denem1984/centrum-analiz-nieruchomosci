const rowId = Symbol("rcnRow");
let nextRowId = 0;
const numericFields = [
  "price", "area", "price_m2", "building_price_m2", "land_price_m2_aux",
  "lat", "lon", "distance_m", "similarity_score",
  "tran_cena_brutto", "nier_cena_brutto", "lok_cena_brutto",
];

export const RATE_CLASSES = Object.freeze({
  confirmed: "Potwierdzona",
  unconfirmed: "Niepotwierdzona",
  excluded: "Wykluczona",
});

export const RATE_REASONS = Object.freeze({
  source_not_provided: "Źródło nie podaje składu aktu.",
  inconsistent_inventory: "Dane o składzie lub cenie aktu są niespójne.",
  mixed_act: "Akt mieszany · do porównania dostępna jest tylko cena aktu.",
  fractional_share: "Cena za udział ułamkowy.",
  share_unknown: "Brak potwierdzenia udziału w prawie.",
  invalid_price: "Brak dodatniej ceny.",
  area_incomplete: "Brak pełnej powierzchni stanowiącej podstawę stawki.",
  premises_use_unknown: "Brak potwierdzenia funkcji lokali lub składników dodatkowych.",
  rate_mismatch: "Stawka nie zgadza się z ceną i powierzchnią.",
  land_price_unknown: "Brak potwierdzenia, że cena obejmuje wyłącznie powierzchnię tej działki.",
  area_unit_unknown: "Brak potwierdzonej powierzchni działki w m².",
  source_excluded: "Źródło wyłączyło stawkę z analizy.",
  property_price: "Cena nieruchomości bez potwierdzonego przypisania do lokalu.",
  transaction_price: "API podaje stawkę z ceny aktu bez potwierdzonego przypisania do lokalu.",
  repeated_component: "Powtórzenie pozycji lub aktu liczonego już w jednym wierszu.",
  conflicting_record: "Sprzeczne dane dla tej samej pozycji lub aktu.",
  extreme_price: "Skrajna cena.",
  multi_storey: "Dom ma więcej niż jedną kondygnację.",
  house_unknown: "Nie ustalono powierzchni samego domu.",
  floors_unknown: "Wpisz liczbę kondygnacji.",
  update_unknown: "Nie da się zaktualizować ceny.",
  scope_mismatch: "Podstawa stawki nie pasuje do wybranego typu nieruchomości.",
});

const componentBasis = {
  lokale: { basis: "act_price_over_premises", kind: "premises", source: "lok_cena_brutto" },
  grunt_niezabudowany: { basis: "act_price_over_parcels", kind: "parcels", source: "dzi_cena_brutto" },
  grunt_zabudowany: { basis: "act_price_over_buildings", kind: "buildings", source: "tran_cena_brutto" },
};

const CODE_LABELS = Object.freeze({
  rynekPierwotny: "pierwotny", rynekWtorny: "wtórny", wtorny: "wtórny",
  wlasnoscNieruchomosciGruntowej: "własność gruntu", uzytkowanieWieczyste: "użytkowanie wieczyste",
  wlasnoscLokaluWrazZPrawemZwiazanym: "własność lokalu", wlasnoscBudynkuZPrawemZwiazanym: "własność budynku",
  nieruchomoscLokalowa: "lokal", nieruchomoscGruntowaNiezabudowana: "grunt niezabudowany", nieruchomoscGruntowaZabudowana: "grunt zabudowany",
  nieruchomoscBudynkowa: "budynek", handlowoUslugowa: "handlowo-usługowa", garaz: "garaż",
  gruntyRolne: "grunty rolne", gruntyLesne: "grunty leśne", terenyKomunikacyjne: "tereny komunikacyjne",
  gruntyZabudowaneIZurbanizowane: "grunty zabudowane i zurbanizowane", sprzedaz: "sprzedaż", wolnyRynek: "wolny rynek",
  budownictwoMieszkanioweJednorodzinne: "mieszkaniowe jednorodzinne", budownictwoMieszkanioweWielorodzinne: "mieszkaniowe wielorodzinne",
  terenZabudowyUslugowej: "usługi", terenObiektowProdukcyjnychSkladowIMagazynow: "produkcja, składy, magazyny",
  terenDrogWewnetrznych: "drogi wewnętrzne", terenDrogPublicznych: "drogi publiczne", terenRolniczy: "rolnicze", las: "las",
  terenZieleniUrzadzonej: "zieleń urządzona", terenSportuIRekreacji: "sport i rekreacja",
  terenZabudowyZagrodowejGospodarstwRolnych: "zabudowa zagrodowa", terenInfrastrukturyTechnicznej: "infrastruktura techniczna",
  terenWodPowierzchniowychSrodladowych: "wody", terenOgrodowDzialkowych: "ogrody działkowe",
  terenZieleniObjetyFormaOchronyPrzyrody: "zieleń chroniona", decyzjaWarunkiZabudowy: "warunki zabudowy",
  brakMPZPLubWZ: "brak planu i warunków", innyNiewymieniony: "inne",
});

// Kody źródła zamieniane na zwykłe nazwy tylko do wyświetlania.
export function codeLabel(value) {
  return Object.hasOwn(CODE_LABELS, value) ? CODE_LABELS[value] : value ?? "";
}

export function planLabel(value) {
  return [...new Set(String(value ?? "").split(";").map(code => codeLabel(code.trim())).filter(Boolean))].join(", ");
}

export function marketKind(value) {
  return /pierwotny$/i.test(value ?? "") ? "pierwotny" : /wtorny$/i.test(value ?? "") ? "wtorny" : "other";
}

const STREETS = { title: "Średnie wg ulic", column: "Ulica", none: "brak ulicy", noneLabel: "Bez ulicy", hint: "Pokaż transakcje z tej ulicy" };
const PRECINCTS = { title: "Średnie wg obrębów", column: "Obręb", none: "brak obrębu", noneLabel: "Bez obrębu", hint: "Pokaż transakcje z tego obrębu" };

// Ulica o nazwie powtarzającej się w kilku miejscowościach dostaje w nazwie miejscowość.
function streetNames(rows) {
  const cities = new Map();
  for (const { street, city } of rows) {
    if (street && city) cities.set(street, (cities.get(street) ?? new Set()).add(city));
  }
  return ({ street, city }) => !street ? STREETS.none : city && cities.get(street)?.size > 1 ? street + ", " + city : street;
}

// Przy kilku działkach w akcie liczy się obręb pierwszej.
export const precinctOf = ({ local_id: id }) => String(id ?? "").match(/^\d{6}_\d\.\d{4}(?=\.)/)?.[0] ?? "";

// Przy działkach źródło wpisuje czasem w pole adresu sam identyfikator.
export const hasAddress = ({ address }) => Boolean(address) && !/^\d{6}_\d\.\d{4}\./.test(address);

const PARTS = { AR: "ark. ", BUD: "bud. ", LOK: "lok. " };
const idPart = part => {
  const [, before, sheet, number = part, kind = before] = part.match(/^(?:(AR)_(\w+)|(.+?)_(BUD|LOK)(?:_LOK)?)$/) ?? [];
  return (PARTS[kind] ?? "dz. ") + (sheet ?? number);
};

// Czytelny opis pozycji bez adresu, np. „Alfa, dz. 111/5”. Bez nazwy obrębu zwraca pusty tekst.
export function parcelLabel({ local_id: list }, precinctNames) {
  const ids = String(list ?? "").split(",").map(id => id.trim()).filter(Boolean);
  const [first, ...rest] = ids.map(id => id.match(/^(\d{6}_\d\.\d{4})\.(.+)$/));
  const name = first && precinctNames.get(first[1]);
  if (!name) return "";
  // Numery z tego samego obrębu wymieniamy do trzech, resztę tylko liczymy.
  const plain = match => match && match[1] === first[1] && !/[._]/.test(match[2]);
  const more = plain(first) ? rest.slice(0, 2).filter(plain) : [];
  const hidden = rest.length - more.length;
  return (/^\d+$/.test(name) ? "obręb " + name : name) + ", " + first[2].split(".").map(idPart).join(", ")
    + more.map(match => ", " + match[2]).join("") + (hidden ? " (+" + hidden + ")" : "");
}

// Adresy z jednego punktu w skrócie, np. „Alfa, ul. Długa 2, 4 · Alfa, ul. Krótka 1” albo „Alfa, bud. 3, lok. 1, 2”.
// Numerów działek nie łączymy, a przy wielu lokalach zostaje sam budynek.
const LISTED_PREMISES = 8;
// Nazwy, które same mówią, czym jest miejsce: „Rynek Nowomiejski”, a nie „ul. Rynek Nowomiejski”.
const OWN_TYPE = /(^|, )ul\. (?=(?:aleja|aleje|al\.|plac|pl\.|rondo|osiedle|os\.|skwer|bulwar|rynek|szosa|trakt|zaułek|pasaż|wybrzeże|wały|planty|promenada)(?:[ ,]|$))/i;
export function joinAddresses(addresses) {
  const places = new Map();
  for (const address of addresses) {
    const [, place = address, number = ""] = address.match(/^(.+ lok\.) (\d+)$/)
      ?? (address.includes("dz. ") ? null : address.match(/^(.+), (\d.*)$/)) ?? [];
    const name = place.replace(OWN_TYPE, "$1");
    if (!places.has(name)) places.set(name, new Set());
    // Zapis „13,13A” to dwa numery, a „1a,b” zostaje w całości.
    for (const part of /,\D/.test(number) ? [number] : number.split(",")) if (part) places.get(name).add(part);
  }
  return [...places].map(([name, numbers]) => name.endsWith(", lok.") && numbers.size > LISTED_PREMISES ? name.slice(0, -", lok.".length) :
    [name, [...numbers].sort((a, b) => a.localeCompare(b, "pl", { numeric: true })).join(", ")].filter(Boolean).join(" ")).join(" · ");
}

// Część powiatów zapisuje adresy samymi wielkimi literami. Zamieniamy je na zwykły zapis,
// a skróty, liczby rzymskie i oznaczenia budynków zostają.
const TITLES = new Set("ks dr św bp abp kpt mjr płk ppłk gen prof inż hr por ppor rtm kard hm al pl os ul im nr lok".split(" "));
const LINKS = new Set("i w z u o na nad pod przy do od ze we dla".split(" "));
const ACRONYMS = new Set(["AK", "KEN", "WOP", "ONZ", "ORP", "ROD"]);
const upper = text => text.toLocaleUpperCase("pl");
function plainCase(text) {
  return text.replace(/\p{L}+/gu, (word, offset) => {
    if (word !== upper(word)) return word;
    const before = text.slice(0, offset), next = text.slice(offset + word.length), lower = word.toLocaleLowerCase("pl");
    if (word.length > 1 && /(?:\d|(?:^|[^\p{L}])[IVX]+)-$/u.test(before)) return lower;
    if (/\d$/.test(before)) return word;
    if (TITLES.has(lower)) return lower;
    if (LINKS.has(lower) && !/(?:^|, |(?:^|[ ,])(?:ul|al|pl|os)\.? )$/i.test(before) && /^ \p{L}/u.test(next)) return lower;
    if (word.length === 1 || /^[IVX]+$/.test(word) || ACRONYMS.has(word) || !/[AĄEĘIOÓUY]/.test(word)) return word;
    return word[0] + lower.slice(1);
  });
}

export function plainAddress({ city, street, address }) {
  const capitals = city && city.length > 1 && city === upper(city) || /\p{Lu}{5}/u.test(street || address || "");
  const plain = value => typeof value === "string" && !/\d{6}_\d\./.test(value) ? plainCase(value) : value;
  return capitals ? { city: plain(city), street: plain(street), address: plain(address) } : null;
}

// Transakcje dzielimy na ulice, a gdy większość ich nie ma, na obręby z numerów działek.
export function areaGroups(rows, precinctNames = new Map()) {
  const precincts = [...new Set(rows.map(precinctOf).filter(Boolean))];
  if (precincts.length < 2 || rows.filter(({ street }) => street).length >= rows.length / 2) {
    return { ...STREETS, precincts: [], nameOf: streetNames(rows) };
  }
  const short = id => {
    const number = id.slice(-4), name = precinctNames.get(id);
    return name && Number(name) !== Number(number) ? name + " (" + number + ")" : number;
  };
  const used = precincts.map(short);
  const labels = new Map(precincts.map((id, i) =>
    [id, used.indexOf(used[i]) === used.lastIndexOf(used[i]) ? used[i] : used[i] + ", " + id.slice(0, 8)]));
  return { ...PRECINCTS, precincts, nameOf: row => labels.get(precinctOf(row)) ?? PRECINCTS.none };
}

export function asFiniteNumber(value) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Ceny rosną, więc próg skrajnych cen liczy się osobno dla roku. Rok z małą liczbą transakcji korzysta z całego zbioru.
export function yearGroups(records, minimum = 30) {
  const years = Map.groupBy(records, ({ date }) => String(date ?? "").slice(0, 4));
  return [...years.values()].map(members => ({ members, base: members.length >= minimum ? members : records }));
}

export function recordKey(record) {
  return record[rowId];
}

// Ręczne „Pomiń” ma przetrwać ponowne pobranie, a numer wiersza zmienia się przy każdym.
export function skipKey(record) {
  return record.transaction_id && record.id ? JSON.stringify([record.transaction_id, record.id]) : recordKey(record);
}

function hasPartialShare(record) {
  const share = String(record.ownership_share || record.raw_fields?.nier_udzial || "").replace(/\s/g, "");
  const fraction = /^(\d+)\/(\d+)$/.exec(share);
  return share !== "" && (!fraction || !(Number(fraction[1]) > 0) || Number(fraction[1]) !== Number(fraction[2]));
}

// Rates returned by older sources may be rounded. Compare within
// one cent or 0.01% (e.g. 0.10 PLN/m² at 1,000 PLN/m²), whichever is larger.
function consistentRate(price, area, rate) {
  const expected = price / area;
  return price > 0 && area > 0 && rate > 0
    && Number.isFinite(expected) && Math.abs(expected - rate) <= Math.max(0.01, expected * 0.0001);
}

export function classify(row, status, reason = "", rate = null, basis = null) {
  row.rate_class = status;
  row.rate_reason = reason;
  row.comparable_rate = rate;
  row.rate_price = basis?.price ?? null;
  row.rate_area = basis?.area ?? null;
  row.rate_act = basis?.act ?? false;
  return row;
}

function classifyContract(row, mode) {
  const { kind, basis } = componentBasis[mode];
  const reason = Object.hasOwn(RATE_REASONS, row.act_rate_reason) ? row.act_rate_reason : "inconsistent_inventory";
  const actPrice = asFiniteNumber(row.act_price_total_pln);
  if (row.act_price_scope === "mixed" || row.act_has_mixed_components === true || reason === "mixed_act") {
    if (actPrice > 0) row.price = actPrice;
    return classify(row, "excluded", "mixed_act");
  }
  if (row.act_rate_status === "excluded") return classify(row, "excluded", reason);
  if (row.act_rate_status !== "confirmed") return classify(row, "unconfirmed", reason);
  const scope = row.act_price_scope;
  const price = asFiniteNumber(row.act_rate_price_pln);
  const area = asFiniteNumber(row.act_rate_area_m2);
  const count = row["act_" + kind + "_count"];
  const total = asFiniteNumber(row["act_" + kind + "_area_total_m2"]);
  const built = mode === "grunt_zabudowany";
  const scopes = built ? ["built_land"] : ["single_component", "homogeneous"];
  const correctBasis = row.unit_price_basis === basis
    || (!built && scope === "single_component" && row.unit_price_basis === "component_price");
  const kindMatches = built
    ? Number.isSafeInteger(row.act_parcels_count) && row.act_parcels_count > 0
      && asFiniteNumber(row.act_parcels_area_total_m2) > 0 && row.act_premises_count === 0
    : mode === "lokale" || (row.act_buildings_count === 0 && row.act_premises_count === 0);
  if (!(row.act_components_complete === true && row.transaction_scope_complete === true
    && row.act_has_mixed_components === false && String(row.transaction_id ?? "").trim()
    && scopes.includes(scope) && correctBasis && kindMatches && Number.isSafeInteger(count) && count > 0)) {
    return classify(row, "excluded", "scope_mismatch");
  }
  if (!(actPrice > 0 && price > 0 && Math.abs(price - actPrice) < 0.005)) {
    return classify(row, "excluded", "invalid_price");
  }
  if (!(area > 0 && total > 0 && Math.abs(area - total) <= 1e-6 && Number.isFinite(price / area))) {
    return classify(row, "excluded", "area_incomplete");
  }
  row.rate_multiple_premises = mode === "lokale" && count > 1;
  return classify(row, "confirmed", "", price / area, { price, area, act: true });
}

function classifyLegacy(row, mode) {
  if (!(row.price > 0)) return classify(row, "excluded", "invalid_price");
  if (mode === "grunt_zabudowany") return classify(row, "unconfirmed", "source_not_provided");
  if (!(row.area > 0)) return classify(row, "excluded", "area_incomplete");
  if (mode === "grunt_niezabudowany" && row.area_unit !== "geometria_m2") {
    return classify(row, "excluded", "area_unit_unknown");
  }
  if (row.analysis_included === false) return classify(row, "excluded", "source_excluded");
  const source = componentBasis[mode].source;
  const assigned = row.price_source === source;
  const tentative = mode === "lokale" && ["nier_cena_brutto", "tran_cena_brutto"].includes(row.price_source);
  if (!assigned && !tentative) {
    return classify(row, "unconfirmed", mode === "lokale" ? "source_not_provided" : "land_price_unknown");
  }
  if (!consistentRate(row.price, row.area, row.price_m2)) {
    return classify(row, "excluded", "rate_mismatch");
  }
  const basis = { price: row.price, area: row.area };
  const reason = row.price_source === "tran_cena_brutto" ? "transaction_price" : "property_price";
  return classify(row, assigned ? "confirmed" : "unconfirmed", assigned ? "" : reason,
    mode === "lokale" ? row.price_m2 : row.price / row.area, basis);
}

const identity = (value) => String(value ?? "").trim();

function signature(row) {
  return JSON.stringify([row.rate_class, row.rate_reason, row.rate_price, row.rate_area,
    row.date ?? null, row.rate_act ? null : row.price, row.rate_act ? null : row.area]);
}

function flagRepeatedRows(rows) {
  const byObservation = new Map();
  const actsWithContract = new Set(rows.filter(row => row.rate_act).map(row => identity(row.transaction_id)));
  const mixedActs = new Map(rows.filter(row => row.rate_reason === "mixed_act" && identity(row.transaction_id))
    .map(row => [identity(row.transaction_id), asFiniteNumber(row.act_price_total_pln)]));
  for (const row of rows) {
    const act = identity(row.transaction_id);
    if (mixedActs.has(act)) {
      const actPrice = mixedActs.get(act);
      if (actPrice > 0) row.price = actPrice;
      classify(row, "excluded", "mixed_act");
      continue;
    }
    const component = identity(row.local_id) || identity(row.id);
    if (!act || (!row.rate_act && !component)) continue;
    if (actsWithContract.has(act) && !row.rate_act && row.comparable_rate != null) {
      classify(row, "excluded", "repeated_component");
      continue;
    }
    const key = JSON.stringify([act, row.rate_act ? null : component]);
    if (!byObservation.has(key)) byObservation.set(key, []);
    byObservation.get(key).push(row);
  }
  for (const group of byObservation.values()) {
    if (group.length < 2) continue;
    const first = signature(group[0]);
    if (group.some(row => signature(row) !== first)) {
      group.forEach(row => classify(row, "excluded", "conflicting_record"));
    } else {
      group.slice(1).forEach(row => classify(row, "excluded", "repeated_component"));
    }
  }
}

export function prepareRcnRecords(records, mode) {
  const rows = records.filter(record => record && typeof record === "object" && !Array.isArray(record))
    .map(record => {
      const row = { ...record, ...plainAddress(record), [rowId]: String(nextRowId++) };
      for (const field of numericFields) row[field] = asFiniteNumber(row[field]);
      const hasContract = Object.hasOwn(row, "act_rate_status") || Object.hasOwn(row, "act_components_complete");
      if (hasPartialShare(row)) classify(row, "excluded", "fractional_share");
      else if (hasContract) classifyContract(row, mode);
      else classifyLegacy(row, mode);
      // Te pola zajmują połowę rekordu, a po ocenie stawki nic ich już nie czyta.
      delete row.raw_fields;
      delete row.address_raw;
      delete row.area_source;
      if (row.geometry?.type === "Point") delete row.geometry;
      if (mode === "grunt_zabudowany" && row.parcel_area_complete === false
        || mode === "grunt_niezabudowany" && row.area_unit !== "geometria_m2" && !row.rate_act) {
        row.area_raw ??= row.area;
        row.area = null;
      }
      return row;
    });
  return rows;
}

export function reviewRcnRows(candidates, mode) {
  const rows = candidates.map(row => ({ ...row }));
  flagRepeatedRows(rows);
  for (const row of rows) {
    row.analysis_included = row.rate_class === "confirmed";
    row.price_m2 = row.comparable_rate;
    row.building_price_m2 = mode === "grunt_zabudowany" ? row.comparable_rate : null;
    row.land_price_m2_aux = mode === "grunt_niezabudowany" ? row.comparable_rate : null;
  }
  return rows;
}

export function rateExtrema(values) {
  let min = null, max = null;
  for (const value of values) {
    if (min == null || value < min) min = value;
    if (max == null || value > max) max = value;
  }
  return { min, max };
}

export function rateLabel(row) {
  return RATE_CLASSES[row.rate_class] + (row.rate_multiple_premises ? " · wielolokalowy akt" : "");
}

export function rateReason(row) {
  return RATE_REASONS[row.rate_reason] ?? "";
}

export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (x) => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
