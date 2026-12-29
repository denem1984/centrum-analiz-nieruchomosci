import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decodeContext, encodeContext, validateContext } from "../app/js/context.js";
import { addressPoint, addressUrl, areaGeometry, areaUrl, createStartClient, displayStreetName, wholeCity } from "../app/js/location/start-client.js";
import { addressText, locationLine, parcelParts, sharedSubject } from "../app/js/location/shared.js";
import { buildingAddress } from "../app/js/location/property-verification.js";
import { formatLocationSummary } from "../app/js/main.js";

const base = {
  version: "2", source: "start", match: "exact",
  voivodeship: { code: "02", name: "dolnośląskie" },
  powiat: { code: "0201", name: "Powiat testowy" },
  gmina: { terc7: "0201015", name: "Gmina testowa", kind: null },
  canonicalGmina: { terc7: "0201013", name: "Gmina testowa" },
  bdlUnitId: "030210101031",
};
const place = { simc7: "0123450", name: "Miejscowość Testowa", terc7: "0201014" };
const street = { simc7: place.simc7, ulic5: "00002", name: "ul. Świerkowa", number: "1A" };
const address = { ...base, kind: "adres", place, street, point: { role: "address", crs: "EPSG:4326", lat: 51, lon: 17 } };

test("v2 zachowuje kody, powiązanie ulicy z SIMC i dokładność punktu w URL", () => {
  assert.deepEqual(decodeContext(encodeContext(address).encoded).context, address);
  assert.match(validateContext({ ...address, street: { ...street, simc7: "0123451" } }).reason, /zgodnego kodu/);
  assert.match(validateContext({ ...address, point: { ...address.point, role: "parcel" } }).reason, /dokładność/);
  assert.equal(sharedSubject({ ...address, point: { ...address.point, role: "area" } }), null);
  assert.deepEqual(sharedSubject(address).point, [51, 17]);
  assert.match(validateContext({ ...address, canonicalGmina: { ...base.canonicalGmina, terc7: "0201023" } }).reason, /nadrzędnej/);
});

test("adres we wsi bez ulic to miejscowość z numerem domu", () => {
  const village = { ...base, kind: "adres", place: { ...place, number: "20A" }, point: address.point };
  assert.deepEqual(decodeContext(encodeContext(village).encoded).context, village);
  const name = "Miejscowość Testowa 20A";
  assert.equal(addressText(village), name);
  assert.equal(buildingAddress(village), name);
  assert.equal(sharedSubject(village).title, name);
  assert.equal(locationLine(village), name + " · gmina Gmina testowa");
  assert.match(formatLocationSummary(village), /: Miejscowość Testowa 20A · gmina: /);
  // Adres z ulicą i sama miejscowość wyglądają tak jak wcześniej.
  assert.equal(buildingAddress(address), "Miejscowość Testowa, ul. Świerkowa 1A");
  assert.equal(locationLine(address), "Miejscowość Testowa · ul. Świerkowa 1A · gmina Gmina testowa");
  assert.equal(locationLine({ ...address, gmina: { terc7: "0201011", name: "Testowo", kind: 1 } }), "Miejscowość Testowa · ul. Świerkowa 1A · miasto Testowo");
  assert.equal(buildingAddress({ ...village, place }), "");
  assert.match(validateContext({ ...village, place }).reason, /numer domu/);
  assert.match(validateContext({ ...village, kind: "miejscowosc", place }).reason, /dokładność/);
  assert.match(validateContext({ ...village, street }).reason, /razem z ulicą/);
});

test("działka i obręb muszą mieć zgodne identyfikatory, a arkusz zachowuje część AR", () => {
  const id = "020101_5.0001.AR_2.12/3";
  const parcel = { ...base, kind: "dzialka", district: { id: "020101_5.0001", name: "Testowy" }, parcel: { id } };
  assert.deepEqual(decodeContext(encodeContext(parcel).encoded).context, parcel);
  assert.deepEqual(parcelParts(id), { districtId: "020101_5.0001", number: "AR_2.12/3", terc: "0201015" });
  assert.equal(parcelParts("020101_5.0001.12/*"), null);
  assert.match(validateContext({ ...parcel, parcel: { id: "020101_5.0002.12/3" } }).reason, /nie odpowiada obrębowi/);
  assert.match(validateContext({ ...parcel, district: { id: "020101_4.0001", name: "Inny" } }).reason, /nie należy/);
});

test("przekazuje dokładne adresy PRG, UUG i istniejących zapytań ULDK", async () => {
  assert.equal(areaUrl("0201013"), "https://mapy.geoportal.gov.pl/wss/ims/maps/PRG_gugik_wyszukiwarka/FeatureServer/0/query?where=teryt%3D%270201013%27&outFields=teryt%2Cnazwa&returnGeometry=true&outSR=4326&f=json");
  assert.equal(addressUrl(place, street), "https://services.gugik.gov.pl/uug/?request=GetAddress&address=Miejscowo%C5%9B%C4%87+Testowa%2C+%C5%9Awierkowa+1A&teryt=0201");
  assert.equal(new URL(addressUrl(place, { ulic5: null, number: "20" })).searchParams.get("address"), "Miejscowość Testowa, 20");
  assert.equal(displayStreetName("al. Aleja Warszawska"), "Aleja Warszawska");
  assert.equal(displayStreetName("ul. Świerkowa"), "ul. Świerkowa");
  const requests = [];
  const client = createStartClient({
    fetchImpl: async (url, { method }) => {
      assert.equal(method, "GET");
      requests.push(url);
      return new Response("0\n020101_4.0001.12/3|0201014|12/3|powiat|gmina|obręb|POLYGON((17 51,17.1 51,17 51.1,17 51))");
    },
  });
  await client.districts("0201015");
  assert.equal(await client.parcel("020101_5.0001", "12/3"), null);
  assert.deepEqual(requests, [
    "https://uldk.gugik.gov.pl/?request=GetRegionByNameOrId&id=020101_5&result=id%2Cteryt%2Cregion%2Ccommune%2Ccounty",
    "https://uldk.gugik.gov.pl/?request=GetParcelById&id=020101_5.0001.12%2F3&result=id%2Cteryt%2Cparcel%2Ccounty%2Ccommune%2Cregion%2Cgeom_wkt&srid=4326",
  ]);
});

test("wynik UUG wymaga dokładnego SIMC, ULIC i numeru oraz odrzuca dwuznaczne położenie", () => {
  const row = { simc: place.simc7, ulic: street.ulic5, number: "1a", x: "500100", y: "500000" };
  const project = ([x]) => [17 + (x - 500100) / 100_000, 51];
  assert.deepEqual(addressPoint({ results: { a: { ...row, simc: "0123451" }, b: row } }, place, street, project), address.point);
  assert.equal(addressPoint({ results: { a: row, b: { ...row, x: "500200" } } }, place, street, project), null);
  assert.equal(addressPoint({ results: { a: { ...row, number: null } } }, place, street, project), null);
  assert.equal(addressPoint({ results: { a: { ...row, ulic: "00003" } } }, place, street, project), null);
  // Numer bez ulicy nie może trafić na dom przy ulicy.
  const plain = { ulic5: null, number: "1A" };
  assert.equal(addressPoint({ results: { a: row } }, place, plain, project), null);
  assert.deepEqual(addressPoint({ results: { a: row, b: { ...row, ulic: null, street: null } } }, place, plain, project), address.point);
  const rings = [[[17, 51], [17.1, 51], [17, 51.1], [17, 51]]];
  assert.equal(areaGeometry({ spatialReference: { wkid: 2180 }, features: [] }, "0201013"), null);
  const payload = { spatialReference: { wkid: 4326 }, features: [{ attributes: { teryt: "0201013" }, geometry: { rings } }] };
  assert.deepEqual(areaGeometry(payload, "0201013").geometry.coordinates, rings);
  assert.equal(areaGeometry(payload, "0201012"), null);
});

test("miasto z ulicami zapisanymi pod dzielnicami ma jedną listę ulic, a dzielnica oznacza całe miasto", async () => {
  const client = createStartClient({ fetchImpl: async (url) => new Response(await readFile(new URL(url))) });
  for (const [province, simc, ulic, name] of [["30", "0969400", "03682", "Dąbrowskiego"], ["14", "0918123", null, "Marszałkowska"],
    ["12", "0950463", null, "Długa"], ["10", "0957650", null, "Piotrkowska"], ["02", "0986283", null, "Legnicka"]]) {
    const places = await client.places(province), city = places.find(([code]) => code === simc);
    assert.equal(city[3], "miasto");
    const streets = await client.streets(province, simc);
    assert.ok(streets.length > 2000 && new Set(streets.map(([code]) => code)).size === streets.length);
    assert.ok(streets.some(([code, street]) => (!ulic || code === ulic) && street.includes(name)), name);
    const districts = places.filter(([, , terc, type]) => ["delegatura", "dzielnica"].includes(type) && terc.startsWith(city[2].slice(0, 4)));
    assert.ok(districts.length > 3 && districts.every(row => wholeCity(places, row) === city));
    assert.ok((await client.streets(province, districts[0][0])).length < streets.length);
  }
  const places = await client.places("30"), part = places.find(([, name]) => name === "Jeżyce");
  assert.equal(wholeCity(places, part), part);
  assert.equal(wholeCity(places, undefined), undefined);
  assert.deepEqual(await client.streets("30", part[0]), []);
});

test("opublikowane słowniki rozróżniają Olsztyn miejski i wiejski, zachowują polską pisownię i parę SIMC–ULIC", async () => {
  const get = async (name) => JSON.parse(await readFile(new URL("../app/data/location/" + name + ".json", import.meta.url), "utf8"));
  const [units, places, streets] = await Promise.all([get("units"), get("places-28"), get("streets-28")]);
  assert.equal(units.length, 4360);
  const matches = places.filter(([, name]) => name === "Olsztyn");
  assert.ok(matches.some(([simc, , terc]) => simc === "0964465" && terc === "2862011"));
  assert.ok(matches.every((row) => row[0].length === 7));
  const olsztyn = streets.find(([simc]) => simc === "0964465")[1];
  assert.ok(olsztyn.some(([ulic, name]) => ulic === "38564" && name.includes("Warszawska")));
  assert.ok(places.some(([, name]) => name.includes("Ł")));
});
