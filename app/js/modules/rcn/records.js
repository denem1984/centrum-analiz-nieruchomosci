const rowId = Symbol("rcnRow");
let nextRowId = 0;
const numericFields = [
  "price", "area", "price_m2", "building_price_m2", "land_price_m2_aux",
  "lat", "lon", "distance_m", "similarity_score",
  "tran_cena_brutto", "nier_cena_brutto", "lok_cena_brutto",
];

export function asFiniteNumber(value) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function recordKey(record) {
  return record[rowId];
}

function hasPartialShare(record) {
  return [record.ownership_share, record.raw_fields?.nier_udzial].some(value => {
    const share = String(value ?? "").replace(/\s/g, "");
    if (["", "1", "100%"].includes(share)) return false;
    const fraction = /^(\d+)\/(\d+)$/.exec(share);
    return !fraction || Number(fraction[1]) <= 0 || Number(fraction[1]) !== Number(fraction[2]);
  });
}

function consistentRate(price, area, rate) {
  const expected = price / area;
  // Half a grosz for a rounded rate, plus relative floating-point error.
  const tolerance = 0.005 + Math.abs(expected) * Number.EPSILON * 8;
  return price > 0 && area > 0 && rate > 0
    && Number.isFinite(expected) && Math.abs(expected - rate) <= tolerance;
}

function markExcluded(record, issue) {
  record.analysis_included = false;
  record.analysis_note = issue;
  record.price_m2_quality = issue;
  record.building_price_m2_quality = issue;
  record.price_m2 = null;
  record.building_price_m2 = null;
  record.land_price_m2_aux = null;
}

function priceIssue(record) {
  if (!(record.price > 0)) return "Brak dodatniej ceny.";
  if (!(record.area > 0)) return "Brak dodatniej powierzchni.";
  return "";
}

function localRateIssue(record) {
  if (hasPartialShare(record)) return "Cena dotyczy udziału. Powierzchnia opisuje cały lokal.";
  if (record.price_source !== "lok_cena_brutto") return "Brak potwierdzonej ceny tego lokalu.";
  const issue = priceIssue(record);
  if (issue) return issue;
  if (record.analysis_included === false || !(record.price_m2 > 0)) return "Brak stawki zakwalifikowanej przez źródło.";
  if ((record.lok_cena_brutto !== null && record.lok_cena_brutto !== record.price)
      || !consistentRate(record.price, record.area, record.price_m2)) return "Cena/m² nie zgadza się z ceną lokalu i jego powierzchnią.";
  return "";
}

function unbuiltRateIssue(record) {
  if (hasPartialShare(record)) return "Cena dotyczy udziału. Powierzchnia opisuje całą działkę.";
  if (record.price_source === "tran_cena_brutto" || record.price_source === "nier_cena_brutto") {
    return "Cena z aktu lub nieruchomości. Brak potwierdzenia, że obejmuje wyłącznie powierzchnię tej działki.";
  }
  if (record.analysis_included === false) return record.analysis_note || "Źródło nie zakwalifikowało ceny do analizy.";
  if (record.price_source !== "dzi_cena_brutto") return "Brak ceny przypisanej do działki.";
  const issue = priceIssue(record);
  if (issue) return issue;
  if (record.area_unit !== "geometria_m2") return "Brak powierzchni z konturu w m². Jednostka pola opisowego wymaga potwierdzenia.";
  if (!consistentRate(record.price, record.area, record.price_m2)) return "Cena/m² nie zgadza się z ceną działki i jej powierzchnią.";
  return "";
}

function builtRateIssue(record) {
  if (hasPartialShare(record)) return "Cena dotyczy udziału. Powierzchnie budynków opisują całość.";
  if (!String(record.transaction_id || "").trim()) return "Brak identyfikatora transakcji łączącego grunt z budynkami.";
  if (record.parcel_area_complete === false) return "Źródło oznaczyło sumę powierzchni działek transakcji jako niepełną.";
  if (record.transaction_scope_complete !== true || record.parcel_area_complete !== true || !(record.area > 0)) {
    return "Brak potwierdzenia, że cena aktu obejmuje wyłącznie wszystkie wykazane działki i budynki.";
  }
  const count = asFiniteNumber(record.building_count);
  if (!Number.isInteger(count) || count < 1) return "Brak budynków powiązanych w danych RCN.";

  const estimated = record.building_area_basis === "estimated_footprint_floors";
  const complete = estimated ? record.building_estimated_area_complete : record.building_area_complete;
  const covered = asFiniteNumber(estimated ? record.building_estimated_area_count : record.building_area_count);
  const area = asFiniteNumber(estimated ? record.building_estimated_area : record.building_area);
  if ((!estimated && record.building_area_basis !== "usable") || complete !== true || covered !== count || !(area > 0)) {
    return "Brak kompletnej podstawy powierzchniowej dla wszystkich powiązanych budynków.";
  }
  if (record.price_source !== "tran_cena_brutto") return "Brak potwierdzonej ceny całej transakcji grunt–budynki.";
  if (record.analysis_included === false) return record.building_price_m2_quality || "Źródło nie zakwalifikowało ceny do analizy.";
  if ((record.tran_cena_brutto !== null && record.tran_cena_brutto !== record.price)
      || !consistentRate(record.price, area, record.building_price_m2)) return "Wskaźnik nie zgadza się z ceną transakcji i powierzchnią budynków.";
  return "";
}

export function prepareRcnRecords(records, mode) {
  const built = mode === "grunt_zabudowany";
  const unbuilt = mode === "grunt_niezabudowany";
  const rows = records.filter((record) => record && typeof record === "object" && !Array.isArray(record))
    .map((record) => {
      const row = { ...record, [rowId]: String(nextRowId++) };
      for (const field of numericFields) row[field] = asFiniteNumber(row[field]);
      const issue = built ? builtRateIssue(row) : unbuilt ? unbuiltRateIssue(row) : localRateIssue(row);
      if ((built && row.parcel_area_complete === false) || (unbuilt && row.area_unit !== "geometria_m2")) {
        row.area_raw ??= row.area;
        row.area = null;
      }
      if (issue) markExcluded(row, issue);
      else {
        row.analysis_included = true;
        if (built) row.price_m2 = row.building_price_m2;
      }
      return row;
    });
  const seen = new Map();
  for (const row of rows) {
    const act = String(row.transaction_id ?? "").trim();
    const object = String(row.local_id ?? "").trim();
    const id = String(row.id ?? "").trim();
    const key = built && act ? JSON.stringify([act]) : act && object ? JSON.stringify([act, object]) : id ? JSON.stringify([null, id]) : null;
    if (!key) continue;
    const entry = seen.get(key);
    const signature = JSON.stringify([row.price, row.area, row.price_m2, row.price_source, row.analysis_included]);
    if (!entry) seen.set(key, { row, signature });
    else if (entry.signature === signature) markExcluded(row, "Powtórzony rekord tej samej sprzedaży.");
    else {
      const conflict = "Sprzeczne dane dla powtórzonego rekordu tej samej sprzedaży.";
      markExcluded(entry.row, conflict);
      markExcluded(row, conflict);
    }
  }
  return rows;
}

export function rateExtrema(values) {
  if (!values.length) return { min: null, max: null };
  let min = Infinity, max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { min, max };
}
