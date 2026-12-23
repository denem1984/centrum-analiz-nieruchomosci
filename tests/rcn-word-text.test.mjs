import assert from "node:assert/strict";
import test from "node:test";
import { priceSeries } from "../app/js/modules/rcn/price-chart.js";
import { wordExportRecords } from "../app/js/modules/rcn/rates.js";
import { subjectLocationRequest, withSubjectDistance } from "../app/js/modules/rcn/report-word-location.js";
import { mapPixel } from "../app/js/modules/rcn/report-word-map-marker.js";
import { groupTextEditor, unitGroups } from "../app/js/modules/rcn/report-word-groups.js";
import { keepOrder, similarCells, similarColumns } from "../app/js/modules/rcn/report-word-similar.js";
import { compareSubject, subjectFacts, subjectRow, subjectTextEditor } from "../app/js/modules/rcn/report-word-subject.js";
import { priceChartText, reportTextEditor } from "../app/js/modules/rcn/report-word-text.js";

const spaces = text => text.replace(/[\u00a0\u202f]/g, " ");
const sales = (date, prices, market = "wtorny") => prices.map(price => ({ date, market, price }));
const series = (rows, options) => priceSeries(rows, { value: row => row.price, dateFrom: "2024-01-01", dateTo: "2024-04-30", ...options });

test("opis zmian w Wordzie powstaje z danych wykresu", () => {
  const months = ["2024-01-10", "2024-02-10", "2024-03-10", "2024-04-10"];
  const flats = months.flatMap((date, i) => [...sales(date, Array(5).fill(8000 + (i > 1) * 400)), ...sales(date, Array(5).fill(9000 - (i > 1) * 90), "pierwotny")]);
  const { caption, trend } = priceChartText(series(flats), { unit: "zł/m²" });
  assert.equal(caption, "Mediana ceny m² na rynku wtórnym i pierwotnym");
  assert.equal(spaces(trend), "Rynek wtórny: mediana ceny m² wynosiła 8 000 zł/m² w pierwszej połowie okresu i 8 400 zł/m² w drugiej (+5,0%). "
    + "Rynek pierwotny: mediana ceny m² wynosiła 9 000 zł/m² w pierwszej połowie okresu i 8 910 zł/m² w drugiej (-1,0%).");
  const homes = priceChartText(series(months.flatMap(date => sales(date, Array(4).fill(700_000))), { land: true }), { unit: "zł", homes: true });
  assert.equal(homes.caption, "Mediana ceny transakcji w czasie – budynki mieszkalne");
  assert.match(spaces(homes.trend), /^Budynki mieszkalne: mediana ceny transakcji wynosiła 700 000 zł .* \(0,0%\)\.$/);
  assert.equal(priceChartText(series(sales("2024-01-10", [1, 2, 3])), { unit: "zł" }).trend, "");
  assert.equal(priceChartText(series([]), { unit: "zł" }).trend, "");
});

test("grunt zabudowany bez jednostki trafia do Worda z ceną całej nieruchomości", () => {
  const row = { rate_class: "unconfirmed", price: "800000", price_m2: 5, act_buildings_count: 0, building_count: 2, act_parcels_area_total_m2: 900, area: 100 };
  const records = wordExportRecords({ rows: [row, { ...row, rate_class: "excluded" }, { ...row, price: null }], records: [] }, true, true);
  assert.equal(records.length, 1);
  const { price, price_m2, building_count, area, price_source } = records[0];
  assert.deepEqual({ price, price_m2, building_count, area, price_source },
    { price: 800_000, price_m2: null, building_count: 2, area: 900, price_source: "tran_cena_brutto" });
});

const scope = "Analizę oparto na transakcjach zarejestrowanych w Rejestrze. Cenę obliczono jako iloraz ceny i powierzchni; "
  + "cenę całej transakcji wykorzystano tylko wtedy, gdy obejmowała ona dokładnie jedną działkę.";
const indicator = "Pomocniczy wskaźnik ceny łącznej (grunt wraz z budynkami) na 1 m² powierzchni użytkowej budynków udało się wyznaczyć "
  + "dla 602 z 602 transakcji (średnio 6 788 zł/m²), ponieważ Rejestr podaje ją dla części budynków.";

test("opis metody w Wordzie odpowiada obecnym obliczeniom", () => {
  const land = reportTextEditor({ kind: "land", unit: "", trend: "Zmiana.", count: 336, trimmed: 18 });
  assert.equal(land(scope), "Analizę oparto na transakcjach zarejestrowanych w Rejestrze. Cenę obliczono jako iloraz ceny i powierzchni. "
    + "Gdy akt obejmuje kilka działek, cenę całego aktu podzielono przez ich łączną powierzchnię. Pominięto transakcje z cenami skrajnymi: 18.");
  assert.equal(land("W pierwszej części badanego okresu średnia cena jednostkowa wynosiła 1 zł/m². Oznacza to wzrost."), "Zmiana.");
  const places = "transakcji przyjętych do analizy dotyczą jednej miejscowości: Olsztyn.";
  assert.equal(land("Wszystkie 296 " + places), "Miejscowość podano dla 296 z 336 transakcji: Olsztyn.");
  assert.equal(land("Wszystkie 336 " + places), "Wszystkie 336 " + places);
  assert.equal(land("Rynekwtorny"), "Rynek wtórny");
  assert.equal(land("inna ulica; rynek: rynekPierwotny"), "inna ulica; rynek: pierwotny");
  assert.equal(land("Olsztyn, ul. Rynek 7"), "Olsztyn, ul. Rynek 7");
  assert.doesNotMatch(reportTextEditor({ kind: "land", unit: "", trend: "", count: 1 })(scope), /skrajnymi/);
});

test("grunt zabudowany nazywa wybraną jednostkę, a bez niej nie wspomina o cenie m²", () => {
  const footprint = reportTextEditor({ kind: "built", unit: "footprint", trend: "", count: 602 });
  assert.equal(footprint(indicator), "Cena całej nieruchomości w przeliczeniu na 1 m² powierzchni zabudowy wynosi średnio 6 788 zł/m².");
  assert.equal(footprint("Średnia cena łączna / m² budynków (pomocniczo)"), "Średnia cena za m² powierzchni zabudowy");
  assert.equal(footprint("Mediana ceny łącznej / m² budynków (pomocniczo)"), "Mediana ceny za m² powierzchni zabudowy");
  assert.equal(footprint("Wartość jest wyższa o 23,8%. Raport nie wyznacza zweryfikowanej wartości nieruchomości zabudowanej."), "Wartość jest wyższa o 23,8%.");
  assert.equal(footprint("Pominięto udziały. Uwzględniono wyłącznie transakcje, w których wszystkie budynki są rodzaju: mieszkalny lub gospodarczy lub transportu i łączności lub pozostałe niemieszkalne."),
    "Pominięto udziały. Uwzględniono budynki mieszkalne, także z garażem lub budynkami gospodarczymi, bez obiektów komercyjnych.");
  const scopeText = "Analizę oparto na transakcjach z obszaru.";
  assert.equal(reportTextEditor({ kind: "built", unit: "usable", trend: "", count: 9, premisesHomes: 4 })(scopeText), scopeText + " Dołączono domy sprzedane jako lokale: 4.");
  const none = reportTextEditor({ kind: "built", unit: "none", trend: "", count: 598 });
  for (const text of [indicator, "Średnia cena łączna / m² budynków (pomocniczo)", "Wskaźnik pomocniczy – liczba transakcji",
    "Rozkład cen jednostkowych pozwala ocenić, czy zbiór jest skupiony."]) assert.equal(none(text), "");
  assert.equal(none("3. Wskaźnik pomocniczy i przebieg cen"), "3. Przebieg cen");
  const weights = "Wagi podobieństwa zastosowane przy ocenie transakcji porównawczych: powierzchnia - 50%.";
  assert.equal(none(weights), weights);
  assert.equal(reportTextEditor({ kind: "built", unit: "none", trend: "", count: 598, similarity: false })(weights), "");
});

test("Word dzieli wartość nieruchomości analizowanej przez jednostkę porównawczą", () => {
  const input = { unit: "converted", value: 900_000, unitArea: 192, footprint: 120, floors: 2, rates: [4000, 4687.5, 6000, 8000], average: 5671.875, median: 5343.75 };
  const result = compareSubject(input);
  assert.deepEqual([result.own, result.lower, result.higher, result.percentile, result.min, result.max], [4687.5, 1, 2, 38, 4000, 8000]);
  assert.deepEqual(subjectFacts(result).map(row => row.map(spaces)), [
    ["Powierzchnia porównawcza", "192 m² powierzchni przeliczonej (120 m² × 2 × 0,8)"], ["Cena za m² powierzchni przeliczonej", "4 688 zł/m²"]]);
  assert.deepEqual(subjectRow(result, "Mediana cen transakcji porównawczych").map(spaces), ["Mediana cen za m² transakcji", "5 344 zł/m²"]);
  assert.deepEqual(subjectRow(result, "Odchylenie od średniej"), ["Odchylenie od średniej", "-17,36%"]);
  assert.equal(subjectRow(result, "Rodzaj nieruchomości"), undefined);
  const edit = text => spaces(subjectTextEditor(result)(text));
  const own = "Cena nieruchomości analizowanej za m² powierzchni przeliczonej ";
  assert.equal(edit("Wartość nieruchomości analizowanej (900 000 zł) jest wyższa od mediany cen o 41,2%."),
    own + "(4 688 zł/m²) jest niższa od mediany transakcji (5 344 zł/m²) o 12,3%.");
  assert.equal(edit("Wartość nieruchomości analizowanej jest wyższa niż cena w 83% transakcji porównawczych i odbiega od mediany cen o +41,2%."),
    own + "jest wyższa niż w 38% transakcji porównawczych.");
  assert.equal(edit("Wartość nieruchomości analizowanej jest wyższa od mediany cen transakcji o 41,2% i wyższa od ich średniej o 13,7%. Ceny obejmują grunt."),
    own + "jest niższa od mediany transakcji o 12,3% i niższa od średniej o 17,4%.");
  assert.equal(edit("Cena całej nieruchomości w przeliczeniu na 1 m² powierzchni przeliczonej wynosi średnio 6 288 zł/m²."), "");
  assert.equal(edit("Wartość nieruchomości"), "Wartość nieruchomości");

  const footprint = compareSubject({ ...input, unit: "footprint", unitArea: 120, median: 7500 });
  assert.deepEqual([footprint.own, footprint.formula], [7500, ""]);
  assert.match(subjectTextEditor(footprint)("Wartość nieruchomości analizowanej (1 zł) jest wyższa od mediany cen o 1%."), /jest równa medianie transakcji\.$/);
  for (const missing of [{ unit: "none" }, { value: null }, { unitArea: null }, { rates: [] }]) assert.equal(compareSubject({ ...input, ...missing }), null);
});

test("Word podaje podobieństwo według powierzchni porównawczej", () => {
  const ranked = [{ date: "2025-01-03", similarity_score: 100, rate_area: 191.6 }, { date: "", similarity_score: 64.2, rate_area: 1200 }];
  assert.deepEqual(similarCells(ranked, 1, "2025-01-03"), { score: "100,0%", area: "192", exactArea: "191,60" });
  assert.equal(similarCells(ranked, 2, "—").score, "64,2%");
  assert.throws(() => similarCells(ranked, 1, "2025-01-04"), /dopasować/);
  assert.throws(() => similarCells(ranked, 3, "—"), /dopasować/);
  assert.deepEqual(keepOrder({ market: "wtorny", w_area: "70" }), { market: "wtorny", w_area: "0", w_location: "0", w_market: "0" });
  const nearest = ["Lp.", "Data", "Adres / działki", "Pow. gruntu m²", "Budynki", "Cena", "Cena/m²", "Podob."];
  const attachment = ["Lp.", "Data", "Adres", "Pow. gruntu m²", "Cena", "Cena/m²"];
  assert.deepEqual(similarColumns(nearest, true), { score: 7, area: 3, exact: false });
  assert.deepEqual(similarColumns(nearest, false), { score: 7, area: -1, exact: false });
  assert.deepEqual(similarColumns([...attachment, "Podob."], true), { score: 6, area: 3, exact: true });
  assert.deepEqual(similarColumns(attachment, false), { score: -1, area: 3, exact: true });
  assert.equal(similarColumns(["Grupa", "Liczba transakcji"], true), null);
  const land = reportTextEditor({ kind: "built", unit: "converted", trend: "", count: 9, weights: [60, 40], byUnit: false });
  assert.equal(land("Wagi: powierzchnia - 0%, Lokalizacja - 0%, Rynek - 0%."), "Wagi: powierzchnia - 60%, Lokalizacja - 40%.");
  assert.doesNotMatch(land("Podob. oznacza ocenę na podstawie powierzchni, lokalizacji i rodzaju rynku."), /porównawczej/);
  const edit = reportTextEditor({ kind: "built", unit: "converted", trend: "", count: 9, nearby: true, weights: [60, 40] });
  assert.equal(edit("Wagi podobieństwa zastosowane przy ocenie transakcji porównawczych: powierzchnia - 0%, Lokalizacja - 0%, Rynek - 0%."),
    "Wagi podobieństwa zastosowane przy ocenie transakcji porównawczych: powierzchnia porównawcza - 60%, odległość od nieruchomości analizowanej - 40%.");
  assert.equal(edit("Podob. oznacza ocenę podobieństwa transakcji, wyznaczoną na podstawie powierzchni, lokalizacji i rodzaju rynku."),
    "Podob. oznacza ocenę podobieństwa transakcji, wyznaczoną na podstawie powierzchni porównawczej i odległości (do 1,5 km).");
});

test("tabele grup w Wordzie podają ceny za m² jednostki", () => {
  const sale = (price_m2, area, building_count, building_types, market, city) => ({ price_m2, area, building_count, building_types, market, city });
  const records = [
    sale(4000, 999, 1, "mieszkalny", "rynekWtorny", "Testowo"), sale(6000, 500, "2", "mieszkalny, gospodarczy", "rynekWtorny", "Testowo"),
    sale(8000, 1000, 5, "mieszkalny", "rynekPierwotny", "Testowo"), sale(9000, 3000, 0, "", "", ""),
  ];
  const groups = rows => unitGroups(records, rows.map(([name, count]) => ({ name, count })));
  const area = groups([["do 1 000 m² (przedział gruntu analizowanego)", 2], ["1 000–3 000 m²", 1], ["3 000–10 000 m²", 1]]);
  assert.equal(area.key, "area");
  assert.deepEqual(area.rows.map(row => [row.average, row.median]), [[5000, 5000], [8000, 8000], [9000, 9000]]);
  assert.equal(groups([["1 budynek", 1], ["2 budynki", 1], ["3 i więcej budynków", 1]]).key, "buildings");
  assert.deepEqual(groups([["Mieszkalny", 2], ["Pozostałe zestawy", 1]]).rows.map(row => row.average), [6000, 6000]);
  assert.equal(groups([["Testowo", 3]]).key, "place");
  // Inna liczebność niż w tabeli zostawia ją bez zmian.
  assert.equal(groups([["1 budynek", 2], ["2 budynki", 1]]), null);
  assert.equal(groups([]), null);

  const types = groups([["Mieszkalny", 2], ["Mieszkalny, gospodarczy", 1]]).rows, market = groups([["Rynek pierwotny", 1], ["Rynek wtórny", 2]]).rows;
  const edit = groupTextEditor(records, { types: types.map((row, i) => ({ ...row, average: i ? 7000 : 6500 })), market });
  assert.equal(spaces(edit("Najczęstszy zestaw to: Mieszkalny (50% zbioru). Najwyższą średnią cenę transakcji odnotowano dla zestawu „Mieszkalny” (900 000 zł), najniższą dla „X” (1 zł).")),
    "Najczęstszy zestaw to: Mieszkalny (50% zbioru). Najwyższą średnią cenę za m² odnotowano dla zestawu „Mieszkalny, gospodarczy” (7 000 zł/m²), najniższą dla „Mieszkalny” (6 500 zł/m²).");
  assert.equal(spaces(edit("Wyższą średnią cenę transakcji odnotowano dla kategorii „Rynek wtórny” (2 zł), niższą dla „Rynek pierwotny” (1 zł).")),
    "Wyższą średnią cenę za m² odnotowano dla kategorii „Rynek pierwotny” (8 000 zł/m²), niższą dla „Rynek wtórny” (5 000 zł/m²).");
  const all = "Wszystkie transakcje dotyczą kategorii „Rynek wtórny”.";
  assert.equal(groupTextEditor(records, { market: [{ name: "Rynek wtórny", count: 2 }] })(all), "Rodzaj rynku podano dla 2 z 4 transakcji.");
  assert.equal(groupTextEditor(records, { market: [{ name: "Rynek wtórny", count: 4 }] })(all), all);
  const towns = [...records.slice(0, 3), ...records.slice(0, 3).map(row => ({ ...row, city: "Próbna", price_m2: row.price_m2 * 1.5 }))];
  assert.equal(spaces(groupTextEditor(towns, { place: [] })("Wśród miejscowości z co najmniej trzema transakcjami najwyższą średnią cenę transakcji odnotowano w miejscowości A (1 zł), najniższą w miejscowości B (1 zł); różnica wynosi 9%, co świadczy o zróżnicowaniu.")),
    "Wśród miejscowości z co najmniej trzema transakcjami najwyższą średnią cenę za m² odnotowano w miejscowości Próbna (9 000 zł/m²), najniższą w miejscowości Testowo (6 000 zł/m²); różnica wynosi 50%.");
});

test("opis lokalizacji w Wordzie nie powtarza udogodnień", () => {
  const edit = reportTextEditor({ kind: "flats", unit: "", trend: "", count: 1 });
  const everything = "placówki edukacyjne i opiekuńcze, handel i usługi codzienne, komunikację publiczną, podstawowe usługi zdrowotne lub apteki "
    + "oraz tereny zielone, rekreacyjne lub zbiorniki wodne";
  const near = "W bezpośrednim otoczeniu, do około 500 m, ", far = " W dalszym otoczeniu, w przybliżeniu od 500 do 1200 m, dostępne są dodatkowo ";
  const none = " W dalszym otoczeniu, do około 1200 m, nie rozpoznano istotnego uzupełnienia infrastruktury w danych OSM.";
  const score = " Łączny wskaźnik atrakcyjności lokalizacji wynosi 100/100 pkt.";
  assert.equal(edit("W promieniu około 500 m od środka skupienia transakcji w miejscowości Nowa Wieś, rozpoznano " + everything
    + ". Dalej, w odległości od 500 do 1200 m od tego punktu, dostępne są dodatkowo " + everything + "." + score),
  "Udogodnienia w promieniu 500 m od środka skupienia transakcji w miejscowości Nowa Wieś: placówki edukacyjne i opiekuńcze, sklepy i usługi, "
    + "komunikacja publiczna, apteki lub placówki zdrowia oraz tereny zielone lub woda." + score);
  assert.equal(edit(near + "rozpoznano komunikację publiczną." + far + "handel i usługi codzienne oraz komunikację publiczną." + score),
    "Udogodnienia w promieniu 500 m od środka obszaru transakcji: komunikacja publiczna. Dodatkowo w promieniu 1200 m: sklepy i usługi." + score);
  assert.equal(edit(near + "nie rozpoznano istotnych elementów infrastruktury codziennej w danych OSM." + far + everything + "." + score),
    "Udogodnienia w promieniu 1200 m od środka obszaru transakcji: placówki edukacyjne i opiekuńcze, sklepy i usługi, komunikacja publiczna, "
    + "apteki lub placówki zdrowia oraz tereny zielone lub woda." + score);
  assert.equal(edit(near + "rozpoznano handel i usługi codzienne." + none), "Udogodnienia w promieniu 500 m od środka obszaru transakcji: sklepy i usługi.");
});

test("ocena lokalizacji w Wordzie liczona jest od nieruchomości ze Startu", () => {
  const place = { name: "Testowo" }, params = { layer: "dzialki", land_record_mode: "built_land", city: "Testowo", subject_value: "500000" };
  const at = (role, extra) => ({ place, point: { lat: 53.1, lon: 20.2, role }, ...extra });
  const parcel = subjectLocationRequest(at("parcel", { parcel: { id: "286201_1.0001.12/3" } }), params);
  assert.equal(parcel.centre, "nieruchomości analizowanej");
  assert.deepEqual([parcel.point, parcel.label], [[53.1, 20.2], "nieruchomość analizowana"]);
  assert.deepEqual(parcel.body.params, { layer: "dzialki", land_record_mode: "built_land", area_mode: "radius", use_radius: "true",
    radius_m: "1200", center_lat: "53.1", center_lon: "20.2" });
  assert.ok(parcel.body.records.length === 3 && parcel.body.records.every(row => !("lat" in row) && !("address" in row)));
  const street = { name: "ul. Przykładowa", number: "1" };
  assert.equal(subjectLocationRequest(at("address", { street }), params).centre, "nieruchomości analizowanej");
  const { centre, label } = subjectLocationRequest(at("street", { street }), params);
  assert.deepEqual([centre, label], ["punktu orientacyjnego wybranej ulicy", "punkt orientacyjny wybranej ulicy"]);
  assert.equal(subjectLocationRequest(at("place"), params), null);
  assert.equal(subjectLocationRequest({ place }, params), null);
  assert.equal(subjectLocationRequest(undefined, params), null);
});

test("teksty raportu Word podają punkt i ocenę wybranej nieruchomości", () => {
  const summary = "Atrakcyjność lokalizacji oceniono na 69 pkt na 100 (dobra atrakcyjność lokalizacji).";
  const base = { kind: "flats", unit: "", trend: "", count: 1 };
  const edit = reportTextEditor({ ...base, location: { centre: "nieruchomości analizowanej", summary } });
  assert.equal(edit("Atrakcyjność lokalizacji oceniono na 100 pkt na 100 (bardzo wysoka atrakcyjność lokalizacji)."), summary);
  assert.equal(edit("W bezpośrednim otoczeniu, do około 500 m, rozpoznano handel i usługi codzienne. W dalszym otoczeniu, do około 1200 m, nie rozpoznano istotnego uzupełnienia infrastruktury w danych OSM."),
    "Udogodnienia w promieniu 500 m od nieruchomości analizowanej: sklepy i usługi.");
  const method = "Wyposażenie w infrastrukturę (szkoły) oceniono osobno dla największych miejscowości, w promieniu 500 m i 1200 m od środka skupienia transakcji.";
  assert.equal(edit(method), "Wyposażenie w infrastrukturę (szkoły) oceniono w promieniu 500 m i 1200 m od nieruchomości analizowanej.");
  assert.equal(reportTextEditor(base)(method), method);
});

test("znacznik nieruchomości trafia w to samo miejsce mapy co transakcje", () => {
  const at = (lat, lon) => ({ lat, lon });
  const near = (pixel, x, y) => assert.ok(Math.abs(pixel.x - x) < 0.6 && Math.abs(pixel.y - y) < 0.6, JSON.stringify(pixel));
  // Rozrzut 0,1° daje powiększenie 12: jeden stopień długości to 256 · 4096 / 360 pikseli.
  const wide = [at(53.7, 20.4), at("53.8", "20.5"), at(null, null), at(undefined, "")];
  near(mapPixel(wide, "", [53.75, 20.45]), 490, 280);
  near(mapPixel(wide, undefined, [53.75, 20.5]), 490 + 0.05 * 256 * 4096 / 360, 280);
  assert.ok(mapPixel(wide, "", [53.78, 20.45]).y < 200);
  // Mniejszy rozrzut to większe powiększenie.
  near(mapPixel([at(53.75, 20.45), at(53.75, 20.46)], "", [53.75, 20.46]), 490 + 0.005 * 256 * 2 ** 15 / 360, 280);
  // Własny obszar też wpływa na kadr.
  near(mapPixel([at(53.75, 20.4)], "53.75,20.4|53.75,20.5|53.75,20.5", [53.75, 20.45]), 490, 280);
  assert.equal(mapPixel(wide, "", [54.5, 20.45]), null);
  assert.equal(mapPixel([at(null, null)], "", [53.75, 20.45]), null);
});

test("podobieństwo w Wordzie uwzględnia odległość od działki lub adresu", () => {
  const place = { name: "Testowo" }, street = { name: "ul. Przykładowa", number: "1" };
  const nearby = (role, params) => subjectLocationRequest({ place, street, parcel: { id: "286201_1.0001.12/3" }, point: { lat: 53, lon: 20, role } }, params).nearby;
  assert.deepEqual([nearby("parcel", {}), nearby("address", {}), nearby("street", {}), nearby("address", { street: "Przykładowa" })], [true, true, false, false]);
  const records = [{ lat: 53, lon: 20 }, { lat: "53.01", lon: "20", distance_m: 5 }, { lat: null, lon: null }, { lat: "", lon: 20 }];
  const measured = withSubjectDistance(records, [53, 20]).map(row => row.distance_m);
  assert.deepEqual([measured[0], measured[2], measured[3]], [0, 1500, 1500]);
  assert.ok(Math.abs(measured[1] - 1112) < 2);
  assert.equal(records[1].distance_m, 5);

  const base = { kind: "flats", unit: "", trend: "", count: 1 };
  const weights = "Wagi podobieństwa zastosowane przy ocenie transakcji porównawczych: powierzchnia - 60%, Lokalizacja - 40%, Rynek - 0%.";
  const legend = "Podob. oznacza ocenę podobieństwa transakcji do nieruchomości analizowanej, wyznaczoną na podstawie powierzchni, lokalizacji i rodzaju rynku.";
  const edit = reportTextEditor({ ...base, nearby: true });
  assert.equal(edit(weights), "Wagi podobieństwa zastosowane przy ocenie transakcji porównawczych: powierzchnia - 60%, odległość od nieruchomości analizowanej - 40%.");
  assert.equal(edit(legend), "Podob. oznacza ocenę podobieństwa transakcji do nieruchomości analizowanej, wyznaczoną na podstawie powierzchni i odległości (do 1,5 km).");
  assert.equal(reportTextEditor(base)(weights), weights.replace(", Rynek - 0%", ""));
  assert.match(reportTextEditor(base)(legend), /na podstawie powierzchni i lokalizacji\.$/);
});
