import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { buildBrowserLaunchArgs, CdpConnection, chooseBrowserPath, waitForDebugger } from "./browser-smoke.mjs";
import { createStaticServer } from "./serve.mjs";
import { openSmokeBudget } from "./smoke-budget.mjs";
import { checkWordExportParts } from "./rcn-word-export-check.mjs";

const [headed, browserFlag, browserArg, flag, customTask, baseFlag, baseWord] = process.argv.slice(2);
assert.ok(headed === "--headed" && browserFlag === "--browser" && browserArg
  && (!flag || flag === "--task" && customTask) && (!baseFlag || baseFlag === "--base-word" && baseWord),
  'Użycie: node scripts/rcn-offers-report-smoke.mjs --headed --browser "ścieżka do Edge" [--task nazwa [--base-word plik]]');
const task = customTask ?? "m9-rcn-oferty";
const browserPath = chooseBrowserPath({ explicitPath: browserArg });
assert.ok(browserPath);
const artifacts = resolve(".local-results", "rcn-offers-report-smoke");
await mkdir(artifacts, { recursive: true });
const output = await mkdtemp(join(artifacts, "run-"));
const budget = await openSmokeBudget(resolve(".local-results", "budgets", task + ".json"), task);
try { assert.ok(await budget.reserveLaunch(), "Wyczerpano budżet M9"); } finally { await budget.close(); }
const profile = join(output, "profile");
const child = spawn(browserPath, buildBrowserLaunchArgs({ headed: true, profile }), { stdio: "ignore" });
const server = createStaticServer();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const cfb = createRequire(import.meta.url)("../app/vendor/oferty/sheetjs-0.20.3/xlsx.mini.min.js").CFB;
const errors = [];
const external = [];
let browser;
let page;

async function evaluate(expression) {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression: `(async () => {
      const id = (name) => document.getElementById("start-" + name);
      const rcn = (name) => document.querySelector("[data-rcn]")?.shadowRoot?.getElementById(name);
      const offers = (name) => document.querySelector("[data-oferty]")?.querySelector('[data-part="' + name + '"]');
      const go = (route) => document.querySelector('[data-module-link="' + route + '"]').click();
      const change = (element, value, event = "change") => {
        element.value = value;
        element.dispatchEvent(new Event(event, { bubbles: true }));
      };
      return (${expression});
    })()`, awaitPromise: true, returnByValue: true,
  });
  if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
  return result.value;
}

async function screenshot(name) {
  const { data } = await page.command("Page.captureScreenshot", { format: "png" });
  await writeFile(join(output, name + ".png"), Buffer.from(data, "base64"));
}

async function check(expression) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await evaluate(expression)) return;
    await delay(60);
  }
  await screenshot("blad");
  throw new Error(expression + " · " + await evaluate(
    "rcn('status')?.textContent ?? offers('status')?.textContent ?? id('status')?.textContent",
  ));
}

async function openRcn() {
  await evaluate("go('rcn')");
  await check("rcn('city')?.value === 'Olsztyn' && rcn('status').textContent && !rcn('searchBtn').disabled");
  if (!await evaluate("rcn('status').textContent.includes('Transakcje: 12')")) {
    await evaluate("rcn('last24').click(), rcn('searchBtn').click()");
  }
  await check("rcn('status').textContent.includes('Transakcje: 12')");
}

async function lookupOffers(type) {
  await evaluate("go('oferty')");
  await check("offers('submit') && !offers('submit').disabled");
  await evaluate(`change(offers('propertyType'), ${JSON.stringify(type)}), offers('form').requestSubmit()`);
  await check("!offers('results').hidden && offers('status').textContent.includes('Znaleziono')");
}

async function readDownload(name) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const buffer = await readFile(join(output, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (buffer?.length) {
      const archive = cfb.read(buffer, { type: "buffer" });
      assert.ok(cfb.find(archive, "/[Content_Types].xml"));
      assert.ok(cfb.find(archive, "/_rels/.rels"));
      return archive;
    }
    await delay(80);
  }
  throw new Error("Nie pobrano " + name);
}

function wordPart(archive, part) {
  return new TextDecoder().decode(cfb.find(archive, "/" + part).content);
}

function checkAnalysis(xml, count, median) {
  const appendix = xml.slice(xml.indexOf("Analiza cen ofertowych"));
  assert.equal((appendix.match(/<w:tbl>/g) ?? []).length, 4);
  assert.match(appendix, /Rozkład cen całkowitych w zł/);
  assert.match(appendix, /Rozkład cen za m² w zł/);
  const priceRow = [...appendix.matchAll(/<w:tr>.*?<\/w:tr>/gs)].find(([row]) => row.includes("Cena za m² (zł/m²)"))?.[0];
  assert.ok(priceRow);
  const values = [...priceRow.matchAll(/<w:t>([^<]*)<\/w:t>/g)].map(([, value]) => value.replace(/\s/g, ""));
  assert.deepEqual(values.slice(1), [count, median, median].map(String));
}

const offersFixture = {
  place: { name: "Przykład & test", simc: "0123456", teryt: "0201011" },
  propertyType: "mieszkanie", at: "2026-10-01T10:00:00Z", areaFilter: "bez filtra powierzchni",
  radius: 0, count: 1, sources: 5, failedSources: 0, limitedRadiusSources: 0,
  totalPrices: { count: 1, mean: 360000, median: 360000 },
  unitPrices: { count: 1, mean: 6000, median: 6000 },
  priceBands: { total: [{ lower: 360000, upper: 360000, count: 1 }], unit: [{ lower: 6000, upper: 6000, count: 1 }] },
};

try {
  const { port, version } = await waitForDebugger(profile, child);
  browser = new CdpConnection(version.webSocketDebuggerUrl);
  await browser.connect();
  const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  page = new CdpConnection(tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl);
  await page.connect();
  page.onEvent = ({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      const url = new URL(params.request.url);
      const local = url.origin === origin;
      if (!local) external.push(url.hostname + url.pathname);
      void page.command(local ? "Fetch.continueRequest" : "Fetch.failRequest", {
        requestId: params.requestId,
        ...(!local && { errorReason: "BlockedByClient" }),
      }).catch((error) => errors.push(error.message));
    }
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
  };
  await page.command("Page.enable");
  await page.command("Page.bringToFront");
  await page.command("Runtime.enable");
  await page.command("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
  await page.command("Page.setDownloadBehavior", { behavior: "allow", downloadPath: output });
  await page.command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.command("Page.navigate", { url: origin + "/?start=demo#/start" });
  await check("id('submit') && !id('submit').disabled");
  await evaluate("change(id('place-query'), 'Olsztyn', 'input'), id('find-place').click()");
  await check("Array.from(id('place').options).some(x => x.value === '0964465')");
  await evaluate("change(id('place'), '0964465'), id('form').requestSubmit()");
  await check("location.hash.includes('ctx=')");

  await openRcn();
  await check("rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('Najpierw wyszukaj Oferty')");
  await evaluate("rcn('pdfBtn').click()");
  const standardArchive = await readDownload("raport_rcn.docx");
  const standard = wordPart(standardArchive, "word/document.xml");
  assert.match(standard, /Raport cen transakcyjnych RCN/);
  assert.match(standard, /Kondygnacja przykładowego lokalu · 1/);
  assert.doesNotMatch(standard, /Analiza cen ofertowych|Gemini/);
  await lookupOffers("dom");
  await openRcn();
  await check("rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('typu „mieszkanie”')");
  await lookupOffers("mieszkanie");
  await openRcn();
  await check("!rcn('includeOffers').disabled && rcn('reportOffersStatus').textContent.includes('5 ofert')");
  await evaluate("rcn('includeOffers').click()");
  await check("rcn('reportOffersScope').value === 'all' && !rcn('reportOffersScopeLabel').hidden");
  await evaluate("change(rcn('reportOffersScope'), 'selected'), rcn('pdfBtn').click()");
  await check("rcn('status').textContent.includes('Zaznacz co najmniej jedną ofertę')");
  await evaluate("go('oferty')");
  await check("offers('offers')?.querySelector('[data-offer]')");
  await evaluate(`offers('offers').querySelector('[data-offer="0"]').click(),
    offers('offers').querySelector('[data-offer="2"]').click(), go('rcn')`);
  await check("rcn('reportOffersStatus')?.textContent.includes('2 oferty') && rcn('reportOffersScope').value === 'selected'");
  await evaluate("rcn('pdfBtn').click()");
  const selectedArchive = await readDownload("raport_rcn_z_zaznaczonymi_ofertami.docx");
  checkWordExportParts(standardArchive, selectedArchive, { combined: true });
  const selected = wordPart(selectedArchive, "word/document.xml");
  assert.match(selected, /Tylko zaznaczone · 2 z 5/);
  checkAnalysis(selected, 2, 7650);

  await check("!rcn('pdfBtn').disabled");
  await evaluate("change(rcn('reportOffersScope'), 'all'), rcn('pdfBtn').click()");
  const combinedArchive = await readDownload("raport_rcn_z_ofertami.docx");
  checkWordExportParts(standardArchive, combinedArchive, { combined: true });
  const combined = wordPart(combinedArchive, "word/document.xml");
  for (const text of ["Raport cen transakcyjnych RCN", "Analiza cen ofertowych", "SIMC 0964465", "Wszystkie wyniki · 5 ofert po usunięciu duplikatów",
    "Statystyki cen ofertowych", "osobnych prób"]) {
    assert.ok(combined.includes(text), text);
  }
  checkAnalysis(combined, 5, 7900);
  assert.ok(combined.indexOf("Raport cen transakcyjnych RCN") < combined.indexOf("Analiza cen ofertowych"));
  assert.match(combined, /w:val="nextPage"/);
  assert.match(wordPart(combinedArchive, "word/footerOferty1.xml"), /Źródło danych: portale ofertowe/);
  assert.match(wordPart(combinedArchive, "[Content_Types].xml"), /PartName="\/word\/footerOferty1\.xml"/);
  assert.doesNotMatch(combined, /example\.com/);
  assert.deepEqual(await evaluate(`await (async () => {
    const { prepareRcnWord } = await import("/js/modules/rcn/report-word.js");
    const cfb = window.XLSX.CFB;
    const encode = (value) => new TextEncoder().encode(value);
    const decode = (value) => new TextDecoder().decode(value);
    const archive = cfb.utils.cfb_new();
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const contentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";
    const originalFooter = '<w:ftr xmlns:w="' + ns + '"><w:p><w:r><w:t>Źródło danych: Rejestr Cen Nieruchomości</w:t></w:r>'
      + '<w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:instrText> NUMPAGES </w:instrText></w:r></w:p></w:ftr>';
    cfb.utils.cfb_add(archive, "word/document.xml", encode(
      '<w:document xmlns:w="' + ns + '" xmlns:r="' + rel + '"><w:body><w:p><w:r><w:t>RCN bazowy</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>Grupa „1–2 piętro”</w:t></w:r></w:p><w:sectPr>'
      + '<w:footerReference w:type="default" r:id="rId7"/><w:pgNumType w:start="1"/><w:titlePg/></w:sectPr></w:body></w:document>',
    ));
    cfb.utils.cfb_add(archive, "word/footer1.xml", encode(originalFooter));
    cfb.utils.cfb_add(archive, "word/_rels/document.xml.rels", encode(
      '<Relationships xmlns="' + packageRel + '"><Relationship Id="rId7" Type="' + rel + '/footer" Target="footer1.xml"/></Relationships>',
    ));
    cfb.utils.cfb_add(archive, "[Content_Types].xml", encode('<Types xmlns="' + contentTypes + '"/>'));
    cfb.utils.cfb_add(archive, "word/styles.xml", encode('<w:styles xmlns:w="' + ns + '"/>'));
    const base = new Blob([cfb.write(archive, { type: "array", fileType: "zip", compression: true })]);
    const docx = await prepareRcnWord(base, ${JSON.stringify(offersFixture)}, {}, cfb, window);
    const unchanged = await prepareRcnWord(docx, null, {}, cfb, window);
    const files = cfb.read(new Uint8Array(await docx.arrayBuffer()), {type:"array"});
    const xml = new DOMParser().parseFromString(decode(cfb.find(files, "/word/document.xml").content), "application/xml");
    const body = xml.getElementsByTagNameNS(ns, "body")[0];
    const [rcnSection, offersSection] = body.getElementsByTagNameNS(ns, "sectPr");
    const footer = decode(cfb.find(files, "/word/footerOferty1.xml").content);
    return [body.firstElementChild.textContent, body.lastElementChild.localName, body.textContent.includes("Przykład & test"),
      body.textContent.includes("Grupa „Kondygnacje 1–2”"), unchanged === docx,
      decode(cfb.find(files, "/word/styles.xml").content) === '<w:styles xmlns:w="' + ns + '"/>',
      decode(cfb.find(files, "/word/footer1.xml").content) === originalFooter,
      footer.includes("Źródło danych: portale ofertowe") && footer.includes(" PAGE ") && footer.includes(" NUMPAGES "),
      rcnSection.getElementsByTagNameNS(ns, "footerReference")[0].getAttributeNS(rel, "id"),
      offersSection.getElementsByTagNameNS(ns, "footerReference")[0].getAttributeNS(rel, "id"),
      rcnSection.getElementsByTagNameNS(ns, "pgNumType")[0].getAttributeNS(ns, "start"),
      offersSection.getElementsByTagNameNS(ns, "pgNumType")[0].hasAttributeNS(ns, "start"),
      rcnSection.getElementsByTagNameNS(ns, "titlePg").length,
      offersSection.getElementsByTagNameNS(ns, "titlePg").length,
    ];
  })()`), ["RCN bazowy", "sectPr", true, true, true, true, true, true, "rId7", "rIdFooterOferty1", "1", false, 1, 0]);
  const mapRecords = [
    { lat: 53.77, lon: 20.48, price_m2: 1000 },
    { lat: 53.78, lon: 20.49, price_m2: "5000" },
    { lat: 53.79, lon: 20.5, price_m2: null },
    { lat: null, lon: null, price_m2: 12000 },
  ];
  assert.deepEqual(await evaluate(`await (async () => {
    const { appendRcnMapLegend } = await import("/js/modules/rcn/report-word-map-legend.js");
    const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
    const parse = (xml) => new DOMParser().parseFromString(xml, "application/xml");
    const records = ${JSON.stringify(mapRecords)};
    const outcomes = [];
    for (const [width, height, input] of [
      [980, 560, records], [1200, 700, records], [980, 560, records.slice(0, 1)], [980, 560, records.slice(2)], [980, 559, records],
    ]) {
      const doc = parse('<w:body xmlns:w="' + word + '" xmlns:r="' + rel + '" xmlns:a="' + drawing + '">'
        + '<w:p><w:r><w:drawing><a:blip r:embed="rId3"/></w:drawing></w:r></w:p>'
        + '<w:p><w:r><w:t>Rys. 3. Rozmieszczenie transakcji przyjętych do analizy</w:t></w:r></w:p>'
        + '<w:p><w:r><w:t>Opis mapy</w:t></w:r></w:p></w:body>');
      const cfb = window.XLSX.CFB;
      const archive = cfb.utils.cfb_new();
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const png = await new Promise((resolve) => canvas.toBlob(resolve));
      cfb.utils.cfb_add(archive, "word/media/map.png", new Uint8Array(await png.arrayBuffer()));
      cfb.utils.cfb_add(archive, "word/_rels/document.xml.rels", new TextEncoder().encode(
        '<Relationships xmlns="' + packageRel + '"><Relationship Id="rId3" Type="' + rel + '/image" Target="media/map.png"/></Relationships>',
      ));
      const added = appendRcnMapLegend(doc.documentElement, input, cfb, archive, window);
      if (!added) { outcomes.push(false); continue; }
      const legend = doc.documentElement.children[2];
      const swatches = Array.from(legend.children).filter(node => node.textContent === "●")
        .map(node => node.getElementsByTagNameNS(word, "color")[0].getAttributeNS(word, "val"));
      outcomes.push([swatches, legend.textContent.replace(/\\s+/g, " ").trim(),
        doc.getElementsByTagNameNS(word, "keepNext").length,
        appendRcnMapLegend(doc.documentElement, input, cfb, archive, window)]);
    }
    return outcomes;
  })()`), [
    [["2563EB", "06B6D4", "FACC15", "DC2626", "7C3AED"], "Cena transakcyjna za m² [zł] ● 1000 ● 2400 ● 3600 ● 5000 ● Brak stawki", 2, false],
    [["286EBE", "895C7D", "EB4B3C", "465A78"], "Cena transakcyjna za m² [zł] ● 1000 ● 3000 ● 5000 ● Brak stawki", 2, false],
    [["7C3AED"], "Cena transakcyjna za m² [zł] ● 1000 (jedyna stawka na mapie)", 2, false],
    [["7C3AED"], "Cena transakcyjna za m² [zł] ● Brak stawki", 2, false],
    false,
  ]);
  if (baseWord) {
    const base64 = await readFile(baseWord, "base64");
    const outputBase64 = await evaluate(`await (async () => {
      const { prepareRcnWord } = await import("/js/modules/rcn/report-word.js");
      const base = Uint8Array.from(atob(${JSON.stringify(base64)}), char => char.charCodeAt(0));
      const result = await prepareRcnWord(new Blob([base]), ${JSON.stringify(offersFixture)},
        { date_from: '2026-01-05', date_to: '2026-01-18' }, window.XLSX.CFB, window, ${JSON.stringify(mapRecords)});
      const bytes = new Uint8Array(await result.arrayBuffer());
      let binary = "";
      for (let start = 0; start < bytes.length; start += 32768) {
        binary += String.fromCharCode(...bytes.subarray(start, start + 32768));
      }
      return btoa(binary);
    })()`);
    const updated = Buffer.from(outputBase64, "base64");
    checkWordExportParts(cfb.read(Buffer.from(base64, "base64"), { type: "buffer" }),
      cfb.read(updated, { type: "buffer" }), { combined: true });
    const xml = wordPart(cfb.read(updated, { type: "buffer" }), "word/document.xml");
    assert.match(xml, /Rozmieszczenie transakcji przyjętych do analizy[\s\S]*Cena transakcyjna za m² \[zł\][\s\S]*Brak stawki[\s\S]*Analiza cen ofertowych/);
    await writeFile(join(output, "raport_rcn_z_ofertami_kontrola.docx"), updated);
  }
  await evaluate("change(rcn('reportOffersScope'), 'selected'), rcn('reportOffersScope').scrollIntoView({block:'center'})");
  await screenshot("raport-rcn-z-ofertami");
  await page.command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"));
  await evaluate("rcn('includeOffers').scrollIntoView({block:'center'})");
  await screenshot("opcje-raportu-mobile");
  await lookupOffers("mieszkanie");
  await openRcn();
  await evaluate("rcn('includeOffers').click()");
  await check("rcn('reportOffersScope').options[1].textContent.includes('(0)')");
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log("PASS raport RCN z Ofertami. " + output);
} finally {
  await browser?.command("Browser.close", {}, 2000).catch(() => {});
  page?.close();
  browser?.close();
  if (!browser) child.kill();
  server.close();
}
