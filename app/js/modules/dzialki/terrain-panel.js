import { getDzialkiState, updateDzialkiState } from "./state.js";
import { loadPlanningProjection } from "./planning-projection.js";
import { fetchTerrainHeights, profileSamples, SLOPE_CLASSES, SLOPE_LABEL } from "./terrain-data.js";
import { terrainSlope } from "./terrain-slope.js";
import { showTerrainProfile } from "./terrain-profile-chart.js";

export function mountTerrainPanel(container, { startDrawing, clearDrawing }) {
  const document = container.ownerDocument;
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const toggle = node("input");
  toggle.type = "checkbox";
  toggle.id = "dzialki-slope";
  toggle.checked = getDzialkiState().terrainSlope;
  const label = node("label", "", "dzialki-radio-row");
  label.append(toggle, node("span", "Pokaż nachylenie terenu"));
  const legend = node("ul", "", "dzialki-slope-legend");
  legend.setAttribute("aria-label", SLOPE_LABEL);
  for (const { rgb, label } of SLOPE_CLASSES) {
    const row = node("li"), swatch = node("span");
    swatch.style.backgroundColor = "rgb(" + rgb.join(",") + ")";
    row.append(swatch, node("span", label));
    legend.append(row);
  }
  const slopeStatus = node("p", "", "dzialki-help");
  slopeStatus.setAttribute("role", "status");
  slopeStatus.dataset.reportLayer = SLOPE_LABEL;
  const slopeInfo = node("div", "", "dzialki-slope-info");
  const retrySlope = node("button", "Ponów pobieranie mapy", "dashboard-action dzialki-slope-retry");
  retrySlope.type = "button";
  slopeInfo.append(legend, node("p", "10% oznacza 1 m różnicy wysokości na 10 m w poziomie.", "dzialki-help"), slopeStatus, retrySlope);
  slopeInfo.append(node("p", "Rozdzielczość zależy od odstępu siatki i danych NMT. Drobne zmiany terenu mogą być niewidoczne.", "dzialki-help"));
  slopeInfo.hidden = !toggle.checked;
  const title = node("h4", "Profil terenu");
  const buttons = node("div", "", "dzialki-measure-buttons");
  const draw = node("button", "Rysuj linię", "dashboard-action");
  draw.type = "button";
  draw.id = "dzialki-draw-profile";
  draw.disabled = toggle.disabled = true;
  const clear = node("button", "Usuń linię", "dashboard-action");
  clear.type = "button";
  clear.hidden = true;
  buttons.append(draw, clear);
  const profileStatus = node("p", "", "dzialki-help dzialki-profile-status");
  profileStatus.setAttribute("role", "status");
  const graph = node("div", "", "dzialki-profile-result");
  const retry = node("button", "Ponów pobieranie profilu", "dashboard-action dzialki-profile-retry");
  retry.type = "button";
  retry.hidden = true;
  container.append(label, slopeInfo, title, buttons, profileStatus, graph, retry);

  let map, L, slope, request, marker, lastVertices;
  function removeProfile() {
    request?.abort();
    request = null;
    if (marker) map.removeLayer(marker);
    marker = null;
    lastVertices = null;
    graph.replaceChildren();
    profileStatus.textContent = "";
    clear.hidden = retry.hidden = true;
  }
  function inspect(point) {
    if (marker) marker.setLatLng(point);
    else marker = L.circleMarker(point, { pane: "dzialkiMeasurePane", radius: 6, color: "#fff",
      weight: 2, fillColor: "#e11d48", fillOpacity: 1, interactive: false, className: "dzialki-profile-marker" }).addTo(map);
  }
  async function loadProfile(vertices) {
    removeProfile();
    lastVertices = vertices;
    clear.hidden = false;
    const controller = new AbortController();
    request = controller;
    const { signal } = controller;
    try {
      const points = profileSamples(vertices);
      profileStatus.textContent = "Pobieranie wysokości wzdłuż linii…";
      const project = await loadPlanningProjection(document, document.defaultView);
      signal.throwIfAborted();
      const heights = await fetchTerrainHeights(points.map(p => project([p.lng, p.lat])), { signal });
      signal.throwIfAborted();
      if (heights.filter(Number.isFinite).length < 2) throw new Error("GUGiK nie zwrócił wystarczających danych dla tej linii.");
      showTerrainProfile(graph, points.map((point, index) => ({ ...point, height: heights[index] })), inspect);
      profileStatus.textContent = heights.some(height => height === null) ? "Luki na wykresie oznaczają brak danych." : "";
    } catch (error) {
      if (signal.aborted) return;
      profileStatus.textContent = error.name === "TimeoutError" ? "Upłynął czas pobierania wysokości."
        : error instanceof Error ? error.message : "Nie udało się pobrać profilu.";
      retry.hidden = false;
    }
  }
  draw.addEventListener("click", () => {
    startDrawing();
    clear.hidden = false;
    profileStatus.textContent = "Kliknij kolejne punkty na mapie. Zakończ podwójnym kliknięciem lub przyciskiem pod mapą.";
  });
  clear.addEventListener("click", clearDrawing);
  retry.addEventListener("click", () => { if (lastVertices) void loadProfile(lastVertices); });
  toggle.addEventListener("change", () => {
    updateDzialkiState({ terrainSlope: toggle.checked });
    slopeInfo.hidden = !toggle.checked;
    slope?.select(toggle.checked);
  });
  retrySlope.addEventListener("click", () => slope?.retry());
  return {
    attach(nextMap, leaflet) {
      map = nextMap;
      L = leaflet;
      slope = terrainSlope(map, L, document, slopeStatus);
      draw.disabled = toggle.disabled = false;
      slope.select(toggle.checked);
    },
    loadProfile,
    removeProfile,
    cleanup() { removeProfile(); slope?.cleanup(); },
  };
}
