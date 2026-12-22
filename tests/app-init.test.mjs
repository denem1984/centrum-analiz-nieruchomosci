import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";

test("aplikacja startuje, renderuje zakładki i obsługuje kontekst bez sieci", async (t) => {
  const fake = createFakeDom();
  const appVersion = fake.document.createElement("p");
  appVersion.id = "app-version";
  fake.document.body.append(appVersion);
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    fetch: globalThis.fetch,
  };
  const requests = [];
  globalThis.document = fake.document;
  globalThis.window = fake.window;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith("/data/location/units.json")) {
      return { ok: true, json: async () => [
        ["28", "WARMIŃSKO-MAZURSKIE", "województwo", null, null],
        ["2862", "Olsztyn", "miasto na prawach powiatu", null, null],
        ["2862011", "Olsztyn", "gmina miejska", "032862011011", "2862011"],
      ] };
    }
    if (String(url).endsWith("/data/location/places-28.json")) {
      return { ok: true, json: async () => [["0000011", "Przykładowo", "2862011", "miejscowość"]] };
    }
    if (String(url).endsWith("/data/location/streets-28.json")) {
      return { ok: true, json: async () => [["0000011", [["00002", "ul. Świerkowa"], ["00003", "ul. Dębowa"]]]] };
    }
    if (String(url).startsWith("https://services.gugik.gov.pl/uug/")) {
      return { ok: false, status: 503 };
    }
    if (String(url).startsWith("https://ryzyko.ios.gov.pl/")) {
      const hazard = new URL(url).pathname.split("/")[4];
      return { ok: true, json: async () => ({
        info: { sector_id: "water", area_type: "gmina", danger_id: hazard,
          scenario: "rcp85", decade: "2041-2050", variable: "risk" },
        data: [{ area: "2862011", value: hazard === "flood" ? 1 : 2 }],
      }) };
    }
    if (String(url).includes("FeatureServer/0/query")) {
      return { ok: true, json: async () => ({
        spatialReference: { wkid: 4326 },
        features: [{ attributes: { teryt: "2862011" }, geometry: { rings: [[[20, 53], [21, 53], [21, 54], [20, 53]]] } }],
      }) };
    }
    requests.push({ url: String(url), method: options.method });
    return { ok: true, status: 200 };
  };
  t.after(() => {
    if (previous.document === undefined) delete globalThis.document;
    else globalThis.document = previous.document;
    if (previous.window === undefined) delete globalThis.window;
    else globalThis.window = previous.window;
    if (previous.fetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previous.fetch;
  });

  await assert.doesNotReject(() => import("../app/js/main.js?app-init=" + Date.now()));

  const { APP_STAGE, BACKENDS, BACKEND_IDS } = await import("../app/js/config.js");
  await new Promise((resolve) => setImmediate(resolve));

  const links = fake.document.getElementById("module-nav")
    .children.filter((element) => element.tagName === "a");
  assert.equal(links.length, 8);
  assert.ok(links.some(link => link.dataset.moduleLink === "narzedzia" && link.href === "#/narzedzia"));
  assert.ok(links.every(link => link.querySelector("svg")?.getAttribute("aria-hidden") === "true"));
  assert.match(fake.document.getElementById("start-form").className, /dashboard-card/);
  assert.equal(appVersion.textContent, "Centrum Analiz Nieruchomości · wersja " + APP_STAGE);
  assert.equal(fake.document.getElementById("location-summary").textContent, "Nie wybrano lokalizacji");
  assert.equal(fake.document.getElementById("clear-location").listeners.get("click")?.length, 1);

  const expectedRequests = BACKEND_IDS.map((id) => ({
    url: BACKENDS[id].baseUrl + BACKENDS[id].healthPath,
    method: "GET",
  })).sort((a, b) => a.url.localeCompare(b.url));
  const actualRequests = requests.map(({ url, method }) => ({ url, method }))
    .sort((a, b) => a.url.localeCompare(b.url));
  assert.deepEqual(actualRequests, expectedRequests);

  for (const [id, code] of [["voiv", "28"], ["county", "2862"], ["commune", "2862011"]]) {
    const select = fake.document.getElementById("start-" + id);
    select.value = code;
    select.dispatch("change");
  }
  fake.document.getElementById("start-form").dispatch("submit");
  await new Promise((resolve) => setImmediate(resolve));

  assert.match(fake.document.getElementById("location-summary").textContent, /Wybrana lokalizacja: Olsztyn/,
    fake.document.getElementById("start-status").textContent);
  assert.match(fake.document.getElementById("start-map-caption").textContent, /Granica gminy/);
  const climate = fake.document.getElementById("start-climate-result");
  assert.deepEqual(climate.children.slice(1, 3).map((row) => row.textContent), ["Powodzie · 1/5", "Podtopienia · 2/5"]);
  assert.doesNotMatch(climate.textContent, /spełnia|próg/i);
  assert.match(fake.window.location.hash, /\?ctx=/);
  const { contextStore } = await import("../app/js/context.js");
  const { propertyVerification } = await import("../app/js/location/property-verification.js");
  const field = id => fake.document.getElementById("start-" + id);
  const change = (id, value, event = "change") => { field(id).value = value; field(id).dispatch(event); };
  const turn = () => new Promise(resolve => setImmediate(resolve));
  change("mode", "address");
  change("place-query", "Przykladowo", "input");
  field("find-place").click();
  await turn();
  change("place", "0000011");
  await turn();
  change("street-filter", "UL swier", "input");
  assert.deepEqual(field("street").children.map(option => option.value), ["", "00002"]);
  change("street", "00002");
  assert.match(field("status").textContent, /Ulica wybrana/);
  change("house", "1A", "input");
  field("form").dispatch("submit");
  await turn();
  assert.equal(contextStore.get().street?.number, "1A", field("status").textContent);
  const addressContext = contextStore.get();
  const addressHash = fake.window.location.hash;
  assert.equal(field("unit-number").parentElement.parentElement.hidden, false);
  change("unit-number", " 12B ");
  assert.equal(propertyVerification.get().state.unitNumber, "12B");
  assert.equal(field("unit-number").value, "12B");
  assert.equal(field("energy-unitNumber").value, "12B");
  assert.equal(contextStore.get(), addressContext);
  assert.equal(fake.window.location.hash, addressHash);
  change("street", "");
  assert.equal(field("house").value, "");
  assert.equal(field("street-filter").value, "");
  assert.match(field("status").textContent, /całą miejscowość/);
  field("form").dispatch("submit");
  await turn();
  assert.equal(contextStore.get().kind, "miejscowosc");
  assert.equal(field("unit-number").parentElement.parentElement.hidden, true);
  assert.equal(propertyVerification.get().state.unitNumber, "");
  assert.equal(contextStore.get().place.simc7, "0000011");
  assert.equal(contextStore.get().street, undefined);
  const contextHash = fake.window.location.hash;
  fake.window.location.hash = contextHash.replace("#/start", "#/raport");
  fake.window.dispatch("hashchange");
  assert.equal(fake.document.querySelectorAll("[data-report-section]").length, 1);
  assert.match(fake.document.querySelector('[data-report-section="verification"]').textContent, /Podtopienia.*2\/5/);
  assert.ok(fake.document.getElementById("combined-download"));
  assert.ok(fake.document.getElementById("combined-download").querySelector("svg"));
  const { combinedReport } = await import("../app/js/location/combined-report.js");
  assert.equal(fake.document.querySelector('[data-report-section="oferty"]'), null);
  assert.ok(combinedReport.save(contextStore.get(), "oferty", { state: "ready", facts: [["Próba", "Wynik z testu."]] }));
  const offerSection = fake.document.querySelector('[data-report-section="oferty"]');
  assert.equal(offerSection.dataset.reportState, "ready");
  assert.equal(offerSection.querySelectorAll("table").length, 1);
  assert.match(offerSection.textContent, /Wynik z testu\./);

  const navigate = (route, hash = contextHash) => {
    fake.window.location.hash = hash.replace("#/start", "#/" + route);
    fake.window.dispatch("hashchange");
  };
  navigate("oferty");
  const offers = fake.document.querySelector("[data-oferty]");
  assert.ok(offers);
  navigate("podobne");
  assert.equal(fake.document.querySelector("[data-oferty]"), null);
  navigate("oferty");
  assert.equal(fake.document.querySelector("[data-oferty]"), offers);

  const { mountParcelPdf } = await import("../app/js/modules/dzialki/report-ui.js");
  const list = mountParcelPdf(fake.document.createElement("div"), { getMapNode: () => null, readParcel: async ({ id }) => ({ id, fields: [] }) });
  const leaving = () => { let stopped = false; fake.window.dispatch("beforeunload", { preventDefault() { stopped = true; } }); return stopped; };
  const questions = [];
  let answer = false;
  fake.window.confirm = (text) => { questions.push(text); return answer; };
  assert.equal(leaving(), false, "pusta lista nie zatrzymuje zamknięcia strony");
  await list.addParcel({ id: "998877_2.0001.12/3" });
  assert.equal(leaving(), true);
  navigate("rcn");
  navigate("oferty");
  assert.equal(questions.length, 0, "zmiana zakładki nie pyta");
  fake.document.getElementById("clear-location").click();
  navigate("rcn", addressHash);
  assert.equal(questions.length, 2);
  assert.match(questions[0], /działki: 1, widoki mapy: 0/);
  assert.equal(fake.window.location.hash, contextHash.replace("#/start", "#/rcn"), "po odmowie adres wraca do bieżącej lokalizacji");
  assert.equal(contextStore.get().kind, "miejscowosc");
  assert.equal(list.hasDraft(), true);
  navigate("start");
  await turn();
  change("place-query", "", "input");
  change("voiv", "28"); change("county", "2862"); change("commune", "2862011");
  field("form").dispatch("submit");
  await turn();
  assert.equal(questions.length, 3, field("status").textContent);
  assert.match(field("status").textContent, /Lista raportu została zachowana/);
  assert.equal(contextStore.get().kind, "miejscowosc");
  navigate("oferty");
  answer = true;

  fake.document.getElementById("clear-location").click();
  assert.equal(questions.length, 4);
  assert.equal(list.hasDraft(), false);
  assert.equal(leaving(), false);
  list.cleanup();
  assert.equal(fake.document.getElementById("location-summary").textContent, "Nie wybrano lokalizacji");
  assert.doesNotMatch(fake.window.location.hash, /\?ctx=/);
  navigate("oferty");
  assert.notEqual(fake.document.querySelector("[data-oferty]"), offers);
  navigate("gminy");
  const gminy = fake.document.querySelector("[data-gminy]");
  assert.ok(gminy);
  navigate("start", "#/start");
  assert.equal(fake.document.querySelector("[data-gminy]"), null);
  navigate("gminy");
  assert.notEqual(fake.document.querySelector("[data-gminy]"), gminy);

  fake.window.location.hash = "#/rcn";
  fake.window.dispatch("hashchange");
  assert.ok(fake.document.querySelector("[data-rcn]"));
  assert.match(fake.document.getElementById("module-view").textContent, /Wczytywanie modułu RCN/);
  fake.window.location.hash = "#/gminy?ctx=%%%";
  fake.window.dispatch("hashchange");
  assert.equal(
    fake.document.getElementById("context-load-status").textContent,
    "Nie udało się wczytać lokalizacji z adresu",
  );
  assert.equal(requests.length, 4, "po inicjalizacji nie powinny wystąpić dodatkowe żądania");
});

