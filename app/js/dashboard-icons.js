const paths = Object.freeze({
  start: "M12 21s6-5 6-11a6 6 0 0 0-12 0c0 6 6 11 6 11Z M12 8v4m-2-2h4",
  dzialki: "m3 5 8-2 10 4v12l-8 2-10-4V5Zm8-2 2 18M3 11l9 4 9-3",
  rcn: "M4 4v16h16M8 15l4-4 3 2 5-6",
  oferty: "M3 12V4h8l10 10-7 7L3 12Zm5-4h.01",
  podobne: "M5 4h10v12H5z M9 20h10V8 M8 8h4m-4 4h4",
  gminy: "m3 9 9-5 9 5M4 19h16M6 10v6m4-6v6m4-6v6m4-6v6",
  raport: "M6 3h8l4 4v14H6z M14 3v5h4M9 12h6m-6 4h6",
  narzedzia: "M4 8h16a1 1 0 0 1 1 1v10H3V9a1 1 0 0 1 1-1Zm4 0V5h8v3M3 12h18m-11 0v3h4v-3",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3m-4 4v2",
  location: "M12 21s6-5 6-11a6 6 0 0 0-12 0c0 6 6 11 6 11Z M12 9h.01",
  search: "M15 15l5 5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
  layers: "m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  filters: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  download: "M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4",
  compare: "M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4",
  add: "M12 5v14M5 12h14",
  remove: "M5 12h14",
  clear: "m7 7 10 10M17 7 7 17",
  target: "M3 12h4m10 0h4M12 3v4m0 10v4m5-9a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
  measure: "m3 16 13-13 5 5L8 21l-5-5Zm7-7 2 2m2-6 2 2m-9 5 2 2",
  area: "M4 4h16v16H4z M8 16l8-8m-4 0h4v4",
  external: "M13 5h6v6m0-6-8 8m6 0v6H5V7h6",
  plan: "M4 20V5l8-2 8 2v15l-8-2zM12 3v15",
  infrastructure: "M3 12h18M12 3v18M5 5l14 14M19 5 5 19",
  check: "m5 12 4 4L19 6",
});

const iconAttributes = {
  class: "dashboard-icon", viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false",
  fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round",
};

export function iconMarkup(name) {
  const attributes = Object.entries(iconAttributes).map(([key, value]) => `${key}="${value}"`).join(" ");
  return `<svg ${attributes}><path d="${paths[name]}"/></svg>`;
}

export function addDashboardIcon(element, name) {
  const document = element.ownerDocument;
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  for (const [key, value] of Object.entries(iconAttributes)) svg.setAttribute(key, value);
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  element.prepend(svg);
}
