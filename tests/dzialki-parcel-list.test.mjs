import assert from "node:assert/strict";
import test from "node:test";
import { collectReportParcel } from "../app/js/modules/dzialki/report-data.js";
import { mountParcelPdf } from "../app/js/modules/dzialki/report-ui.js";
import { parseParcelList } from "../app/js/modules/dzialki/parcel-list-import.js";
import { buildEgibGeometryUrl } from "../app/js/modules/dzialki/egib.js";
import { buildDzinfoUrl } from "../app/js/modules/dzialki/planning-services.js";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { smallParcel } from "./helpers/parcel-geometry.mjs";

const first = "998877_2.0001.12/3";
const sheet = "998878_5.0002.AR_2.34/5";
const missing = "998879_5.0003.20";
const offline = "998879_5.0003.21";

test("lista obsługuje podziały wierszy, separatory i arkusz mapy oraz zgłasza powtórzenia i błędne identyfikatory", () => {
  const { valid, invalid, duplicates } = parseParcelList(first + "\r\n" + sheet.toLowerCase() + "; " + sheet + ", " + first + " 12/3 <tekst>");
  assert.deepEqual(valid.map(({ id }) => id), [first, sheet]);
  assert.deepEqual(valid.map(({ districtId, number }) => [districtId, number]),
    [["998877_2.0001", "12/3"], ["998878_5.0002", "AR_2.34/5"]]);
  assert.deepEqual(invalid, ["12/3", "<tekst>"]);
  assert.equal(duplicates, 2);
});

test("hurtowe dodawanie zachowuje wpisy PDF, częściowy wynik i kolejność, z ponowieniem po błędzie", async () => {
  const { document } = createFakeDom();
  let fail = true;
  const exports = [], reads = [], selections = [], progress = [];
  const pdf = mountParcelPdf(document.body, {
    getMapNode: () => null,
    async readParcel({ id, selection }) {
      id ??= selection.parcel.id;
      reads.push(id);
      return { id, fields: [["Numer", id]] };
    },
    async download(parcels) { exports.push(parcels.map(parcel => parcel.id)); },
  });
  const clear = document.getElementById("dzialki-pdf-clear");
  try {
    await pdf.addParcel({ id: first });
    const abort = new AbortController();
    const options = {
      signal: abort.signal,
      async resolve({ id }) {
        if (id === missing) return null;
        if (id === offline && fail) throw new Error("test 503");
        return { parcel: { id }, geometry: smallParcel };
      },
      select(selection) { selections.push(selection.parcel.id); return true; },
      onProgress(done) { progress.push(done); },
    };
    const entries = parseParcelList([first, sheet, missing, offline].join("\n")).valid;
    const run = pdf.addParcelList(entries, options);
    assert.equal(document.getElementById("dzialki-pdf-save").disabled, true);
    assert.equal(await pdf.addParcelList(entries, options), undefined, "blokada drugiej równoczesnej operacji");
    assert.deepEqual((await run).map(({ state }) => state), ["existing", "added", "missing", "error"]);
    assert.deepEqual(reads, [first, sheet]);
    assert.deepEqual(progress, [0, 3, 4]);
    fail = false;
    assert.deepEqual(await pdf.addParcelList(entries.slice(-1), options), [{ id: offline, state: "added" }]);
    document.getElementById("dzialki-pdf-save").click();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(exports, [[first, sheet, offline]]);
    assert.deepEqual(selections, [first, sheet, offline]);

    const before = selections.length;
    const pending = pdf.addParcelList(entries, options);
    abort.abort();
    assert.equal(await pending, undefined);
    assert.equal(selections.length, before, "anulowana porcja nie modyfikuje wyboru");
  } finally {
    clear.click();
    pdf.cleanup();
  }
});

test("PDF obsługuje pełny identyfikator z arkuszem i nie pobiera ponownie zapisanej geometrii", async () => {
  const calls = [];
  const parcel = await collectReportParcel({
    selection: { parcel: { id: sheet, number: "AR_2.34/5" }, geometry: smallParcel, countyName: "Testowy", communeName: "Testowa", region: { name: "Testowy" } },
    async fetchImpl(url) {
      calls.push(url);
      const path = new URL(url).pathname;
      return path === "/" ? new Response("", { status: 503 }) : Response.json({});
    },
  });
  assert.equal(parcel.id, sheet);
  assert.equal(Object.fromEntries(parcel.fields)["Numer działki"], "AR_2.34/5");
  assert.equal(calls.filter(url => new URL(url).hostname === "uldk.gugik.gov.pl").length, 1);
  assert.ok(calls.includes(buildEgibGeometryUrl(sheet)));
  assert.ok(calls.includes(buildDzinfoUrl(sheet)));
  assert.equal(buildEgibGeometryUrl(sheet),
    "https://uldk.gugik.gov.pl/?request=GetParcelById&id=998878_5.0002.AR_2.34%2F5&result=id%2Cgeom_wkt&srid=2180");
});

test("ponowne dodanie działki uzupełnia braki, ale nie zastępuje dobrych danych i nie rusza reszty raportu", async () => {
  const { document } = createFakeDom();
  const reads = [], exports = [];
  let version = 0, gaps = ["pog"];
  const pdf = mountParcelPdf(document.body, {
    getMapNode: () => null,
    async readParcel({ id, selection }) {
      id ??= selection.parcel.id;
      reads.push(id);
      return { id, notices: [], missing: gaps, fields: [["Odczyt", ++version]] };
    },
    async download(parcels) { exports.push(parcels.map(parcel => [parcel.id, parcel.fields[0][1]])); },
  });
  const saved = async () => {
    document.getElementById("dzialki-pdf-save").click();
    await new Promise(resolve => setImmediate(resolve));
    return exports.at(-1);
  };
  const options = { signal: new AbortController().signal, resolve: async ({ id }) => ({ parcel: { id }, geometry: smallParcel }), select: () => true, onProgress() {} };
  try {
    await pdf.addParcel({ id: first });
    gaps = [];
    await pdf.addParcel({ id: sheet });
    assert.deepEqual((await pdf.addParcelList(parseParcelList(first + " " + sheet).valid, options)).map(item => item.state), ["existing", "existing"]);
    assert.deepEqual(reads, [first, sheet, first], "z listy odczytywana jest tylko działka z brakami");
    assert.deepEqual(await saved(), [[first, 3], [sheet, 2]]);
    gaps = ["mpzp"];
    const outcome = await pdf.addParcel({ id: first });
    assert.equal(outcome.state, "warning");
    assert.match(outcome.message, /zostały poprzednie dane/);
    assert.deepEqual(await saved(), [[first, 3], [sheet, 2]]);
  } finally {
    document.getElementById("dzialki-pdf-clear").click();
    pdf.cleanup();
  }
});
