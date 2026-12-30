import { HD_ORTHO_LAYER_CLASS } from "../../location/imagery.js";

const TILE_SELECTOR = "img.leaflet-tile, canvas.leaflet-tile, img.dzialki-slope-image";
// Serwery map przy pierwszym pobraniu widoku potrafią odpowiadać łącznie kilkanaście sekund.
const MAP_SERVERS_TIMEOUT_MS = 30000;
const LABEL_SELECTOR = ".dzialki-egib-label-icon span, .leaflet-tooltip, .leaflet-control-scale-line";

// Biała obwódka maleje razem z numerem działki, żeby przy oddalonej mapie nie zasłaniała granic.
export function labelHaloWidth(font) {
  const size = Number(/([\d.]+)px/.exec(font)?.[1]);
  return size > 0 ? Math.min(3, size / 6) : 3;
}

function readImage(document, url, signal, crossorigin = false) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const image = document.createElement("img");
    if (crossorigin) image.crossOrigin = "anonymous";
    function finish(error) {
      signal.removeEventListener("abort", abort);
      image.onload = image.onerror = null;
      if (error) { image.removeAttribute("src"); reject(error); }
      else resolve(image);
    }
    const abort = () => finish(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    image.onload = () => finish();
    image.onerror = () => finish(new Error("Obraz niedostępny."));
    image.src = url;
  });
}

function position(node, frame) {
  const rect = node.getBoundingClientRect();
  return { x: rect.left - frame.left, y: rect.top - frame.top, width: rect.width, height: rect.height };
}

const POPUP_MARGIN = 8;

// Przyciski, podpowiedzi i ucięty rysunek planu nie trafiają na mapę w raporcie.
// Popup zajmuje wtedy mniej miejsca i wraca nad wskazany punkt.
function collectPopup(mapNode, frame) {
  const popup = mapNode.querySelector(".leaflet-popup-pane .leaflet-popup");
  const wrapper = popup?.querySelector(".leaflet-popup-content-wrapper");
  const content = popup?.querySelector(".leaflet-popup-content");
  if (!wrapper || !content) return null;
  const { translate } = popup.style, { scrollTop } = content;
  content.classList.add("dzialki-popup-report");
  popup.style.translate = "";
  try {
    const { x, y, width, height } = position(wrapper, frame);
    const dx = Math.max(POPUP_MARGIN - x, Math.min(0, frame.width - POPUP_MARGIN - x - width));
    const dy = Math.max(POPUP_MARGIN - y, Math.min(0, frame.height - POPUP_MARGIN - y - height));
    popup.style.translate = dx + "px " + dy + "px";
    return readPopup(popup, wrapper, content, frame);
  } finally {
    content.classList.remove("dzialki-popup-report");
    popup.style.translate = translate;
    content.scrollTop = scrollTop;
  }
}

function readPopup(popup, wrapper, content, frame) {
  const document = popup.ownerDocument;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const clip = position(content, frame);
  const words = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent.closest("button, [hidden], [role=status], [data-app-only]")) continue;
    const style = document.defaultView.getComputedStyle(parent);
    if (style.visibility !== "visible" || style.display === "none") continue;
    for (const match of node.textContent.matchAll(/\S+/gu)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rect = range.getBoundingClientRect();
      const x = rect.x - frame.left, y = rect.y - frame.top;
      if (rect.height && y < clip.y + clip.height && y + rect.height > clip.y) {
        words.push({ text: match[0], x, y: y + rect.height / 2, color: style.color,
          font: [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ") });
      }
    }
  }
  const tip = popup.querySelector(".leaflet-popup-tip");
  return { box: position(wrapper, frame), clip, words, tip: tip ? position(tip, frame) : null,
    parcelId: content.querySelector(".dzialki-egib-popup")?.dataset.parcelId,
    drawingParcelId: content.querySelector(".dzialki-mpzp-drawing[open]:not([hidden])")?.dataset.parcelId };
}

function drawPopup(ctx, popup) {
  const { box, clip, words, tip } = popup;
  ctx.save();
  ctx.fillStyle = "#fff";
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, 12);
  if (tip) {
    const center = tip.x + tip.width / 2;
    ctx.moveTo(center - 9, box.y + box.height - 1);
    ctx.lineTo(center + 9, box.y + box.height - 1);
    ctx.lineTo(center, tip.y + tip.height);
    ctx.closePath();
  }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  ctx.textBaseline = "middle";
  for (const word of words) {
    ctx.font = word.font;
    ctx.fillStyle = word.color;
    ctx.fillText(word.text, word.x, word.y);
  }
  ctx.restore();
}

// Freeze geometry and styles synchronously before any optional tile reads.
function collectMapElements(mapNode, frame, split) {
  const { defaultView } = mapNode.ownerDocument;
  const items = [];
  const panes = [...mapNode.querySelectorAll(".leaflet-pane:not(.leaflet-map-pane):not(.leaflet-popup-pane)")];
  const z = node => Number(defaultView.getComputedStyle(node).zIndex) || 0;
  panes.sort((a, b) => z(a) - z(b));
  for (const pane of panes) {
    const side = pane.dataset.archiveSide;
    const base = Boolean(side) || pane.classList.contains("leaflet-tile-pane");
    const clip = split === null || !side ? null : side === "left"
      ? { x: 0, width: split }
      : { x: split, width: frame.width - split };
    const layers = [...pane.children].sort((a, b) => z(a) - z(b));
    for (const layer of layers) {
      const groupOpacity = Number(defaultView.getComputedStyle(layer).opacity);
      const highOrtho = base && layer.classList.contains(HD_ORTHO_LAYER_CLASS);
      if (!groupOpacity) continue;
      const elements = layer.matches(TILE_SELECTOR + ", svg, " + LABEL_SELECTOR)
        ? [layer] : [...layer.querySelectorAll(TILE_SELECTOR + ", svg, " + LABEL_SELECTOR)];
      for (const node of elements) {
        const bounds = position(node, frame);
        if (bounds.width <= 0 || bounds.height <= 0 || bounds.x >= frame.width || bounds.y >= frame.height
          || bounds.x + bounds.width <= 0 || bounds.y + bounds.height <= 0) continue;
        if (clip && (bounds.x >= clip.x + clip.width || bounds.x + bounds.width <= clip.x)) continue;
        const computed = defaultView.getComputedStyle(node);
        // Leaflet fades decoded tiles in with requestAnimationFrame, which can pause in a background tab.
        // Export the finished drawing at the layer opacity, even before the animation frame is painted.
        const readyPlan = Boolean(node.dataset?.reportPlanningLayer) && node.matches(TILE_SELECTOR) && node.dataset.planningPending !== "true"
          && (node.localName === "canvas" ? node.dataset.tileState === "loaded" : node.classList.contains("leaflet-tile-loaded"));
        const readyBase = base && node.matches(TILE_SELECTOR) && node.classList.contains("leaflet-tile-loaded");
        const opacity = node === layer || readyPlan || readyBase ? groupOpacity : groupOpacity * Number(computed.opacity);
        if (node.matches(TILE_SELECTOR)) {
          const slopeReady = node.classList.contains("dzialki-slope-image") && node.complete && node.naturalWidth;
          if (!slopeReady && !node.classList.contains("leaflet-tile-loaded")) continue;
          items.push({ kind: "tile", node, opacity, bounds, source: node.dataset.reportSource || node.currentSrc || node.src,
            filter: computed.filter, planningLayer: node.dataset.reportPlanningLayer,
            slopeStep: Number(node.dataset.reportSlopeStep),
            clip, base, highOrtho });
        } else if (node.localName === "svg") {
          const vector = node.cloneNode(true);
          // XMLSerializer supplies the namespace. A second xmlns from setAttribute can make the SVG undecodable.
          vector.removeAttribute("style");
          vector.setAttribute("width", bounds.width);
          vector.setAttribute("height", bounds.height);
          items.push({ kind: "svg", opacity, bounds,
            planningLayer: node.querySelector(".dzialki-ownership-shape") ? "ownership" : node.dataset.reportPlanningLayer,
            source: "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(vector)) });
        } else if (node.textContent.trim()) {
          items.push({ kind: "label", bounds, text: node.textContent.trim(), color: computed.color, font: computed.font });
        }
      }
    }
  }
  const scale = mapNode.querySelector(".leaflet-control-scale-line");
  if (scale) {
    const bounds = position(scale, frame);
    items.push({ kind: "scale", bounds, text: scale.textContent });
  }
  return items;
}

function planningCoverage(document, frame) {
  const masks = new Map();
  const scale = Math.min(1, 512 / Math.max(frame.width, frame.height));
  function draw(item, image) {
    const { x, y, width, height } = item.bounds;
    for (const [layer, mask] of masks) {
      if (layer === item.planningLayer) continue;
      mask.globalCompositeOperation = "destination-out";
      mask.globalAlpha = item.opacity;
      mask.drawImage(image, x, y, width, height);
    }
    if (!item.planningLayer) return;
    if (!masks.has(item.planningLayer)) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(frame.width * scale);
      canvas.height = Math.ceil(frame.height * scale);
      const mask = canvas.getContext("2d", { willReadFrequently: true });
      mask.scale(scale, scale);
      masks.set(item.planningLayer, mask);
    }
    const mask = masks.get(item.planningLayer);
    mask.globalCompositeOperation = "source-over";
    mask.globalAlpha = item.opacity;
    mask.drawImage(image, x, y, width, height);
  }
  function visibleLayers() {
    return [...masks].flatMap(([layer, mask]) => {
      const { width, height } = mask.canvas;
      const pixels = mask.getImageData(0, 0, width, height).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 0) return [layer];
      }
      return [];
    });
  }
  return { draw, visibleLayers };
}

function hasTilePixels(probe, image) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return false;
  probe.canvas.width = width;
  probe.canvas.height = height;
  probe.drawImage(image, 0, 0);
  const { data } = probe.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return true;
  }
  return false;
}

export async function captureReportMap(mapNode, signal) {
  const document = mapNode.ownerDocument;
  const frame = mapNode.getBoundingClientRect();
  if (frame.width < 1 || frame.height < 1) throw new Error("Mapa nie jest widoczna.");
  const ratioSplit = Number(mapNode.dataset.archiveSplit);
  const split = ratioSplit > 0 && ratioSplit < 1 ? ratioSplit * frame.width : null;
  const items = collectMapElements(mapNode, frame, split);
  const popup = collectPopup(mapNode, frame);
  const coverage = planningCoverage(document, frame);
  const attributions = mapNode.querySelector(".leaflet-control-attribution")?.textContent.trim() ?? "";
  const notices = [];
  const canvas = document.createElement("canvas");
  const ratio = Math.min(2, 2000 / Math.max(frame.width, frame.height));
  canvas.width = Math.ceil(frame.width * ratio);
  canvas.height = Math.ceil(frame.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.fillStyle = document.defaultView.getComputedStyle(mapNode).backgroundColor || "#e5edf0";
  ctx.fillRect(0, 0, frame.width, frame.height);
  const imageSignal = AbortSignal.any([signal, AbortSignal.timeout(MAP_SERVERS_TIMEOUT_MS)]);
  let baseCount = 0;
  let missing = 0;
  let missingRwdz = 0;
  let blankOrtho = 0;
  let orthoProbe;
  for (let i = 0; i < items.length; i += 8) {
    const batch = items.slice(i, i + 8);
    const images = await Promise.all(batch.map(async item => {
      if (item.kind === "label" || item.kind === "scale") return null;
      if (item.kind === "tile" && (!item.source || item.node.classList.contains("dzialki-slope-image")
        || item.node.crossOrigin === "anonymous" || new URL(item.source).origin === document.location.origin)) return item.node;
      // Granice i kreskowanie są gotowe w przeglądarce, więc limit czasu dla serwerów map ich nie dotyczy.
      try { return await readImage(document, item.source, item.kind === "tile" ? imageSignal : signal, item.kind === "tile"); }
      catch { return null; }
    }));
    signal.throwIfAborted();
    for (const [index, item] of batch.entries()) {
      const { x, y, width, height } = item.bounds;
      const image = images[index];
      if (item.kind === "label" || item.kind === "scale") {
        ctx.font = item.font || "12px sans-serif";
        ctx.textBaseline = "top";
        ctx.strokeStyle = "white";
        ctx.lineWidth = labelHaloWidth(ctx.font);
        ctx.strokeText(item.text, x, y);
        ctx.fillStyle = item.color || "#172b3a";
        ctx.fillText(item.text, x, y);
        if (item.kind === "scale") {
          ctx.fillRect(x, y + height - 2, width, 2);
          ctx.fillRect(x, y + height - 6, 1, 5);
          ctx.fillRect(x + width - 1, y + height - 6, 1, 5);
        }
      } else if (image) {
        ctx.save();
        try {
          if (item.highOrtho) {
            orthoProbe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
            if (!hasTilePixels(orthoProbe, image)) {
              blankOrtho += 1;
              continue;
            }
          }
          if (item.clip) {
            ctx.beginPath();
            ctx.rect(item.clip.x, 0, item.clip.width, frame.height);
            ctx.clip();
          }
          ctx.globalAlpha = item.opacity;
          ctx.filter = item.filter || "none";
          ctx.drawImage(image, x, y, width, height);
          coverage.draw(item, image);
          if (item.base) baseCount += 1;
        } catch { missing += 1; }
        finally { ctx.restore(); }
      } else {
        missing += 1;
        if (item.planningLayer === "rwdz") missingRwdz += 1;
      }
    }
  }
  if (split !== null) {
    ctx.fillStyle = "#17364b";
    ctx.fillRect(split - 1.5, 0, 3, frame.height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(split - 0.5, 0, 1, frame.height);
  }
  // Raport wybiera obraz bez popupu, gdy ta sama działka jest na jego liście.
  const plainImage = popup?.parcelId ? canvas.toDataURL("image/png") : null;
  if (popup) drawPopup(ctx, popup);
  if (blankOrtho) notices.push("Ortofotomapa GUGiK HD – kafelki bez obrazu: " + blankOrtho + ".");
  else if (!baseCount) notices.push("Podkład mapy jest niedostępny na zapisanym obrazie.");
  const visiblePlanningLayers = coverage.visibleLayers();
  const missingLayers = missingRwdz && !visiblePlanningLayers.includes("rwdz") ? ["rwdz"] : [];
  if (missingLayers.length) {
    missing -= missingRwdz;
    notices.push("Pozwolenia na budowę nie są widoczne na zapisanym obrazie.");
  }
  if (missing) notices.push("Niepełny obraz: pominięte elementy mapy: " + missing + ".");
  const ownership = {
    city: items.find(item => item.node?.dataset.ownershipCity)?.node.dataset.ownershipCity ?? null,
    parcels: items.some(item => item.kind === "svg" && item.planningLayer === "ownership"),
  };
  const slopeStep = visiblePlanningLayers.includes("slope")
    ? items.find(item => item.planningLayer === "slope")?.slopeStep : null;
  return { width: canvas.width, height: canvas.height, image: canvas.toDataURL("image/png"),
    plainImage, popupParcelId: popup?.parcelId, drawingParcelId: popup?.drawingParcelId,
    attributions, notices, visiblePlanningLayers, missingLayers, ownership, slopeStep: Number.isFinite(slopeStep) ? slopeStep : null };
}
