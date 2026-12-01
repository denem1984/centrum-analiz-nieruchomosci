import { ARCHIVE_HD_FIRST_YEAR, ARCHIVE_HD_MIN_ZOOM, ARCHIVE_HD_WMS_URL, archiveUrlForYear } from "./map-basemaps.js";

export function mountArchiveStatus(parent, { allowRetry = true, retryLabel = "Wczytaj archiwum ponownie" } = {}) {
  const document = parent.ownerDocument;
  const panel = document.createElement("div");
  panel.hidden = true;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.dataset.archiveStatus = "";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "dashboard-action";
  retry.textContent = retryLabel;
  retry.hidden = true;
  panel.append(status, retry);
  parent.append(panel);

  let stop = () => {};
  function select(layer, map, year) {
    stop();
    panel.hidden = !layer;
    retry.hidden = true;
    if (!layer) return;
    const high = archiveUrlForYear(year) === ARCHIVE_HD_WMS_URL;
    const source = high ? "Archiwum HD" : "Archiwum standardowe";
    let loading = false;
    let failed = false;
    let loaded = 0;

    function render() {
      const needsZoom = high && map.getZoom() < ARCHIVE_HD_MIN_ZOOM - 0.5;
      retry.hidden = !allowRetry || needsZoom || !failed;
      if (needsZoom) {
        status.textContent = "Przybliż mapę, aby zobaczyć archiwalne zdjęcia HD.";
      } else if (failed) {
        status.textContent = source + " GUGiK " + (loaded || loading ? "nie wczytało części zdjęć." : "nie zwróciło zdjęć.")
          + (high ? "" : " Archiwum HD jest dostępne od " + ARCHIVE_HD_FIRST_YEAR + " r.");
      } else if (loading) {
        status.textContent = "Wczytywanie zdjęć archiwalnych z GUGiK…";
      } else {
        status.textContent = source + " GUGiK. Obraz przedstawia stan na wybrany okres. Pokrycie zależy od miejsca i roku.";
      }
    }

    function start() { loading = true; failed = false; loaded = 0; render(); }
    function error() { failed = true; render(); }
    function loadedTile() { loaded += 1; }
    function finish() { loading = false; render(); }
    function redraw() { layer.redraw(); }
    layer.on("loading", start).on("tileerror", error).on("tileload", loadedTile).on("load", finish);
    map.on("zoomend", render);
    retry.addEventListener("click", redraw);
    render();
    stop = () => {
      layer.off("loading", start).off("tileerror", error).off("tileload", loadedTile).off("load", finish);
      map.off("zoomend", render);
      retry.removeEventListener("click", redraw);
      stop = () => {};
    };
  }
  return { select, cleanup: () => stop() };
}
