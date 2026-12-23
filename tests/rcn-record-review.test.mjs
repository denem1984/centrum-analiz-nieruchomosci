import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { areaGroups, hasAddress, parcelLabel, prepareRcnRecords, recordKey, reviewRcnRows, skipKey } from "../app/js/modules/rcn/records.js";
import { rcnSample, qualificationFacts, selectRcnRates, wordExportRecords } from "../app/js/modules/rcn/rates.js";
import { rcnWorkbook, rcnWorkbookBlob } from "../app/js/modules/rcn/report-xlsx.js";
import { omitWordTemplateNotices } from "../app/js/modules/rcn/report-word.js";
import { transactionReport } from "../app/js/location/combined-report.js";

test("ulice o tej samej nazwie z różnych miejscowości są rozdzielone", () => {
  const rows = [{ street: "Polna", city: "Alfa" }, { street: "Polna", city: "Beta" }, { street: "Leśna", city: "Alfa" }, { street: "Leśna" }, { street: "", city: "Alfa" }];
  assert.deepEqual(rows.map(areaGroups(rows).nameOf), ["Polna, Alfa", "Polna, Beta", "Leśna", "Leśna", "brak ulicy"]);
});

test("bez ulic transakcje dzielą się na obręby z numeru działki", () => {
  const ids = ["999901_2.0001.1/2", "999901_2.0001.7, 999901_2.0002.3", "999901_2.0002.5", "999901_5.0002.1", "bez numeru"];
  const rows = ids.map(local_id => ({ local_id })), names = new Map([["999901_2.0001", "Alfa"], ["999901_2.0002", "2"]]);
  const plain = areaGroups(rows), named = areaGroups(rows, names);
  assert.deepEqual(rows.map(plain.nameOf), ["0001", "0001", "0002, 999901_2", "0002, 999901_5", "brak obrębu"]);
  assert.deepEqual(rows.map(named.nameOf).slice(0, 3), ["Alfa (0001)", "Alfa (0001)", "0002, 999901_2"]);
  assert.deepEqual([plain.column, plain.precincts.length], ["Obręb", 3]);
  // Jeden obręb albo przewaga ulic zostawia podział na ulice.
  assert.equal(areaGroups(rows.slice(0, 2)).column, "Ulica");
  assert.equal(areaGroups(rows.map((row, i) => i < 3 ? { ...row, street: "Polna" } : row)).column, "Ulica");
});

test("pozycja bez adresu ma nazwę obrębu i numer działki", () => {
  const names = new Map([["999901_2.0001", "Alfa"], ["999901_2.0002", "11"]]);
  const label = local_id => parcelLabel({ local_id }, names);
  assert.equal(label("999901_2.0001.111/5"), "Alfa, dz. 111/5");
  assert.equal(label("999901_2.0002.7"), "obręb 11, dz. 7");
  assert.equal(label("999901_2.0001.1, 999901_2.0001.2, 999901_2.0001.3, 999901_2.0001.4"), "Alfa, dz. 1, 2, 3 (+1)");
  assert.equal(label("999901_2.0001.1, 999901_2.0002.2"), "Alfa, dz. 1 (+1)");
  assert.equal(label("999901_2.0001.AR_4.12/1"), "Alfa, ark. 4, dz. 12/1");
  assert.equal(label("999901_2.0001.22_BUD.14_LOK"), "Alfa, bud. 22, lok. 14");
  assert.equal(label("999901_2.0001.22A_BUD_LOK"), "Alfa, bud. 22A");
  assert.deepEqual(["Alfa, ul. Polna, 5", "999901_2.0001.111/5", ""].map(address => hasAddress({ address })), [true, false, false]);
  assert.deepEqual([label("999901_2.0003.1"), label("DEMO-1"), label(null)], ["", "", ""]);
});

const sourceParcel = {
  transaction_id: "TX-U", local_id: "PARCEL-A", price: 20_000,
  price_source: "dzi_cena_brutto", area: 100, area_unit: "geometria_m2",
  price_m2: 200, analysis_included: true, date: "2025-01-03",
};

test("Word zachowuje wyniki z akapitu serwera i usuwa tylko rozpoznane komunikaty", () => {
  const body = { children: [] };
  function paragraph(...content) {
    const runs = content.map(textContent => ({ textContent }));
    const node = {
      localName: "p",
      getElementsByTagNameNS: () => runs,
      get text() { return runs.map(run => run.textContent).join(""); },
      remove() { body.children.splice(body.children.indexOf(this), 1); },
    };
    body.children.push(node);
    return node;
  }
  const actual = paragraph("Średnia cena wzrosła o 8%. ", "Zmiana ta pokazuje kierunek rynku w analizowanym okresie i powinna być interpretowana ",
    "łącznie z liczbą transakcji, rozrzutem cen oraz cechami nieruchomości podobnych.");
  paragraph("Grupy obejmujące mniej niż trzy transakcje mają charakter orientacyjny i nie powinny być podstawą samodzielnych wniosków.");
  const scope = paragraph("Raport ma charakter analityczny i pomocniczy. Nie stanowi operatu szacunkowego ani opinii rzeczoznawcy majątkowego w rozumieniu przepisów o gospodarce nieruchomościami i nie powinien być jedyną podstawą decyzji o charakterze transakcyjnym, kredytowym lub podatkowym.");
  const paragraphWithEstimate = paragraph("Szacowany zakres wartości: 100 000–150 000 zł.");
  assert.equal(omitWordTemplateNotices(body), true);
  assert.deepEqual(body.children, [actual, scope, paragraphWithEstimate]);
  assert.deepEqual(body.children.map(node => node.text), ["Średnia cena wzrosła o 8%.", "Raport ma charakter analityczny i pomocniczy.", "Szacowany zakres wartości: 100 000–150 000 zł."]);
  assert.equal(omitWordTemplateNotices(body), false);
});

const sourceFlat = {
  transaction_id: "TX-L", local_id: "LOKAL-A", price: 400_000, area: 50, price_m2: 8000,
  price_source: "lok_cena_brutto", date: "2025-01-03",
};

function contract({ count = 1, area = 120, price = 480_000, mode = "lokale", scope = count > 1 ? "homogeneous" : "single_component" } = {}) {
  const built = mode === "grunt_zabudowany";
  const parcels = mode === "grunt_niezabudowany";
  return {
    act_components_complete: true, transaction_scope_complete: true, act_has_mixed_components: false,
    act_price_scope: built ? "built_land" : scope,
    act_buildings_count: built ? count : 0, act_buildings_area_total_m2: built ? area : 0,
    act_parcels_count: built ? 2 : parcels ? count : 0, act_parcels_area_total_m2: built ? 1000 : parcels ? area : 0,
    act_premises_count: built || parcels ? 0 : count, act_premises_area_total_m2: built || parcels ? 0 : area,
    unit_price_basis: built ? "act_price_over_buildings" : parcels ? "act_price_over_parcels" : "act_price_over_premises",
    act_rate_status: "confirmed", act_price_total_pln: price, act_rate_price_pln: price, act_rate_area_m2: area,
  };
}

const review = (records, mode = "lokale") => reviewRcnRows(prepareRcnRecords(records, mode), mode);

test("stawki za lokale z API pozostają dostępne przy cenie aktu i powiązaniu z gruntem", () => {
  const rows = review([
    { ...sourceFlat, price_source: "tran_cena_brutto", parcel_count: 2, building_count: 1 },
    { ...sourceFlat, transaction_id: "B", price_source: "tran_cena_brutto", price: 250000, price_m2: 5000 },
    { ...sourceFlat, transaction_id: "C", ...contract({ count: 1, area: 50, price: 300000 }),
      act_parcels_count: 2, act_buildings_count: 1 },
  ]);
  assert.deepEqual(rows.map(row => row.rate_class), ["unconfirmed", "unconfirmed", "confirmed"]);
  assert.deepEqual(rows.map(row => row.comparable_rate), [8000, 5000, 6000]);
  assert.equal(selectRcnRates(rows, true).active.median, 6000);
  assert.equal(selectRcnRates(rows).active.count, 1);
  const legacy = { ...sourceFlat, price_source: "tran_cena_brutto" };
  assert.equal(review([legacy, { ...legacy }])[1].rate_reason, "repeated_component");
});

test("cena przypisana do działki i stara cena aktu pozostają odrębnymi klasami", () => {
  const rows = review([
    sourceParcel,
    { ...sourceParcel, local_id: "PARCEL-B", price: 900_000, price_m2: 9_000, price_source: "tran_cena_brutto" },
    { ...sourceParcel, local_id: "PARCEL-C", price: 300_000, price_m2: 3_000, price_source: "nier_cena_brutto" },
  ], "grunt_niezabudowany");
  assert.deepEqual(rows.map(row => row.price_m2), [200, null, null]);
  assert.deepEqual(rows.map(row => row.price), [20_000, 900_000, 300_000]);
  assert.deepEqual(rows.map(row => row.rate_class), ["confirmed", "unconfirmed", "unconfirmed"]);
  assert.equal(new Set(rows.map(recordKey)).size, 3);
  assert.equal(recordKey({ ...rows[0], distance_m: 150 }), recordKey(rows[0]));
  assert.notEqual(recordKey(prepareRcnRecords([sourceParcel], "grunt_niezabudowany")[0]), recordKey(rows[0]));
});

test("wyklucza częściowy udział, nieznaną powierzchnię, niedodatnią cenę i niespójny iloraz", () => {
  const rows = review([
    { ...sourceParcel, local_id: "1", raw_fields: { nier_udzial: " 1 / 2 " } },
    { ...sourceParcel, local_id: "2", area_raw: 82, area: 820_000, area_unit: "ha_przeliczone_na_m2" },
    { ...sourceParcel, local_id: "3", price_m2: 2_000 },
    { ...sourceParcel, local_id: "4", price: -10 },
    { ...sourceParcel, local_id: "5", area: null },
  ], "grunt_niezabudowany");
  assert.deepEqual(rows.map(row => row.rate_reason),
    ["fractional_share", "area_unit_unknown", "rate_mismatch", "invalid_price", "area_incomplete"]);
  assert.ok(rows.every(row => row.rate_class === "excluded" && row.price_m2 === null));
  assert.equal(rows[1].area, null);
  assert.equal(rows[1].area_raw, 82);
});

test("grunt zabudowany korzysta wyłącznie z potwierdzonej pełnej powierzchni budynków", () => {
  const old = { ...sourceParcel, price: 900_000, parcel_area_complete: false,
    building_area: 180, building_area_complete: true, building_price_m2: 5000 };
  const full = { ...old, transaction_id: "TX-B", ...contract({ count: 2, area: 250, price: 1_000_000, mode: "grunt_zabudowany" }) };
  const rows = review([old, full, { ...full, transaction_id: "TX-BAD", act_rate_area_m2: 100 }], "grunt_zabudowany");
  assert.deepEqual(rows.map(row => row.price_m2), [null, 4000, null]);
  assert.equal(rows[0].rate_reason, "source_not_provided");
  assert.equal(rows[1].area, null);
  const [exported] = wordExportRecords(selectRcnRates(rows), true);
  assert.equal(exported.price, 1_000_000);
  assert.equal(exported.building_area, 250);
  assert.equal(exported.area, 1000);
  assert.equal(exported.building_price_m2, 4000);
});

test("cena całego aktu nie jest ceną jednego mieszkania", () => {
  const flat = (act, id, area, more) => ({ ...sourceFlat, transaction_id: act, local_id: id, price: 800_000, area,
    price_m2: 800_000 / area, price_source: "tran_cena_brutto", ...more });
  const shared = { ...contract({ count: 2, area: 100, price: 800_000 }), price_m2: 8000 };
  const without = (reason, scope) => ({ act_components_complete: true, transaction_scope_complete: true, act_premises_count: 2,
    act_has_mixed_components: scope === "mixed", act_price_scope: scope, act_price_total_pln: 800_000, unit_price_basis: "unconfirmed",
    act_rate_price_pln: null, act_rate_area_m2: null, act_rate_status: "excluded", act_rate_reason: reason, price_m2: null });
  const rows = review([
    flat("WSPÓLNA", "1", 40, shared), flat("WSPÓLNA", "2", 60, shared),
    flat("GARAŻ", "3", 50, without("mixed_act", "mixed")),
    flat("CZĘŚĆ", "4", 50, without("inconsistent_inventory", "unknown")),
    { ...sourceFlat, transaction_id: "CZĘŚĆ", local_id: "5" },
    flat("JEDEN", "6", 80),
  ]);
  assert.deepEqual(rows.map(row => row.comparable_rate), [8000, null, null, null, 8000, 10_000]);
  assert.deepEqual(rows.map(row => row.rate_reason),
    ["", "repeated_component", "mixed_act", "inconsistent_inventory", "", "transaction_price"]);
  assert.equal(selectRcnRates(rows, true).active.count, 3);
});

test("kilka działek lub lokali w tym samym akcie liczy się raz, również po filtrze", () => {
  for (const [mode, base, price, area, expected] of [
    ["lokale", sourceFlat, 480_000, 120, 4000],
    ["grunt_niezabudowany", sourceParcel, 300_000, 1200, 250],
  ]) {
    const scope = contract({ mode, count: 2, price, area });
    const first = { ...base, ...scope };
    const second = { ...first, local_id: "CZĘŚĆ-B" };
    const prepared = prepareRcnRecords([first, second], mode);
    const [active, repeated] = reviewRcnRows(prepared, mode);
    assert.equal(active.price_m2, expected);
    assert.equal(repeated.rate_reason, "repeated_component");
    assert.equal(reviewRcnRows(prepared.slice(1), mode)[0].price_m2, expected);
    assert.ok(review([first, { ...second, act_price_total_pln: price + 100, act_rate_price_pln: price + 100 }], mode)
      .every(row => row.rate_reason === "conflicting_record"));
  }
});

test("jeden lokal odzyskuje stawkę z ceny aktu po potwierdzeniu zakresu", () => {
  const [row] = review([{ ...sourceFlat, price_source: "tran_cena_brutto", ...contract({ count: 1, area: 50, price: 300_000 }) }]);
  assert.equal(row.price_m2, 6000);
  assert.equal(row.rate_class, "confirmed");
});

test("akt mieszany z garażem lub inną nieruchomością zachowuje cenę aktu bez stawki", () => {
  const [mixed] = review([{ ...sourceFlat, ...contract(), act_price_scope: "mixed",
    act_rate_status: "excluded", act_rate_reason: "mixed_act", act_has_mixed_components: true }]);
  assert.equal(mixed.price, 480_000);
  assert.equal(mixed.rate_class, "excluded");
  assert.equal(selectRcnRates([mixed], true).records.length, 0);
});

test("przełącznik dodaje tylko porównywalną stawkę orientacyjną i liczy różnicę", () => {
  const rows = review([
    ...[6000, 8000, 10000].map((rate, index) =>
      ({ ...sourceFlat, transaction_id: "A" + index, price: 50 * rate, price_m2: rate })),
    { ...sourceFlat, transaction_id: "B", price_source: "nier_cena_brutto", price: 600_000, price_m2: 12000 },
    { ...sourceFlat, transaction_id: "C", price_source: "tran_cena_brutto" },
  ]);
  assert.equal(selectRcnRates(rows).active.count, 3);
  const expanded = selectRcnRates(rows, true);
  assert.equal(expanded.active.count, 5);
  assert.equal(expanded.active.average, 8800);
  assert.equal(expanded.active.median, 8000);
  assert.equal(expanded.counts.unconfirmed, 2);
  assert.match(qualificationFacts(expanded).find(([key]) => key.startsWith("Z uwzględnieniem"))[1], /0%/);
  const [one, two] = review([
    { ...sourceFlat, local_id: "A", price_source: "nier_cena_brutto" },
    { ...sourceFlat, local_id: "B", price_source: "nier_cena_brutto" },
  ]);
  assert.equal(one.rate_reason, "property_price");
  assert.equal(two.rate_reason, "property_price");
  assert.equal(selectRcnRates([one, two], true).active.count, 2);
});

test("zgodność ceny i powierzchni używa tolerancji względnej z minimum grosza", () => {
  const rows = review([200.015, 200.025, 200.5].map((price_m2, index) => ({ ...sourceParcel, local_id: index + 10, price_m2 })),
    "grunt_niezabudowany");
  assert.deepEqual(rows.map(row => row.rate_class), ["confirmed", "excluded", "excluded"]);
  assert.equal(rows[0].price_m2, 200);
});

function samples(n) {
  return review(Array.from({ length: n }, (_, index) =>
    ({ ...sourceFlat, transaction_id: "DEMO-" + index, price: 300_000 + 5_000 * index, price_m2: 6000 + 100 * index })));
}

function pdfFacts(analysis) {
  const location = { gmina: { terc7: "2862011", name: "Olsztyn" }, place: { name: "Olsztyn" } };
  const params = { city: "Olsztyn", teryt: "286201" };
  const stats = { count: analysis.active.count, price_m2_count: analysis.active.count };
  return transactionReport(location, params, stats, { property: "lokale", rateLabel: "Ceny", analysis }).facts;
}

test("wspólne progi 2/3/9/10 w zestawieniu i danych do PDF, Word oraz XLSX", () => {
  for (const n of [2, 3, 9, 10]) {
    const analysis = selectRcnRates(samples(n));
    const expected = n < 3 ? null : 6000 + (n - 1) * 50;
    assert.equal(rcnSample(analysis.records.map(row => row.comparable_rate)).median, expected);
    assert.equal(analysis.active.average, expected);
    assert.equal(wordExportRecords(analysis, false).length, n);
    for (const facts of [qualificationFacts(analysis), pdfFacts(analysis)]) {
      const row = facts.find(([key]) => key === "Mediana transakcyjna");
      if (expected == null) assert.equal(row, undefined);
      else assert.ok(row);
      assert.equal(facts.some(([, value]) => String(value).includes("Próba mała")), false);
    }
    assert.equal(analysis.active.notice.includes("Próba mała"), n === 3 || n === 9);
  }
});

test("skoroszyt ma wspólne liczebności, medianę, oznaczenie klas i zamrożone nagłówki", async () => {
  const vendor = await readFile(new URL("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js", import.meta.url), "utf8");
  const { XLSX: xlsx } = vm.runInNewContext(vendor + "\n({ XLSX })");
  for (const n of [2, 3, 9, 10]) {
    const rows = samples(n);
    const mixed = review([{ ...sourceFlat, ...contract(), act_price_scope: "mixed", act_has_mixed_components: true }])[0];
    const analysis = selectRcnRates([...rows, mixed]);
    const book = rcnWorkbook(xlsx, analysis, []);
    assert.equal(book.SheetNames.includes("Średnie wg ulic"), false);
    const stats = book.Sheets.Statystyki;
    const values = xlsx.utils.sheet_to_json(stats, { header: 1 });
    assert.ok(values.some(([label, count]) => label === "Stawki w statystykach" && count === n));
    assert.equal(values.find(([label]) => label === "Mediana transakcyjna")?.[1], n === 2 ? undefined : analysis.active.median);
    assert.equal(xlsx.utils.sheet_to_json(book.Sheets.Transakcje).length, n);
    assert.equal(xlsx.utils.sheet_to_json(book.Sheets.AUDYT_RCN).at(-1).Klasa, "Wykluczona");
    if (n !== 3) continue;
    const street = { street: "Przykładowa", count: 3, avg_price_m2: 10, difference: 0.12, primary_share: 0.25, median_price_m2: 9, min_price_m2: 8, max_price_m2: 13 };
    const withStreets = rcnWorkbook(xlsx, analysis, [street]).Sheets["Średnie wg ulic"];
    assert.equal(JSON.stringify(xlsx.utils.sheet_to_json(withStreets, { header: 1 })[1]), JSON.stringify(Object.values(street)));
    assert.equal(rcnWorkbook(xlsx, analysis, [street], [], areaGroups([{ local_id: "999901_2.0001.1" }, { local_id: "999901_2.0002.1" }])).Sheets["Średnie wg obrębów"].A1.v, "Obręb");
    assert.deepEqual([withStreets.D2.z, withStreets.E2.z], ["+0%;-0%;0%", "0%"]);
    const bytes = new Uint8Array(await rcnWorkbookBlob(xlsx, book).arrayBuffer());
    const zip = xlsx.CFB.read(bytes, { type: "array" });
    const xml = new TextDecoder().decode(xlsx.CFB.find(zip, "/xl/worksheets/sheet1.xml").content);
    assert.match(xml, /state="frozen"/);
  }
});

test("pominięta transakcja ma ten sam klucz po ponownym pobraniu", () => {
  const fetchKeys = rows => prepareRcnRecords(rows, "lokale").map(skipKey);
  const flat = { transaction_id: "akt-1", id: "parquet:1", local_id: "a", price: 500000, area: 50 };
  const [first, neighbour] = fetchKeys([flat, { ...flat, id: "parquet:2" }]);
  assert.equal(fetchKeys([{ ...flat, local_id: "a, b" }])[0], first);
  assert.notEqual(neighbour, first);
  // Bez numerów w rejestrze nie da się rozpoznać transakcji, więc nie wolno pominąć przypadkowej.
  const [unknown, other] = fetchKeys([{ price: 500000 }, { price: 500000 }]);
  assert.notEqual(unknown, other);
  assert.notEqual(fetchKeys([{ price: 500000 }])[0], unknown);
});
