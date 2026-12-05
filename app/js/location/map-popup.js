const margin = 8;

export function popupArea(rect, width, height) {
  return {
    left: Math.max(rect.left, 0) + margin,
    top: Math.max(rect.top, 0) + margin,
    right: Math.min(rect.right, width) - margin,
    bottom: Math.min(rect.bottom, height) - margin,
  };
}

function visibleArea(map) {
  const element = map.getContainer();
  const win = element.ownerDocument?.defaultView;
  const rect = element.getBoundingClientRect();
  return popupArea({
    left: rect.left, top: rect.top, right: rect.right ?? rect.left + rect.width, bottom: rect.bottom ?? rect.top + rect.height,
  }, win?.innerWidth ?? Infinity, win?.innerHeight ?? Infinity);
}

export function mapPopupOptions(map) {
  const area = visibleArea(map);
  const size = map.getSize();
  const width = area.right > area.left ? area.right - area.left : size.x - 2 * margin;
  const height = area.bottom > area.top ? area.bottom - area.top : size.y - 2 * margin;
  return {
    className: "analysis-map-popup",
    autoPan: false,
    minWidth: 0,
    maxWidth: Math.min(380, Math.max(24, Math.floor(width - 64))),
    maxHeight: Math.min(420, Math.max(18, Math.floor(height - 54))),
  };
}

export function popupOffset(rect, area) {
  return [
    Math.max(area.left - rect.left, Math.min(0, area.right - rect.right)),
    Math.max(area.top - rect.top, Math.min(0, area.bottom - rect.bottom)),
  ];
}

export function fitOpenMapPopup(map) {
  const element = map.getContainer();
  const document = element.ownerDocument;
  const win = document.defaultView;
  let active, observer, frame;
  let returnFocus;
  let focusInside = false;
  let contentFitPending = false;

  function fit() {
    frame = null;
    const node = active?.getElement?.();
    if (!node) return;
    const options = mapPopupOptions(map);
    if (active.options.maxWidth !== options.maxWidth || active.options.maxHeight !== options.maxHeight) {
      const body = node.querySelector(".leaflet-popup-content");
      const scroll = body.scrollTop;
      Object.assign(active.options, options);
      active.update();
      body.scrollTop = scroll;
    }
    node.style.translate = "";
    const body = node.getBoundingClientRect();
    const tip = node.querySelector(".leaflet-popup-tip-container").getBoundingClientRect();
    const bounds = { left: Math.min(body.left, tip.left), top: Math.min(body.top, tip.top),
      right: Math.max(body.right, tip.right), bottom: Math.max(body.bottom, tip.bottom) };
    const area = visibleArea(map);
    if (area.right <= area.left || area.bottom <= area.top) return;
    const [x, y] = popupOffset(bounds, area);
    node.style.translate = x + "px " + y + "px";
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
  for (const event of ["resize", "move", "zoom"]) map.on(event, schedule);
  map.on("unload", () => close());
}
