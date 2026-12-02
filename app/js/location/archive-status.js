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
  function select(layer, map, year, { retryMissing } = {}) {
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
      let message;
      if (needsZoom) {
        message = "Przybliż mapę, aby zobaczyć archiwalne zdjęcia HD.";
      } else if (failed) {
        message = source + " GUGiK " + (loaded || loading ? "nie wczytało części zdjęć." : "nie zwróciło zdjęć.")
          + (high ? "" : " Archiwum HD jest dostępne od " + ARCHIVE_HD_FIRST_YEAR + " r.");
      } else if (loading) {
        message = "Wczytywanie zdjęć archiwalnych z GUGiK…";
      } else {
        message = source + " GUGiK. Obraz przedstawia stan na wybrany okres. Pokrycie zależy od miejsca i roku.";
      }
      if (status.textContent !== message) status.textContent = message;
    }

    function start() { loading = true; failed = false; loaded = 0; render(); }
    function error() { failed = true; render(); }
    function loadedTile() { loaded += 1; }
    function finish() { loading = false; render(); }
    function progress(event) {
      loaded = event.loaded;
      loading = event.pending > 0;
      failed = event.failed > 0;
      render();
    }
    const events = retryMissing
      ? { archiveprogress: progress }
      : { loading: start, tileerror: error, tileload: loadedTile, load: finish };
    const redraw = retryMissing ?? (() => layer.redraw());
    for (const [name, handler] of Object.entries(events)) layer.on(name, handler);
    map.on("zoomend", render);
    retry.addEventListener("click", redraw);
    render();
    stop = () => {
      for (const [name, handler] of Object.entries(events)) layer.off(name, handler);
      map.off("zoomend", render);
      retry.removeEventListener("click", redraw);
      stop = () => {};
    };
  }
  return { select, cleanup: () => stop() };
}
