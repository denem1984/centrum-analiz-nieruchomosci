import test from "node:test";
import assert from "node:assert/strict";
import { communesAt, registeredMapUrl, municipalUrl, municipalPlans, nationalPointPlans } from "../app/js/modules/dzialki/mpzp-municipal.js";
import { loadMpzp, buildPlanningGetMapUrl } from "../app/js/modules/dzialki/planning-services.js";

test("rysunek na granicy uwzględnia wszystkie gminy z przecinającej kafel geometrii PRG", async () => {
  const box = { xmin: 1, ymin: 2, xmax: 3, ymax: 4 };
  const ids = await communesAt(box, 3857, async address => {
    const url = new URL(address);
    assert.deepEqual(JSON.parse(url.searchParams.get("geometry")), { ...box, spatialReference: {wkid:3857} });
    return { features: ["9988771","9988762","9988771"].map(teryt => ({ attributes:{teryt} })) };
  });
  assert.deepEqual(ids, ["998877","998876"]);
  assert.equal(registeredMapUrl({endpoint: municipalUrl(ids[1]), layers:["str","pow"], crs:"EPSG:3857"},buildPlanningGetMapUrl("mpzp",[1,2,3,4]),[1,2,3,4]),
    "https://vmpzp.igeomap.pl/cgi-bin/plany/998876?service=WMS&request=GetMap&layers=str%2Cpow&styles=&format=image%2Fpng&transparent=true&version=1.1.1&width=1024&height=1024&srs=EPSG%3A3857&bbox=1%2C2%2C3%2C4");
});
test("gminny odczyt zachowuje wiele aktów, datę i odsyłacz do uchwały", () => {
  const act = '<b>tytul</b>: Plan A &amp; B<br/><b>data</b>: 2020-01-02<br/><b>dokumentUchwalajacy</b>: <a href="https://example.org/a?x=1&amp;y=2">Uchwała</a><br/>';
  const list = municipalPlans(act + "<hr/>" + act.replace("Plan A","Plan C"));
  assert.deepEqual(list.map(p=>p.tytul), ["Plan A & B","Plan C & B"]);
  assert.equal(list[0].links[0].href,"https://example.org/a?x=1&y=2");
  assert.equal(list[0].data,"2020-01-02");
  assert.throws(()=>municipalPlans("<ServiceExceptionReport/>"));
});
test("krajowy GetFeatureInfo zachowuje symbol punktu i usuwa powtórzenie z kolejnego zakresu skali", () => {
  const table = "<table><tr><th>Nazwa MPZP</th><th>Oznaczenie</th><th>opis_oznac</th></tr><tr><td>Plan A</td><td>2U</td><td>Usługi</td></tr></table>";
  const plans = nationalPointPlans(table+table);
  assert.equal(plans.length,1);
  assert.equal(plans[0].zone,"2U – Usługi");
  assert.deepEqual(nationalPointPlans("m. X: brak wyniku dla wskazanego obszaru"),[]);
  assert.throws(()=>nationalPointPlans("<html>Błąd usługi</html>"));
});
test("awaria backendu i brak ID działki nadal pozwalają odczytać gminny akt przez PRG", async () => {
  const result = await loadMpzp({lat:53,lng:17},null,{backendAvailable:false,fetchImpl:async address=>{
    const url = new URL(address);
    if(url.pathname.endsWith("/0/query"))return Response.json({features:[{attributes:{teryt:"9988772"}}]});
    if(url.hostname==="rejestr-urbanistyczny.gov.pl")return Response.json({type:"FeatureCollection",features:[]});
    if(url.hostname==="vmpzp.igeomap.pl"){
      assert.equal(url.pathname,"/cgi-bin/plany/998877");
      return new Response("<b>tytul</b>: Plan B<br/>");
    }
    assert.ok(url.pathname.includes("KrajowaIntegracjaMiejscowych"));
    return new Response("brak wyniku dla wskazanego obszaru");
  }});
  assert.equal(result.plans[0].tytul,"Plan B");
  assert.equal(result.incomplete,true);
});

test("odczyt INSPIRE przypisuje strefy do odpowiadających im aktów", () => {
  const rows = (headers, cells) => "<table><tr>" + headers.map(s=>"<th>"+s+"</th>").join("") +
    "</tr><tr>" + cells.map(s=>"<td>"+s+"</td>").join("") + "</tr></table>";
  const zone = rows(["Numerplanu","Numeruchwały","Identyfikatorterenu","Symbolterenu"],["8","X/8","3U","usługi"]);
  const act = n => rows(["Numerplanu","Numeruchwały","Nazwaplanu"],[n,"X/"+n,"Plan "+n]);
  const result = nationalPointPlans(zone + act("7") + act("8"));
  assert.deepEqual(result.map(p=>[p.tytul,p.zone]),[["Plan 7",""],["Plan 8","3U – usługi"]]);
});
