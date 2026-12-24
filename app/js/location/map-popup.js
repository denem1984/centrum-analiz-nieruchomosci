const margin = 8;

export function popupArea(rect, width, height) {
  return {
    left: Math.max(rect.left, 0) + margin,
    top: Math.max(rect.top, 0) + margin,
    right: Math.min(rect.right, width) - margin,
    bottom: Math.min(rect.bottom, height) - margin,
  };
}

// Szerokość mapy zasłonięta przez rozwinięte panele pływające.
function floatInsets(element, rect) {
  const inset = { left: 0, right: 0 };
  for (const panel of element.closest?.("[data-map-floats]")?.querySelectorAll("[data-map-float]") ?? []) {
    const box = panel.dataset.collapsed === undefined && panel.getBoundingClientRect?.();
    if (!box || box.right <= rect.left || box.left >= rect.right || box.bottom <= rect.top || box.top >= rect.bottom) continue;
    if (panel.dataset.mapFloat === "left") inset.left = Math.max(inset.left, box.right - rect.left);
    else inset.right = Math.max(inset.right, rect.right - box.left);
  }
  return inset;
}

export function floatPadding(map, base) {
  const element = map.getContainer?.();
  const rect = element?.getBoundingClientRect?.();
  const { left, right } = rect ? floatInsets(element, rect) : { left: 0, right: 0 };
  return { paddingTopLeft: [left + base, base], paddingBottomRight: [right + base, base] };
}

function visibleArea(map) {
  const element = map.getContainer();
  const win = element.ownerDocument?.defaultView;
  const rect = element.getBoundingClientRect();
  const right = rect.right ?? rect.left + rect.width;
  const inset = floatInsets(element, rect);
  return popupArea({
    left: rect.left + inset.left, top: rect.top, right: right - inset.right, bottom: rect.bottom ?? rect.top + rect.height,
  }, win?.innerWidth ?? Infinity, win?.innerHeight ?? Infinity);
}

export function mapPopupOptions(map, requestedSize) {
  const area = visibleArea(map);
  const size = map.getSize();
  const width = area.right > area.left ? area.right - area.left : size.x - 2 * margin;
  const height = area.bottom > area.top ? area.bottom - area.top : size.y - 2 * margin;
  const maxWidth = Math.min(Math.max(240, requestedSize?.width ?? 380), Math.max(24, Math.floor(width - 64)));
  const maxHeight = Math.min(Math.max(140, requestedSize?.height ?? 420), Math.max(18, Math.floor(height - 54)));
  return { className: "analysis-map-popup", autoPan: false, minWidth: requestedSize ? maxWidth : 0, maxWidth, maxHeight };
}

export function popupOffset(rect, area) {
  return [
    Math.max(area.left - rect.left, Math.min(0, area.right - rect.right)),
    Math.max(area.top - rect.top, Math.min(0, area.bottom - rect.bottom)),
  ];
}

// Leaflet przy odświeżeniu wkłada treść od nowa, co przerywa wpisywanie i cofa przewinięcie.
export function updateMapPopup(popup) {
  const node = popup.getElement?.();
  const content = node?.querySelector?.(".leaflet-popup-content");
  const scroll = content?.scrollTop;
  const field = node?.getRootNode?.().activeElement;
  const typing = field?.localName === "input" && content?.contains(field);
  popup.update?.();
  if (typing) field.focus({ preventScroll: true });
  if (scroll) content.scrollTop = scroll;
}

function mountPopupResize(node, body, setSize) {
  const document = node.ownerDocument;
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "analysis-map-popup-resize";
  handle.title = "Przeciągnij lub użyj strzałek. Kliknij, aby powiększyć lub przywrócić okno.";
  handle.setAttribute("aria-label", "Zmień rozmiar informacji na mapie. Użyj strzałek lub Enter.");
  handle.setAttribute("aria-pressed", "false");
  const icon = document.createElement("span");
  icon.textContent = "↘";
  icon.setAttribute("aria-hidden", "true");
  handle.append(icon);
  node.append(handle);
  let drag, skipClick = false;
  function resize(start, dx, dy) {
    const bounds = node.getBoundingClientRect();
    handle.setAttribute("aria-pressed", "false");
    setSize({ width: Math.round(start.width + dx), height: Math.round(start.height + dy) },
      drag?.anchor ?? { left: bounds.left, top: bounds.top });
  }
  handle.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    handle.focus({ preventScroll: true });
    const bounds = node.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
      size: body.getBoundingClientRect(), anchor: { left: bounds.left, top: bounds.top } };
    skipClick = false;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    event.stopPropagation();
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!skipClick && Math.hypot(dx, dy) < 3) return;
    skipClick = true;
    resize(drag.size, dx, dy);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    handle.addEventListener(type, event => {
      if (drag?.id === event.pointerId) drag = null;
    });
  }
  handle.addEventListener("click", event => {
    event.stopPropagation();
    if (skipClick && event.detail) return;
    const enlarge = handle.getAttribute("aria-pressed") !== "true";
    handle.setAttribute("aria-pressed", String(enlarge));
    setSize(enlarge ? { width: Infinity, height: Infinity } : undefined);
  });
  handle.addEventListener("keydown", event => {
    const offsets = { ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] };
    const delta = offsets[event.key];
    if (event.key === " " || event.key === "Enter") event.stopPropagation();
    if (!delta || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    resize(body.getBoundingClientRect(), ...delta);
  });
  return handle;
}

export function fitOpenMapPopup(map, { resizable = false } = {}) {
  const element = map.getContainer();
  const document = element.ownerDocument;
  const win = document.defaultView;
  let active, observer, frame, requestedSize, resizeAnchor, resizeHandle;
  let returnFocus;
  let focusInside = false;
  let contentFitPending = false;

  function fit() {
    frame = null;
    const node = active?.getElement?.();
    if (!node) return;
    const options = mapPopupOptions(map, requestedSize);
    const content = node.querySelector(".leaflet-popup-content");
    // Image decoding and expanding details can increase content after Leaflet laid out the popup.
    content.style.maxHeight = options.maxHeight + "px";
    if (resizeHandle) resizeHandle.hidden = options.maxHeight < 60;
    if (active.options.minWidth !== options.minWidth || active.options.maxWidth !== options.maxWidth
        || active.options.maxHeight !== options.maxHeight) {
      Object.assign(active.options, options);
      updateMapPopup(active);
    }
    node.style.translate = "";
    const body = node.getBoundingClientRect();
    const tip = node.querySelector(".leaflet-popup-tip-container").getBoundingClientRect();
    const bounds = { left: Math.min(body.left, tip.left), top: Math.min(body.top, tip.top),
      right: Math.max(body.right, tip.right), bottom: Math.max(body.bottom, tip.bottom) };
    const area = visibleArea(map);
    if (area.right <= area.left || area.bottom <= area.top) return;
    const left = resizeAnchor ? resizeAnchor.left - body.left : 0;
    const top = resizeAnchor ? resizeAnchor.top - body.top : 0;
    const [x, y] = popupOffset({ left: bounds.left + left, top: bounds.top + top,
      right: bounds.right + left, bottom: bounds.bottom + top }, area);
    node.style.translate = (x + left) + "px " + (y + top) + "px";
  }

  function schedule() {
    if (active && frame == null) frame = win.requestAnimationFrame(fit);
  }

  function onContentUpdate() {
    if (contentFitPending) return;
    contentFitPending = true;
    // Leaflet fires contentupdate before calculating the position of the new content.
    queueMicrotask(() => {
      contentFitPending = false;
      if (frame != null) win.cancelAnimationFrame(frame);
      fit();
    });
  }

  function close({ popup } = {}) {
    if (!active || (popup && popup !== active)) return;
    const target = returnFocus?.isConnected ? returnFocus : element;
    const restoreFocus = popup && focusInside && target.isConnected;
    observer?.disconnect();
    if (frame != null) win.cancelAnimationFrame(frame);
    active.off?.("contentupdate", onContentUpdate);
    frame = active = null;
    requestedSize = resizeAnchor = undefined;
    resizeHandle?.remove();
    resizeHandle = null;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("focusin", onFocus, true);
    win.removeEventListener("resize", schedule);
    win.removeEventListener("scroll", schedule, true);
    if (restoreFocus) {
      const bounds = target.getBoundingClientRect();
      const visible = bounds.top >= 0 && bounds.bottom <= win.innerHeight
        && bounds.left >= 0 && bounds.right <= win.innerWidth;
      target.focus({ preventScroll: visible || target === element });
    }
  }

  function onFocus(event) {
    focusInside = event.composedPath().includes(active?.getElement?.());
  }

  function onKey(event) {
    const node = active?.getElement?.();
    const target = event.composedPath()[0];
    if (!node || (!node.contains(target) && target !== element)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      map.closePopup(active);
      return;
    }
    if (!target.classList?.contains("leaflet-popup-content") || event.altKey || event.ctrlKey || event.metaKey) return;
    const page = target.clientHeight;
    const delta = { ArrowUp: -32, ArrowDown: 32, PageUp: -page, PageDown: page, " ": event.shiftKey ? -page : page };
    if (event.key !== "Home" && event.key !== "End" && !Object.hasOwn(delta, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Home") target.scrollTop = 0;
    else if (event.key === "End") target.scrollTop = target.scrollHeight;
    else target.scrollTop += delta[event.key];
  }

  function scrollShiftWheel(event) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey) return;
    const body = event.currentTarget;
    const delta = event.deltaY || event.deltaX;
    event.preventDefault();
    body.scrollTop += delta * ([1, 16, body.clientHeight][event.deltaMode] ?? 1);
  }

  map.on("popupopen", ({ popup }) => {
    close();
    const node = popup.getElement?.();
    if (!node) return;
    active = popup;
    const focused = element.getRootNode().activeElement;
    returnFocus = focused && focused !== document.body && !node.contains(focused) ? focused : element;
    const body = node.querySelector(".leaflet-popup-content");
    body.tabIndex = 0;
    body.setAttribute("role", "region");
    body.setAttribute("aria-label", "Informacje na mapie");
    node.querySelector(".leaflet-popup-close-button")?.setAttribute("aria-label", "Zamknij informacje na mapie");
    body.removeEventListener("wheel", scrollShiftWheel);
    body.addEventListener("wheel", scrollShiftWheel, { passive: false });
    if (resizable) resizeHandle = mountPopupResize(node, body, (size, anchor) => {
      requestedSize = size;
      resizeAnchor = anchor;
      schedule();
    });
    popup.on?.("contentupdate", onContentUpdate);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus, true);
    win.addEventListener("resize", schedule);
    win.addEventListener("scroll", schedule, { capture: true, passive: true });
    if (typeof win.ResizeObserver === "function") {
      observer = new win.ResizeObserver(schedule);
      observer.observe(node);
      observer.observe(element);
    }
    fit();
    body.focus({ preventScroll: true });
    focusInside = true;
  });
  map.on("popupclose", close);
  map.on("resize", schedule);
  for (const event of ["move", "zoom"]) map.on(event, () => {
    resizeAnchor = undefined;
    schedule();
  });
  map.on("unload", () => close());
}
