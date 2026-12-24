import test from "node:test";
import assert from "node:assert/strict";
import { createFakeDom } from "./helpers/fake-dom.mjs";
import { offersModule } from "../app/js/modules/oferty/index.js";
import { combinedReport } from "../app/js/location/combined-report.js";

function mountOffers(context, values = {}) {
  const { document } = createFakeDom();
  const createElement = document.createElement;
  const fields = { location: "Olsztyn", propertyType: "dom", radius: "5", mode: "percent", area: "120", tolerance: "10", ...values };
  document.createElement = (tag) => {
    const element = createElement(tag);
    element.classList = { toggle() {} };
    if (tag === "section") {
      Object.defineProperty(element, "innerHTML", {
        set(template) {
          for (const match of template.matchAll(/<([a-z]+)[^<>]*\bdata-part="([A-Za-z]+)"/g)) {
            const [, kind, name] = match;
            const child = document.createElement(kind === "section" ? "div" : kind);
            child.dataset.part = name;
            child.value = fields[name] ?? "";
            element.append(child);
          }
        },
      });
    }
    return element;
  };
  const view = document.getElementById("module-view");
  const stop = offersModule.mount(view, context);
  return { view, stop, part: (name) => view.querySelector(`[data-part="${name}"]`) };
}

test("Oferty montują formularz i wyniki w powłoce z atrapą DOM", async () => {
  const { view, stop, part } = mountOffers({ ofertyDemo: true });
  try {
    assert.ok(view.querySelector("[data-oferty]"));
    part("form").dispatch("submit");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(part("results").hidden, false);
    assert.equal(part("offers").children.length, 5);
    assert.equal(part("sources").children.length, 4);
    assert.match(part("sourceWarning").textContent, /Adresowo/);
    assert.equal(part("countWarning").hidden, true);
    assert.deepEqual(["filtered", "duplicates", "accepted"].map((id) => part(id).textContent), ["8", "3", "5"]);
    assert.match(part("sources").children[1].children[1].textContent, /Duplikaty 3 · Przyjęte 1/);
    assert.equal(part("export").disabled, true);

    part("selectAll").dispatch("click");
    assert.equal(part("selected").children.length, 5);
    assert.equal(part("export").disabled, false);
    assert.equal(part("selectAll").textContent, "Odznacz wszystkie");
    part("selectAll").dispatch("click");
    assert.equal(part("selected").children.length, 0);
    assert.equal(part("selectAll").textContent, "Zaznacz wszystkie");
  } finally {
    stop();
  }
});

test("zmiana rodzaju nieruchomości wyłącza domyślny filtr, a ręczny zostawia", () => {
  const { stop, part } = mountOffers({ ofertyDemo: true }, { propertyType: "mieszkanie" });
  const pick = (type) => { part("propertyType").value = type; part("propertyType").dispatch("change"); };
  pick("działka");
  assert.deepEqual([part("mode").value, part("percentFields").hidden], ["none", true]);
  pick("mieszkanie");
  assert.deepEqual([part("mode").value, part("percentFields").hidden], ["percent", false]);
  part("area").dispatch("input");
  pick("dom");
  assert.equal(part("mode").value, "percent");
  stop();
});

async function until(condition) {
  for (let index = 0; index < 200 && !condition(); index += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(condition());
}

test("miejscowość spoza Startu pochodzi z listy Centrum, a usługa dostaje jej kody", async () => {
  const realFetch = globalThis.fetch, asked = [];
  const units = [["28", "PRZYKŁADOWE", "województwo"], ["2801", "alfowy", "powiat"],
    ["2801011", "Testowo", "gmina miejska"], ["2801022", "Beta", "gmina wiejska"]];
  const places = [["9999901", "Testowo", "2801011", "miasto", "9999901"], ["9999902", "Testowo", "2801022", "wieś", "9999902"],
    ["9999903", "Łaka", "2801022", "wieś", "9999903"], ["9999904", "Łąka", "2801022", "wieś", "9999904"]];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    const name = url.pathname.split("/").at(-1);
    if (name === "units.json") return Response.json(units);
    if (name.startsWith("places-")) return Response.json(name === "places-28.json" ? places : []);
    asked.push(url);
    const locality = url.searchParams.get("location");
    return Response.json({ location: locality, sources: [{ portal: "Morizon", fetched: true, httpStatus: 200, filtered: 1 }],
      offers: [{ source: "Morizon", locality, price: 500000, area: 50, priceM2: 10000, url: "https://www.morizon.pl/oferta/test-1" }] });
  };
  try {
    const typed = mountOffers({ sharedSearch: true, location: null }, { location: "testowo" });
    assert.equal(Boolean(typed.part("submit").disabled), false);
    typed.part("form").dispatch("submit");
    await until(() => /Kilka miejscowości/.test(typed.part("status").textContent));
    assert.deepEqual(typed.part("suggestions").children.map((item) => item.textContent),
      ["Testowo · gm. Testowo · pow. alfowy · przykładowe", "Testowo · gm. Beta · pow. alfowy · przykładowe"]);
    assert.equal(asked.length, 0);
    typed.part("suggestions").children[1].dispatch("click");
    typed.part("form").dispatch("submit");
    await until(() => asked.length === 1);
    assert.deepEqual(["location", "teryt", "simc", "powiat", "gmina"].map((name) => asked[0].searchParams.get(name)),
      ["Testowo", "2801022", "9999902", "alfowy", "Beta"]);
    await until(() => /Znaleziono/.test(typed.part("status").textContent));
    typed.part("location").value = "Łąka";
    typed.part("location").dispatch("input");
    typed.part("form").dispatch("submit");
    await until(() => asked.length === 2);
    assert.equal(asked[1].searchParams.get("simc"), "9999904");
    typed.stop();

    const location = { version: "2", source: "start", kind: "gmina", match: "exact", voivodeship: { code: "28", name: "przykładowe" },
      powiat: { code: "2801", name: "alfowy" }, gmina: { terc7: "2801011", name: "Testowo", kind: 1 } };
    combinedReport.useLocation(location);
    const section = () => combinedReport.read(location).sections.find(({ id }) => id === "oferty");
    const city = mountOffers({ sharedSearch: true, location }, { location: "", radius: "0" });
    const pick = () => {
      const target = city.part("offers").querySelector("[data-offer]");
      target.checked = true;
      city.part("offers").dispatch("change", { target });
    };
    await until(() => city.part("location").value === "Testowo");
    city.part("form").dispatch("submit");
    await until(() => city.part("offers").children.length === 1);
    assert.equal(section(), undefined);
    pick();
    assert.match(section().facts[0][1], /^Testowo · dom/);

    // Inna miejscowość niż miasto ze Startu nie trafia do raportu i usuwa z niego poprzednie oferty.
    city.part("location").value = "Łąka";
    city.part("location").dispatch("input");
    city.part("form").dispatch("submit");
    await until(() => /Łąka/.test(city.part("query").textContent));
    pick();
    assert.equal(section(), undefined);
    city.stop();
  } finally {
    globalThis.fetch = realFetch;
  }
});
