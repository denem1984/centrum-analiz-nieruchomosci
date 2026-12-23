import { streetViewUrl } from "../dzialki/map-tools.js";

const MAX_SLICES = 12;

// Transakcje z tego samego miejsca (dokładność ok. 1 m) tworzą jeden punkt na mapie.
export function groupByPoint(records) {
  const groups = new Map();
  for (const record of records) {
    const key = Number(record.lat).toFixed(5) + "/" + Number(record.lon).toFixed(5);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return [...groups.values()];
}

// Równe wycinki koła, od najtańszej do najdroższej transakcji.
export function pointColors(prices, colorFor) {
  const sorted = [...prices].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  const count = Math.min(sorted.length, MAX_SLICES);
  const colors = Array.from({ length: count }, (_, i) =>
    colorFor(sorted[count === 1 ? 0 : Math.round(i * (sorted.length - 1) / (count - 1))]));
  const step = 360 / count;
  return "conic-gradient(" + colors.map((color, i) =>
    color + " " + +(i * step).toFixed(2) + "deg " + +((i + 1) * step).toFixed(2) + "deg").join(", ") + ")";
}

export function recordPlace(record) {
  const { city, street, number, address } = record;
  return city && street && number ? city + ", " + street + " " + number : address || record.local_id || "";
}

// Pełny adres trafia do wyszukiwarki map; bez numeru budynku dokładniejszy jest sam punkt.
export function googleMapsUrl(record) {
  const { city, street, number, lat, lon } = record;
  const query = city && street && number ? street + " " + number + ", " + city : lat + "," + lon;
  return "https://www.google.com/maps/search/?" + new URLSearchParams({ api: "1", query });
}

export function similarItem(record, key, title = recordPlace(record)) {
  return {
    key, point: [Number(record.lat), Number(record.lon)], title, detail: "",
    price: record.price > 0 ? String(Math.round(record.price * 100) / 100) : "",
    date: /^\d{4}-\d{2}-\d{2}/.exec(record.date ?? "")?.[0] ?? "",
  };
}

// Menu prawego przycisku. Gdy w punkcie jest kilka transakcji, drugi krok pyta, której dotyczy polecenie.
export function mountPointMenu(root, { signal, label, onSkip, onSimilar }) {
  const document = root.ownerDocument, window = document.defaultView;
  const menu = document.createElement("div");
  menu.className = "rcn-point-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Opcje transakcji");
  menu.hidden = true;
  root.append(menu);
  let returnFocus = null, position = { x: 0, y: 0 };

  function close(focus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    menu.replaceChildren();
    if (focus) returnFocus?.focus?.({ preventScroll: true });
  }
  function item(tag, text, action) {
    const node = document.createElement(tag);
    node.textContent = text;
    node.setAttribute("role", "menuitem");
    if (tag === "button") node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function link(text, href) {
    const node = item("a", text, () => close(true));
    node.href = href;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
    return node;
  }
  function show(items) {
    menu.replaceChildren(...items);
    menu.hidden = false;
    const { width, height } = menu.getBoundingClientRect();
    const right = document.documentElement?.clientWidth || window.innerWidth;
    menu.style.left = Math.max(6, Math.min(position.x, right - width - 6)) + "px";
    menu.style.top = Math.max(6, Math.min(position.y, window.innerHeight - height - 6)) + "px";
    items[0].focus({ preventScroll: true });
  }
  function choose(records, action) {
    if (records.length === 1) { close(true); action(records); return; }
    show([
      item("button", "Wszystkie (" + records.length + ")", () => { close(true); action(records); }),
      ...records.map(record => item("button", label(record), () => { close(true); action([record]); })),
    ]);
  }
  function open(records, event, invoker) {
    event.preventDefault?.();
    returnFocus = invoker;
    position = { x: event.clientX ?? 24, y: event.clientY ?? 24 };
    const [record] = records;
    show([
      item("button", "Pomiń w analizie", () => choose(records, onSkip)),
      link("Street View", streetViewUrl({ lat: Number(record.lat), lng: Number(record.lon) })),
      link("Pokaż na Google Maps", googleMapsUrl(record)),
      item("button", "Dodaj do rozkładu nieruchomości podobnych", () => choose(records, onSimilar)),
    ]);
  }

  menu.addEventListener("keydown", event => {
    const items = [...menu.children], index = items.indexOf(event.target);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
    if (event.key === "Escape") close(true);
    else if (next !== undefined) items[(next + items.length) % items.length].focus();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  window.addEventListener("pointerdown", event => {
    if (!event.composedPath().includes(menu)) close();
  }, { capture: true, signal });
  window.addEventListener("resize", () => close(), { signal });
  return { open, close };
}
