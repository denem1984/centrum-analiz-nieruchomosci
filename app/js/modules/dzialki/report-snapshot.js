import { HD_ORTHO_LAYER_CLASS } from "../../location/imagery.js";
import { WROSIP_OWNERSHIP_CLASS, WROSIP_OWNERSHIP_LEGEND } from "./wrosip.js";

const TILE_SELECTOR = "img.leaflet-tile, canvas.leaflet-tile, img.dzialki-slope-image";
const LABEL_SELECTOR = ".dzialki-egib-label-icon span, .leaflet-tooltip, .leaflet-control-scale-line";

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

function collectPopupDrawing(content, frame) {
  const view = content.querySelector(".dzialki-mpzp-drawing[open] .dzialki-mpzp-drawing-view");
  const image = view?.querySelector("img");
  const svg = view?.querySelector("svg");
  const path = svg?.querySelector("path");
  if (!image?.complete || !image.naturalWidth || !path) return null;
  const imageBounds = position(image, frame), outlineBounds = position(svg, frame);
  const viewBox = svg.viewBox.baseVal;
  if (!imageBounds.width || !imageBounds.height || !viewBox.width || !viewBox.height) return null;
  const style = content.ownerDocument.defaultView.getComputedStyle(path);
  return {
    image, imageBounds, outlineBounds,
    viewBox: { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height },
    outline: new Path2D(path.getAttribute("d")),
    stroke: style.stroke,
    strokeWidth: parseFloat(style.strokeWidth),
  };
}

function collectPopup(mapNode, frame) {
  const popup = mapNode.querySelector(".leaflet-popup-pane .leaflet-popup");
  const wrapper = popup?.querySelector(".leaflet-popup-content-wrapper");
  const content = popup?.querySelector(".leaflet-popup-content");
  if (!wrapper || !content) return null;
  const { ownerDocument: document } = mapNode;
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
    drawing: collectPopupDrawing(content, frame) };
}

function drawPopup(ctx, popup) {
  const { box, clip, words, tip, drawing } = popup;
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
  if (drawing) {
    const { image, imageBounds, outlineBounds, viewBox, outline, stroke, strokeWidth } = drawing;
    ctx.drawImage(image, imageBounds.x, imageBounds.y, imageBounds.width, imageBounds.height);
    // Match SVG's default centered, proportional viewBox and its non-scaling stroke.
    const scale = Math.min(outlineBounds.width / viewBox.width, outlineBounds.height / viewBox.height);
    if (scale > 0) {
      ctx.save();
      ctx.translate(outlineBounds.x + (outlineBounds.width - viewBox.width * scale) / 2,
        outlineBounds.y + (outlineBounds.height - viewBox.height * scale) / 2);
      ctx.scale(scale, scale);
      ctx.translate(-viewBox.x, -viewBox.y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokeWidth / scale;
      ctx.stroke(outline);
      ctx.restore();
    }
  }
  ctx.textBaseline = "middle";
  for (const word of words) {
    ctx.font = word.font;
    ctx.fillStyle = word.color;
    ctx.fillText(word.text, word.x, word.y);
  }
  ctx.restore();
}

// Freeze geometry and styles synchronously before any optional tile reads.
function collectMapElements(mapNode, frame, split, includeWrosip = false) {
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
      const countyOwnership = layer.classList.contains(WROSIP_OWNERSHIP_CLASS);
      if (countyOwnership && !includeWrosip) continue;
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
        const readyMpzp = node.localName === "canvas" && node.dataset.reportPlanningLayer === "mpzp"
          && node.dataset.tileState === "loaded" && node.dataset.planningPending !== "true";
        const readyBase = base && node.matches(TILE_SELECTOR) && node.classList.contains("leaflet-tile-loaded");
        const opacity = node === layer || readyMpzp || readyBase || countyOwnership
          ? groupOpacity : groupOpacity * Number(computed.opacity);
        if (node.matches(TILE_SELECTOR)) {
          const slopeReady = node.classList.contains("dzialki-slope-image") && node.complete && node.naturalWidth;
          if (!slopeReady && !node.classList.contains("leaflet-tile-loaded")) continue;
          items.push({ kind: "tile", node, opacity, bounds, source: node.currentSrc || node.src,
            filter: computed.filter, planningLayer: node.dataset.reportPlanningLayer,
            slopeStep: Number(node.dataset.reportSlopeStep),
            clip, base, highOrtho, countyOwnership });
        } else if (node.localName === "svg") {
          const vector = node.cloneNode(true);
          // XMLSerializer supplies the namespace. A second xmlns from setAttribute can make the SVG undecodable.
          vector.removeAttribute("style");
          vector.setAttribute("width", bounds.width);
          vector.setAttribute("height", bounds.height);
          if (includeWrosip) {
            for (const outline of vector.querySelectorAll("path.dzialki-selected-parcel")) {
              const backing = outline.cloneNode();
              backing.setAttribute("stroke", "#142e49");
              backing.setAttribute("stroke-width", "8");
              backing.setAttribute("fill", "none");
              outline.before(backing);
              outline.setAttribute("stroke", "#fff");
              outline.setAttribute("stroke-width", "4");
            }
          }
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

export async function printWrosipMap(mapNode, parcelIds, signal) {
  const document = mapNode.ownerDocument;
  const view = document.defaultView;
  const frame = mapNode.getBoundingClientRect();
  if (frame.width < 1 || frame.height < 1) throw new Error("Mapa nie jest widoczna.");
  if (document.body.classList.contains("dzialki-wrosip-printing")) return;
  const ratio = Number(mapNode.dataset.archiveSplit);
  const split = ratio > 0 && ratio < 1 ? ratio * frame.width : null;
  const items = collectMapElements(mapNode, frame, split, true);
  if (!items.some(item => item.countyOwnership)) throw new Error("Brak widocznych kafelków WroSIP.");
  const attribution = mapNode.querySelector(".leaflet-control-attribution")?.textContent.trim();

  const make = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const section = make("section");
  section.className = "dzialki-wrosip-print";
  const map = make("div");
  map.className = "dzialki-wrosip-print-map";
  const printScale = Math.min(182 / frame.width, 166 / frame.height);
  map.style.width = frame.width * printScale + "mm";
  map.style.height = frame.height * printScale + "mm";
  map.style.backgroundColor = view.getComputedStyle(mapNode).backgroundColor;
  const imageSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  const [legend, rendered] = await Promise.all([
    readImage(document, WROSIP_OWNERSHIP_LEGEND, imageSignal),
    Promise.all(items.map(async item => {
      let node;
      if (item.kind === "label" || item.kind === "scale") {
        node = make("span", item.text);
        node.className = item.kind === "scale" ? "print-scale" : "print-label";
        node.style.color = item.color || "#172b3a";
      } else if (item.node?.localName === "canvas") {
        node = make("canvas");
        node.width = item.node.width;
        node.height = item.node.height;
        node.getContext("2d").drawImage(item.node, 0, 0);
      } else {
        node = await readImage(document, item.source, imageSignal, item.node?.crossOrigin === "anonymous");
        node.alt = "";
      }
      const { x, y, width, height } = item.bounds;
      Object.assign(node.style, { left: x * printScale + "mm", top: y * printScale + "mm",
        width: width * printScale + "mm", height: height * printScale + "mm",
        fontSize: Math.min(height, 18) * printScale * 0.8 + "mm", opacity: item.opacity ?? 1,
        filter: item.filter || "none" });
      if (item.clip) {
        const left = Math.max(0, item.clip.x - x) * printScale;
        const right = Math.max(0, x + width - item.clip.x - item.clip.width) * printScale;
        node.style.clipPath = `inset(0 ${right}mm 0 ${left}mm)`;
      }
      return node;
    })),
  ]);
  signal.throwIfAborted();
  map.append(...rendered);
  if (split !== null) {
    const separator = make("span");
    separator.className = "print-separator";
    separator.style.left = split * printScale + "mm";
    map.append(separator);
  }
  legend.alt = "Legenda mapy własności powiatu wrocławskiego";
  const ids = parcelIds.join(", ");
  section.append(make("h1", "Mapa własności WroSIP"));
  if (ids) section.append(make("p", ids));
  section.append(map, make("h2", "Legenda mapy własności"), legend,
    make("p", ["Źródło warstwy własności — Powiat Wrocławski · www.wrosip.pl", attribution].filter(Boolean).join(" · ")));

  const cleanup = () => {
    section.remove();
    document.body.classList.remove("dzialki-wrosip-printing");
    view.removeEventListener("afterprint", cleanup);
  };
  view.addEventListener("afterprint", cleanup, { once: true });
  document.body.append(section);
  document.body.classList.add("dzialki-wrosip-printing");
  try { view.print(); }
  catch (error) { cleanup(); throw error; }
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
  const countyOwnershipOmitted = Boolean(mapNode.querySelector("." + WROSIP_OWNERSHIP_CLASS));
  const notices = [];
  const canvas = document.createElement("canvas");
  const ratio = Math.min(2, 2000 / Math.max(frame.width, frame.height));
  canvas.width = Math.ceil(frame.width * ratio);
  canvas.height = Math.ceil(frame.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  ctx.fillStyle = document.defaultView.getComputedStyle(mapNode).backgroundColor || "#e5edf0";
  ctx.fillRect(0, 0, frame.width, frame.height);
  const imageSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
  let baseCount = 0;
  let missing = 0;
  let blankOrtho = 0;
  let orthoProbe;
  for (let i = 0; i < items.length; i += 8) {
    const batch = items.slice(i, i + 8);
    const images = await Promise.all(batch.map(async item => {
      if (item.kind === "label" || item.kind === "scale") return null;
      if (item.kind === "tile" && (!item.source || item.node.classList.contains("dzialki-slope-image")
        || item.node.crossOrigin === "anonymous" || new URL(item.source).origin === document.location.origin)) return item.node;
      try { return await readImage(document, item.source, imageSignal, item.kind === "tile"); }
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
        ctx.lineWidth = 3;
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
      } else missing += 1;
    }
  }
  if (split !== null) {
    ctx.fillStyle = "#17364b";
    ctx.fillRect(split - 1.5, 0, 3, frame.height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(split - 0.5, 0, 1, frame.height);
  }
  if (popup) drawPopup(ctx, popup);
  if (blankOrtho) notices.push("Ortofotomapa GUGiK HD – kafelki bez obrazu: " + blankOrtho + ".");
  else if (!baseCount) notices.push("Podkład mapy jest niedostępny na zapisanym obrazie.");
  if (missing) notices.push("Niepełny obraz: pominięte elementy mapy: " + missing + ".");
  const visiblePlanningLayers = coverage.visibleLayers();
  const slopeStep = visiblePlanningLayers.includes("slope")
    ? items.find(item => item.planningLayer === "slope")?.slopeStep : null;
  return { width: canvas.width, height: canvas.height, image: canvas.toDataURL("image/png"),
    attributions, notices, visiblePlanningLayers, countyOwnershipOmitted, slopeStep: Number.isFinite(slopeStep) ? slopeStep : null };
}
