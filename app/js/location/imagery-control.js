import { createImageryClient, describeImagery, newestImagery, PHOTO_BASES } from "./imagery.js";

export function mountImageryInfo(container, client = createImageryClient()) {
  const document = container.ownerDocument;
  const panel = document.createElement("div");
  panel.className = "imagery-info";
  panel.hidden = true;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Porównaj daty zdjęć w środku mapy";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const list = document.createElement("ul");
  list.hidden = true;
  const source = document.createElement("a");
  source.textContent = "Otwórz skorowidz GUGiK dla tego punktu";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  source.hidden = true;
  panel.append(button, status, list, source);
  container.append(panel);

  let map;
  let layer;
  let request;

  function reset() {
    request?.abort();
    request = null;
    list.replaceChildren();
    list.hidden = true;
    source.hidden = true;
    const closeEnough = map && map.getZoom() >= 12;
    button.disabled = !closeEnough;
    status.textContent = closeEnough ? "Metadane dotyczą punktu w środku widoku." : "Przybliż mapę do poziomu miasta, aby odczytać metadane.";
  }

  button.addEventListener("click", async () => {
    if (!map || request || !Object.hasOwn(PHOTO_BASES, layer) || map.getZoom() < 12) return;
    const center = map.getCenter().wrap?.() ?? map.getCenter();
    const job = new AbortController();
    request = job;
    button.disabled = true;
    list.hidden = true;
    status.textContent = "Sprawdzanie metadanych GUGiK i Esri…";
    const [gugik, esri] = await Promise.allSettled([
      client.gugik(center, job.signal), client.esri(center, map.getZoom(), job.signal),
    ]);
    if (job !== request || job.signal.aborted) return;
    request = null;
    button.disabled = false;
    const rows = [
      { name: "Skorowidz GUGiK HD (do 10 cm)", info: gugik.value?.high, query: gugik },
      { name: "Skorowidz GUGiK standard (powyżej 10 cm)", info: gugik.value?.current, query: gugik },
      { name: "Esri w tej skali", info: esri.value, query: esri },
    ];
    list.replaceChildren(...rows.map((item) => {
      const row = document.createElement("li");
      row.textContent = item.name + " · " + (item.query.status === "rejected" || item.query.value?.unavailable
        ? "usługa metadanych niedostępna" : describeImagery(item.info));
      return row;
    }));
    list.hidden = false;
    if (gugik.value?.sourceUrl) {
      source.href = gugik.value.sourceUrl;
      source.hidden = false;
    }
    const newest = newestImagery(rows);
    status.textContent = newest ? "Najnowsza znaleziona data · " + newest.name + "."
      : "Brak potwierdzonej daty zdjęcia dla tego punktu.";
    if (gugik.value?.high || gugik.value?.current) {
      const note = document.createElement("li");
      note.className = "imagery-note";
      note.textContent = "GUGiK podaje datę arkusza ze skorowidza. Mozaika może obejmować zdjęcia z różnych okresów.";
      list.append(note);
    }
  });

  return {
    attach(currentMap) {
      map = currentMap;
      map.on("movestart", reset);
      map.on("moveend", reset);
      reset();
    },
    select(id) {
      layer = id;
      panel.hidden = !Object.hasOwn(PHOTO_BASES, id);
      reset();
    },
    cleanup() {
      request?.abort();
      request = null;
      map?.off("movestart", reset);
      map?.off("moveend", reset);
      map = null;
    },
  };
}
