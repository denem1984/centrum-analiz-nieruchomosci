import { registeredMapUrl } from "./mpzp-municipal.js";
import { buildPlanningGetMapUrl, MPZP_WMS } from "./planning-services.js";

const WIDTH = 620, HEIGHT = 420;
const MERCATOR_RADIUS = 6378137;
const POINTS_PER_DEGREE = Math.PI / 180;
// Skala 1 pokazuje działkę z najbliższym otoczeniem. Dalsze pozwalają znaleźć oznaczenie leżące poza nim.
const SCALES = [0.25, 0.5, 1, 2, 4];
const START = 2;
// Usługa krajowa zwraca pusty obraz przy mniejszej dokładności (metry na piksel) i przy obrazie szerszym niż około 1240 pikseli.
const MAX_RESOLUTION = 1.1, MAX_ENLARGEMENT = 2;
// Rysunek dużej działki powstaje z 4 albo 9 obrazów usługi krajowej. Usługi gmin mają limity, więc dostają zawsze jedno zapytanie.
const MAX_GRID = 3, MAX_WIDTH = 2480, PARALLEL = 4;
// Przeglądarka utrzymuje sześć połączeń z serwerem. Więcej zapytań z góry blokowałoby odczyt planu i mapę.
const EARLY = 2;
const LOADING = "Wczytywanie rysunku…", UNAVAILABLE = "Rysunek jest teraz niedostępny.";
const SVG_NS = "http://www.w3.org/2000/svg";

// Bez warstw z samymi granicami planów i gmin, które nie są rysunkiem. Oznaczenia terenów są w warstwach wektorowych.
export const NATIONAL = { endpoint: MPZP_WMS, layers: ["raster", "wektor-str", "wektor-lzb", "wektor-pow", "wektor-lin", "wektor-pkt"], crs: "EPSG:3857" };
// Skany i warstwy wektorowe pytane osobno przychodzą szybciej niż razem. Skan leży na wierzchu, tak jak w obrazie wspólnym.
export const NATIONAL_PARTS = [NATIONAL.layers.slice(1), NATIONAL.layers.slice(0, 1)];

export function mpzpDrawing(geometry, source = NATIONAL, scale = 1) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.coordinates;
  if (!polygons?.length || !["Polygon", "MultiPolygon"].includes(geometry.type)) return null;
  const rings = polygons.flat();
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  const projected = source.crs === "EPSG:3857";
  const coordinates = [];
  for (const ring of rings) {
    const positions = [];
    for (const [lon, lat] of ring) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) >= 85 || Math.abs(lon) > 180) return null;
      const x = projected ? MERCATOR_RADIUS * lon * POINTS_PER_DEGREE : lon;
      const y = projected ? MERCATOR_RADIUS * Math.asinh(Math.tan(lat * POINTS_PER_DEGREE)) : lat;
      positions.push([x, y]);
      west = Math.min(west, x); east = Math.max(east, x);
      south = Math.min(south, y); north = Math.max(north, y);
    }
    if (positions.length < 4) return null;
    coordinates.push(positions);
  }
  if (!coordinates.length) return null;
  const centerX = (west + east) / 2, centerY = (south + north) / 2;
  const latitude = projected ? Math.atan(Math.sinh(centerY / MERCATOR_RADIUS)) : centerY * POINTS_PER_DEGREE;
  const latitudeScale = Math.cos(latitude);
  const xScale = projected ? 1 : latitudeScale;
  const minimum = projected ? 60 / latitudeScale : 60 / (MERCATOR_RADIUS * POINTS_PER_DEGREE);
  const metres = projected ? 1 : MERCATOR_RADIUS * POINTS_PER_DEGREE / latitudeScale;
  const parcelY = Math.max(north - south, (east - west) * xScale * HEIGHT / WIDTH);
  let halfY = scale * Math.max(minimum, parcelY * 0.85);
  // Duża działka ma węższy margines, żeby wystarczyło mniej obrazów.
  if (scale >= 1 && halfY * 2 / HEIGHT * metres / MAX_ENLARGEMENT > MAX_RESOLUTION) halfY = scale * Math.max(minimum, parcelY * 0.55);
  const halfX = halfY * WIDTH / HEIGHT / xScale;
  const box = [centerX - halfX, centerY - halfY, centerX + halfX, centerY + halfY];
  const layers = source.layers.includes("app.RysunkiAktuPlanowania.MPZP") ? ["app.RysunkiAktuPlanowania.MPZP"] : source.layers;
  const resolution = halfY * 2 / HEIGHT * metres;
  // Plik z rysunkiem jest dokładniejszy niż obrazy z usług, więc wycinek też może być.
  const enlargement = source.planFile ? MAX_ENLARGEMENT : Math.min(MAX_ENLARGEMENT, Math.max(1, Math.ceil(resolution / MAX_RESOLUTION)));
  const needed = Math.max(1, Math.ceil(resolution / enlargement / (source.maxResolution ?? MAX_RESOLUTION)));
  const grid = source.endpoint === MPZP_WMS || source.ownDrawing ? Math.min(MAX_GRID, needed) : 1;
  const tileWidth = WIDTH * enlargement, tileHeight = HEIGHT * enlargement;
  const width = Math.min(Math.max(MAX_WIDTH, tileWidth), tileWidth * grid), height = width * HEIGHT / WIDTH;
  const edge = (cell, size) => Math.round(cell * size / grid);
  const tiles = [];
  // Składana duża działka ma już kilka zapytań, więc nie jest dzielona dodatkowo.
  let parts = null;
  for (let row = 0; row < grid; row += 1) for (let column = 0; column < grid; column += 1) {
    const part = grid === 1 ? box : [box[0] + halfX * 2 * column / grid, box[3] - halfY * 2 * (row + 1) / grid, box[0] + halfX * 2 * (column + 1) / grid, box[3] - halfY * 2 * row / grid];
    const [x, y] = [edge(column, width), edge(row, height)];
    const tile = names => ({ url: registeredMapUrl({ ...source, layers: names }, buildPlanningGetMapUrl("mpzp", part, tileWidth, tileHeight), part),
      x, y, width: edge(column + 1, width) - x, height: edge(row + 1, height) - y, ...(source === NATIONAL && grid > 1 && { repeat: true }) });
    tiles.push(tile(layers));
    if (source === NATIONAL && grid === 1) parts = NATIONAL_PARTS.map(tile);
  }
  const outline = coordinates.map(ring => ring.map(([x, y], i) => (i ? "L" : "M")
    + ((x - box[0]) / (halfX * 2) * WIDTH).toFixed(2) + " "
    + ((box[3] - y) / (halfY * 2) * HEIGHT).toFixed(2)).join(" ") + " Z").join(" ");
  const frame = [(west - box[0]) / (halfX * 2) * width, (box[3] - north) / (halfY * 2) * height, (east - west) / (halfX * 2) * width, (north - south) / (halfY * 2) * height];
  return { url: tiles[0].url, box, tiles, parts, tileWidth, tileHeight, outline, width, height, frame, visible: needed <= MAX_GRID };
}

// Rysunek liczy się w granicach działki, bo sam plan sąsiedniego terenu niczego o niej nie mówi.
export function drawnInFrame(pixels, width, height, frame) {
  const [left, top] = [Math.max(0, Math.floor(frame[0])), Math.max(0, Math.floor(frame[1]))];
  const right = Math.min(width, Math.ceil(frame[0] + frame[2])), bottom = Math.min(height, Math.ceil(frame[1] + frame[3]));
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
    const pixel = pixels[y * width + x];
    if (pixel >>> 24 && pixel !== 0xffffffff) return true;
  }
  return false;
}

function isBlank(pixels, width, tile) {
  for (let y = tile.y; y < tile.y + tile.height; y += 1) for (let x = tile.x; x < tile.x + tile.width; x += 1) if (pixels[y * width + x]) return false;
  return true;
}

// Szare pole z podpisem, żeby brakująca część nie wyglądała na teren bez planu.
function markMissing(ctx, { x, y, width, height }) {
  ctx.fillStyle = "#d1d5db";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#374151";
  ctx.font = Math.round(width / 22) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Usługa nie wydała tej części rysunku", x + width / 2, y + height / 2, width * 0.9);
}

// Usługa krajowa potrafi stale odrzucać pojedynczy obraz, dlatego pozostałe części są pokazywane bez niego.
// „kept” przechowuje pobrane części, więc ponowna próba pyta tylko o brakujące.
export async function readDrawing(document, { tiles, tileWidth, tileHeight, width, height, frame, outline }, fetchImpl, signal, kept) {
  const missing = tiles.filter(({ url }) => !kept.has(url));
  for (let i = 0; i < missing.length; i += PARALLEL) await Promise.all(missing.slice(i, i + PARALLEL).map(async ({ url }) => {
    try {
      const response = await fetchImpl(url, { method: "GET", signal });
      if (response.ok) kept.set(url, await response.blob());
    } catch { signal.throwIfAborted(); }
  }));
  const absent = tiles.filter(({ url }) => !kept.has(url));
  if (absent.length === tiles.length) throw new Error("Błąd usługi rysunku.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const draw = async (tile, blob) => {
    const bitmap = await createImageBitmap(blob);
    try {
      signal.throwIfAborted();
      if (bitmap.width !== tileWidth || bitmap.height !== tileHeight) throw new Error("Nieprawidłowy rozmiar rysunku.");
      ctx.drawImage(bitmap, tile.x, tile.y, tile.width, tile.height);
    } finally { bitmap.close(); }
  };
  for (const tile of tiles) {
    if (absent.includes(tile)) continue;
    const blob = kept.get(tile.url);
    // Uszkodzony obraz nie może zostać na ponowną próbę.
    kept.delete(tile.url);
    await draw(tile, blob);
  }
  const readPixels = () => new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
  let pixels = readPixels();
  // Usługa krajowa czasem oddaje pusty obraz tam, gdzie chwilę później rysuje plan. Pusta część obok narysowanych jest pytana jeszcze raz.
  const blank = pixels.some(pixel => pixel) ? tiles.filter(tile => tile.repeat && !absent.includes(tile) && isBlank(pixels, width, tile)) : [];
  for (let i = 0; i < blank.length; i += PARALLEL) await Promise.all(blank.slice(i, i + PARALLEL).map(async tile => {
    try {
      const response = await fetchImpl(tile.url, { method: "GET", cache: "no-store", signal });
      if (response.ok) await draw(tile, await response.blob());
    } catch { /* Zostaje pierwsza odpowiedź usługi. */ }
  }));
  if (blank.length) pixels = readPixels();
  // Jednolity obraz to brak rysunku, także gdy usługa zwraca białe tło zamiast przezroczystego.
  const onParcel = drawnInFrame(pixels, width, height, frame);
  if (absent.length && !onParcel) throw new Error("Niepełny rysunek.");
  if (!pixels.some(pixel => pixel !== pixels[0])) return null;
  for (const tile of absent) markMissing(ctx, tile);
  const result = { url: canvas.toDataURL("image/png"), onParcel, opaque: pixels.every(pixel => pixel >>> 24 === 255) };
  if (result.onParcel) {
    // W raporcie obrys jest częścią obrazu, a tło jest białe.
    ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
    ctx.lineJoin = "round";
    for (const [color, lineWidth] of [["#fff", 8], ["#dc2626", 4]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke(new Path2D(outline));
    }
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    result.report = canvas.toDataURL("image/png");
  }
  return result;
}

// Pierwsza część z rysunkiem na działce trafia do „onPart”, a wynik składa obie. Gdy druga nie przyjdzie, wynik ma znak „partial”.
export async function readParts(document, drawing, fetchImpl, signal, onPart) {
  const { parts } = drawing, got = new Map(), rest = new AbortController();
  let first = null, whole = false;
  await Promise.all(parts.map(async part => {
    try {
      const response = await fetchImpl(part.url, { method: "GET", signal: AbortSignal.any([signal, rest.signal]) });
      // Usługa potrafi opisać błąd tekstem z kodem 200.
      if (response.ok && response.headers.get("content-type")?.startsWith("image/")) got.set(part.url, await response.blob());
    } catch { /* O brakującej części decyduje wynik poniżej. */ }
    if (got.size !== 1 || !got.has(part.url)) return;
    first = await readDrawing(document, { ...drawing, tiles: [part] }, fetchImpl, signal, new Map(got));
    if (!first?.onParcel) return;
    // Skan bez przezroczystych miejsc zakrywa resztę, więc jest już całym rysunkiem.
    whole = part === parts.at(-1) && first.opaque;
    if (whole) rest.abort();
    else await onPart(first);
  }));
  if (whole) return first;
  if (got.size === parts.length) return readDrawing(document, { ...drawing, tiles: parts }, fetchImpl, signal, got);
  if (!first?.onParcel) throw new Error("Błąd usługi rysunku.");
  return { ...first, report: undefined, partial: true };
}

// Bardzo duża działka zaczyna od zbliżenia, bo w całości rysunek planu jest niewidoczny.
function firstLevel(geometry, source) {
  let level = START;
  while (level > 0 && !mpzpDrawing(geometry, source, SCALES[level]).visible) level -= 1;
  return level;
}

// Wysyła pierwsze zapytania o rysunek krajowy, zanim skończy się odczyt planu. Okienko odbiera je przez „fetchImpl”,
// a „finish” przerywa te, po które nie sięgnęło.
export function startDrawing(geometry, { fetchImpl = globalThis.fetch, signal } = {}) {
  if (!mpzpDrawing(geometry)) return null;
  const { parts, tiles } = mpzpDrawing(geometry, undefined, SCALES[firstLevel(geometry)]);
  const started = new Map((parts ?? tiles).slice(0, EARLY).map(({ url }) => {
    const stop = new AbortController();
    const reply = (async () => fetchImpl(url, { method: "GET", signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal }))();
    // Odmowę zgłasza dopiero odbiór.
    reply.catch(() => {});
    return [url, { reply, stop }];
  }));
  return {
    fetchImpl(url, options) {
      const early = started.get(url);
      if (!early) return fetchImpl(url, options);
      started.delete(url);
      const stop = () => early.stop.abort(options.signal.reason);
      if (options.signal.aborted) stop();
      else options.signal.addEventListener("abort", stop, { once: true });
      return early.reply;
    },
    finish() {
      for (const { stop } of started.values()) stop.abort();
      started.clear();
    },
  };
}

// Widok na całe okno przejmuje rysunek i pola z popupu, a po zamknięciu oddaje je na miejsce.
// Obraz zostaje ten sam: na dokładniejszym serwer rysuje oznaczenia mniejsze względem okna, więc trudniej je odczytać.
// Leży poza popupem, bo mapa wkłada treść popupu od nowa po każdym doczytanym źródle.
function openLarge(document, nodes, onClose) {
  const win = document.defaultView;
  const dialog = document.createElement("dialog");
  dialog.className = "dzialki-mpzp-large";
  dialog.setAttribute("aria-label", "Rysunek planu z obrysem działki");
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Zamknij";
  close.addEventListener("click", () => dialog.close());
  // Puste miejsce tej samej wysokości utrzymuje rozmiar i przewinięcie popupu.
  const gaps = nodes.map(node => {
    const gap = document.createElement("div");
    gap.style.height = node.offsetHeight + "px";
    node.replaceWith(gap);
    return gap;
  });
  dialog.append(...nodes, close);
  const leave = () => dialog.close();
  win.addEventListener("popstate", leave);
  dialog.addEventListener("keydown", event => event.stopPropagation());
  dialog.addEventListener("close", () => {
    win.removeEventListener("popstate", leave);
    gaps.forEach((gap, i) => gap.replaceWith(nodes[i]));
    dialog.remove();
    onClose();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
}

// „refused” oznacza, że serwer gminy i usługa krajowa zwróciły przed chwilą błąd. Rysunek zwykle wtedy nie przychodzi, więc okienko mówi o tym od razu,
// a usługa krajowa jest sprawdzana w tle, bo platforma może w każdej chwili wrócić.
// „planKnown” oznacza, że źródła podały plan. Bez tego pusty rysunek niczego nie wnosi i blok pozostaje ukryty.
export function renderMpzpDrawing(document, container, geometry, source, { fetchImpl = globalThis.fetch, signal, planKnown = true, refused = false, form, parcelId, loadFile, onShown = () => {}, onDrawing = () => {} } = {}) {
  // Kolejność jak na mapie: rysunek krajowy ma oznaczenia terenów, a skan z gminy często ich nie pokazuje.
  // Miasto z własnym serwerem nie przekazuje planów do usługi krajowej, więc jej rysunek byłby pusty.
  const sources = source?.server ? [source] : source?.ownDrawing ? [source, undefined] : source ? [undefined, source] : [undefined];
  if (!mpzpDrawing(geometry, source)) return false;
  const details = document.createElement("details");
  details.className = "dzialki-mpzp-drawing";
  details.open = true;
  details.hidden = !planKnown;
  const title = document.createElement("summary");
  title.dataset.appOnly = "";
  title.textContent = "Rysunek planu z obrysem działki";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const view = document.createElement("div");
  view.className = "dzialki-mpzp-drawing-view";
  view.hidden = true;
  const image = document.createElement("img");
  image.width = WIDTH;
  image.height = HEIGHT;
  image.alt = "Rysunek planu miejscowego z czerwonym obrysem działki";
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 " + WIDTH + " " + HEIGHT);
  svg.setAttribute("aria-hidden", "true");
  // Biała linia pod czerwoną oddziela obrys od linii planu, tak jak na mapie.
  const paths = [0, 1].map(() => document.createElementNS(SVG_NS, "path"));
  svg.append(...paths);
  view.append(image, svg);
  const tools = document.createElement("div");
  tools.className = "dzialki-mpzp-drawing-tools";
  const button = (label, action) => {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = label;
    element.addEventListener("click", action);
    tools.append(element);
    return element;
  };
  // Zmiana skali na życzenie działa też po przesunięciu mapy, które przerywa pozostałe zapytania popupu.
  const zoomOut = button("Oddal", () => load(level + 1));
  const zoomIn = button("Przybliż", () => load(level - 1));
  const enlarge = button("Na całe okno", showLarge);
  const retry = button("Spróbuj ponownie", () => {
    if (!busy) return void load(level);
    again = true;
    retry.hidden = true;
    status.textContent = LOADING;
  });
  image.addEventListener("click", showLarge);
  // Enter na przycisku nie może otworzyć informacji o środku mapy.
  tools.addEventListener("keydown", event => { if (event.key !== "Escape") event.stopPropagation(); });
  const stage = document.createElement("div");
  stage.className = "dzialki-mpzp-drawing-stage";
  // Gdy z pliku planu nie da się zrobić wycinka, zostaje łącze do niego.
  const link = document.createElement("p");
  link.dataset.appOnly = "";
  link.hidden = true;
  stage.append(status, link, view, tools);
  details.append(title, stage);
  container.append(details);
  // Zwinięty rysunek nie trafia do raportu.
  let forReport = null;
  details.addEventListener("toggle", () => { if (forReport) onDrawing(details.open ? forReport : null); });

  const images = new Map(), kept = new Map();
  const visible = scale => mpzpDrawing(geometry, source, scale).visible;
  let level = firstLevel(geometry, source), busy = false, large = false, again = false, partial = false, file = null;
  function showLink(href) {
    link.hidden = !href;
    if (!href) return;
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = "Otwórz rysunek planu";
    link.replaceChildren(anchor);
  }
  function refresh() {
    zoomOut.hidden = zoomIn.hidden = view.hidden;
    enlarge.hidden = view.hidden || large;
    zoomOut.disabled = busy || level === SCALES.length - 1 || !visible(SCALES[level + 1]);
    zoomIn.disabled = busy || level === 0;
  }
  function showLarge(event) {
    if (large) return;
    // Rysunek opuszcza popup, więc mapa uznałaby to kliknięcie za własne i zamknęła popup.
    event.stopPropagation();
    large = true;
    refresh();
    openLarge(document, form ? [stage, form] : [stage], () => {
      large = false;
      refresh();
      enlarge.focus({ preventScroll: true });
    });
  }
  async function show(found, next) {
    image.src = found.url;
    await image.decode();
    for (const path of paths) path.setAttribute("d", found.outline);
    level = next;
    partial = Boolean(found.partial);
    view.hidden = details.hidden = false;
    status.textContent = partial ? "Nie wczytała się część rysunku." : "";
    retry.hidden = !partial;
    again = false;
    onShown();
    if (found.report) {
      forReport = found.report;
      if (details.open) onDrawing(forReport);
    }
  }
  async function load(next, stop, quiet = false) {
    if (busy) return;
    busy = true;
    retry.hidden = !quiet;
    status.textContent = quiet ? UNAVAILABLE : LOADING;
    if (!quiet) status.dataset.loading = "rysunek planu";
    refresh();
    let failed = false, closer = false;
    const keep = (result, drawing, item) => {
      if (result.onParcel || !images.has(next)) images.set(next, { url: result.url, outline: drawing.outline, partial: result.partial,
        report: result.report && { image: result.report, source: item?.planFile ? "Rejestr Urbanistyczny" : item ? "usługa mapowa gminy" : "GUGiK / Geoportal" } });
    };
    // Plik z rysunkiem wskazany w Rejestrze. Jego adres podała gmina, więc nie wymaga listy gmin ani odświeżania.
    const spare = new AbortController();
    const readFile = async source => {
      const drawing = mpzpDrawing(geometry, source, SCALES[next]), until = AbortSignal.any([spare.signal, AbortSignal.timeout(45000), ...(stop ? [stop] : [])]);
      const { tileWidth, tileHeight } = drawing;
      const accept = canvas => drawnInFrame(new Uint32Array(canvas.getContext("2d").getImageData(0, 0, tileWidth, tileHeight).data.buffer), tileWidth, tileHeight, drawing.frame);
      const canvas = await source.read(document, { box: drawing.box, width: tileWidth, height: tileHeight }, accept, until);
      return canvas && [await readDrawing(document, drawing, async () => ({ ok: true, blob: async () => canvas }), until, new Map()), drawing];
    };
    let filing = null;
    const startFile = () => filing ??= (async () => {
      file ??= await (loadFile ?? (async request => (await import("./mpzp-file.js")).planFileSource(request)))({ geometry, parcelId, fetchImpl });
      const [result, drawing] = await readFile(file) ?? [];
      return result?.onParcel ? [result, drawing, file] : null;
    })().catch(() => null);
    const drawn = () => Boolean(images.get(next)?.report || images.get(next)?.partial);
    try {
      let empty = null;
      const known = images.has(next);
      for (const item of known ? [] : quiet ? sources.filter(value => !value) : sources) {
        if (item?.planFile) {
          try {
            const [result, drawing] = await readFile(item) ?? [];
            if (result) keep(result, drawing, item);
          } catch { failed = true; }
          continue;
        }
        const drawing = mpzpDrawing(geometry, item, SCALES[next]);
        const timeout = AbortSignal.timeout(drawing.tiles.length > 1 ? 30000 : 12000);
        const until = stop ? AbortSignal.any([stop, timeout]) : timeout;
        try {
          const result = drawing.parts
            ? await readParts(document, drawing, fetchImpl, until, ({ url }) => show({ url, outline: drawing.outline }, next))
            : await readDrawing(document, drawing, fetchImpl, until, kept);
          if (drawing.parts && !result?.onParcel) {
            empty = drawing;
            // Plik jest pobierany, zanim odpowiedzą pozostałe źródła, bo czekanie po kolei trwałoby kilkanaście sekund.
            if (planKnown && !quiet) void startFile();
          }
          if (!result) continue;
          keep(result, drawing, item);
          if (result.onParcel) { empty = null; break; }
        } catch { failed = true; if (stop?.aborted) break; }
      }
      if (!known && planKnown && !drawn() && !stop?.aborted) {
        // Skan z usługi krajowej bywa pusty tylko przez chwilę. Jest pytany drugi raz dopiero wtedy, gdy żadne źródło nie narysowało działki.
        const repeat = async () => {
          const until = AbortSignal.any([spare.signal, AbortSignal.timeout(12000), ...(stop ? [stop] : [])]), again = (url, options) => fetchImpl(url, { ...options, cache: "no-store" });
          const result = await readDrawing(document, { ...empty, tiles: empty.parts.slice(-1) }, again, until, new Map());
          return result?.onParcel ? [result, empty] : null;
        };
        const tasks = [startFile(), ...(empty && !quiet ? [repeat().catch(() => null)] : [])];
        // Wygrywa pierwsze źródło, które narysowało działkę.
        const best = await Promise.any(tasks.map(async task => await task ?? Promise.reject())).catch(() => null);
        if (best) {
          keep(...best);
          // Plik, który pokazał działkę, zastępuje na kolejnych skalach źródła bez rysunku.
          if (best[2]) sources.splice(0, sources.length, file);
        }
      }
      if (drawn()) spare.abort();
      showLink(drawn() ? null : file?.link);
      const found = images.get(next);
      if (found) {
        // Niepełny rysunek nie zostaje w pamięci, więc ponowienie pyta od nowa.
        if (found.partial) images.delete(next);
        return await show(found, next);
      }
      // Bez rysunku całej dużej działki zostaje zbliżenie, tak jak przy działce za dużej na składanie.
      closer = planKnown && (failed || Boolean(source)) && view.hidden && next > 0 && !stop?.aborted && mpzpDrawing(geometry, sources[0], SCALES[next]).tiles.length > 1;
      status.textContent = quiet ? UNAVAILABLE : failed ? "Nie udało się wczytać rysunku." : "Usługa nie pokazuje tu rysunku planu" + (view.hidden ? "." : " w tej skali.");
      retry.hidden = !failed && !quiet || !view.hidden && !partial;
    } catch {
      status.textContent = "Nie udało się wczytać rysunku.";
      retry.hidden = !view.hidden && !partial;
    } finally {
      busy = false;
      delete status.dataset.loading;
      refresh();
    }
    if (again) {
      again = false;
      return load(level, stop);
    }
    if (!closer) return;
    level = next - 1;
    while (level > 0 && mpzpDrawing(geometry, sources[0], SCALES[level]).tiles.length > 1) level -= 1;
    await load(level, stop, quiet);
  }
  void load(level, signal, refused);
  return true;
}
