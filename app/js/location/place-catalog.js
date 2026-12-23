import { normalizeQuery } from "./normalize.js";
import { createStartClient, provinceCodes } from "./start-client.js";

const searchText = (value) => normalizeQuery(value).replaceAll("-", " ");
const collator = new Intl.Collator("pl");

// Słownik SIMC, ten sam co w Start, bez części miejscowości, których portale z ofertami nie rozróżniają.
export function createPlaceCatalog({ signal, client = createStartClient({ signal }) } = {}) {
  const cache = new Map();
  function once(key, load) {
    if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
    return cache.get(key);
  }
  const province = (code) => once(code, async () => {
    const [units, rows] = await Promise.all([once("units", client.units), client.places(code)]);
    const unit = (terc) => units.get(terc)?.name ?? "";
    // Wieś i osada leśna o tej samej nazwie w jednej gminie to dla portali jedno miejsce.
    const main = new Map();
    for (const row of rows) {
      const [simc, name, teryt, type, parent] = row, key = teryt + name;
      if (simc === parent && (!main.has(key) || type === "miasto" || type === "wieś")) main.set(key, row);
    }
    return [...main.values()].map(([simc, name, teryt, type]) => {
      const place = { name, teryt, simc, gmina: unit(teryt), powiat: unit(teryt.slice(0, 4)),
        wojewodztwo: unit(code).toLocaleLowerCase("pl") };
      // Miasto na prawach powiatu przed innymi miastami o tej nazwie.
      return { place, city: type === "miasto" ? (place.powiat === name ? 2 : 1) : 0, key: searchText(name),
        text: " " + searchText([name, place.gmina, place.powiat, place.wojewodztwo].join(" ")) };
    });
  });
  return {
    // Do nazwy można dopisać gminę, powiat lub województwo, np. „nowa wieś ełcki”.
    async search(query) {
      const term = searchText(query);
      if (term.length < 2) return [];
      const words = term.split(" ");
      const rank = ({ key }) => key === term ? 0 : key.startsWith(term) ? 1 : 2;
      return (await Promise.all(provinceCodes.map(province))).flat()
        .filter(({ key, text }) => key.includes(term) || (key.startsWith(words[0]) && words.every((word) => text.includes(" " + word))))
        .sort((a, b) => rank(a) - rank(b) || b.city - a.city
          || collator.compare(a.place.name, b.place.name) || collator.compare(a.place.powiat, b.place.powiat))
        .map(({ place }) => place);
    },
    // Miasto, które jest całą jednostką o tym kodzie, albo null.
    async city(terc) {
      return (await province(terc.slice(0, 2))).find(({ city, place }) => city && place.teryt === terc)?.place ?? null;
    },
  };
}
