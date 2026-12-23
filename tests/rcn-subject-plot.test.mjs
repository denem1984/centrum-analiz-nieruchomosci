import test from "node:test";
import assert from "node:assert/strict";
import { plotSize } from "../app/js/modules/rcn/plot-size.js";
import { subjectPlot, subjectPlotText } from "../app/js/modules/rcn/subject-plot.js";

const plain = text => text.replaceAll("\u00a0", " ");
const ID = "990101_1.0001.12/3";
const ring = [[19, 52], [19.0007, 52], [19.0007, 52.0002], [19, 52.0002], [19, 52]];
const answer = id => "0\n" + id + "|9901011|12/3|a|b|Obręb|SRID=4326;POLYGON((" + ring.map(point => point.join(" ")).join(",") + "))";

test("działka ze Startu ma wymiary liczone tak samo jak transakcja", async () => {
  const urls = [];
  const row = await subjectPlot(ID, { fetchImpl: async url => { urls.push(new URL(url)); return new Response(answer(ID)); } });
  assert.equal(urls.length, 1);
  assert.equal(urls[0].searchParams.get("id"), ID);
  assert.deepEqual(row.plot, plotSize({ parcel_count: 1, geometry: { type: "Polygon", coordinates: [ring] } }));
  assert.equal(plain(row.plot.text), "22 × 48 m");
  assert.equal(plain(subjectPlotText(row)), "Analizowana działka: 22 × 48 m");
  assert.equal(plain(subjectPlotText({ ...row, plan_zone: "SJ;SO" })), "Analizowana działka: 22 × 48 m · strefa: zabudowa jednorodzinna (SJ), otwarta (SO)");
});

test("bez pewnego obrysu działki nie ma opisu, a błąd usługi pozwala ponowić", async () => {
  assert.equal(await subjectPlot(ID, { fetchImpl: async () => new Response(answer("990101_1.0001.12/4")) }), null);
  assert.equal(await subjectPlot(undefined), null);
  assert.equal(subjectPlotText(undefined), "");
  await assert.rejects(subjectPlot(ID, { fetchImpl: async () => new Response("", { status: 503 }) }));
});
