const format = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 });
export const meters = value => format.format(value) + " m";

export function showTerrainProfile(container, samples, onPoint) {
  const document = container.ownerDocument;
  const heights = samples.map(point => point.height).filter(Number.isFinite);
  const min = Math.min(...heights), max = Math.max(...heights);
  const low = Math.floor(min), high = Math.max(low + 1, Math.ceil(max));
  const distance = samples.at(-1).distance;
  const [left, right, top, bottom] = [40, 308, 12, 118];
  const x = value => left + value / distance * (right - left);
  const y = value => bottom - (value - low) / (high - low) * (bottom - top);
  function svg(name, attributes, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
  }
  const summary = document.createElement("p");
  summary.className = "dzialki-profile-summary";
  summary.textContent = meters(distance) + " długości · od " + format.format(min) + " do "
    + format.format(max) + " m n.p.m.";
  const unit = document.createElement("p");
  unit.className = "dzialki-profile-axis";
  unit.textContent = "Wysokość (m n.p.m.)";
  const chart = svg("svg", { viewBox: "0 0 320 146", class: "dzialki-profile-chart", role: "img", "aria-label": "Profil wysokości wzdłuż linii" });
  for (let i = 0; i < 5; i++) {
    const elevation = low + i / 4 * (high - low), position = y(elevation);
    chart.append(svg("line", { x1: left, x2: right, y1: position, y2: position, class: "dzialki-profile-grid" }),
      svg("text", { x: left - 5, y: position + 3, "text-anchor": "end" }, format.format(elevation)));
  }
  for (let i = 0; i < 5; i++) {
    const length = i / 4 * distance, position = x(length);
    chart.append(svg("line", { x1: position, x2: position, y1: top, y2: bottom, class: "dzialki-profile-grid" }),
      svg("text", { x: position, y: bottom + 16, "text-anchor": i === 4 ? "end" : "middle" }, format.format(length)));
  }
  let validPrevious = false;
  const path = samples.flatMap(point => {
    if (!Number.isFinite(point.height)) { validPrevious = false; return []; }
    const command = (validPrevious ? "L" : "M") + x(point.distance) + "," + y(point.height);
    validPrevious = true;
    return [command];
  });
  chart.append(svg("path", { d: path.join(" "), class: "dzialki-profile-line", fill: "none" }));
  const guide = svg("line", { class: "dzialki-profile-guide", y1: top, y2: bottom });
  const dot = svg("circle", { class: "dzialki-profile-dot", r: 4 });
  chart.append(guide, dot);
  const axis = document.createElement("p");
  axis.className = "dzialki-profile-axis dzialki-profile-axis-distance";
  axis.textContent = "Odległość od początku (m)";
  const range = document.createElement("input");
  range.type = "range";
  range.min = "0";
  range.max = String(samples.length - 1);
  range.className = "dzialki-profile-cursor";
  range.setAttribute("aria-label", "Punkt wzdłuż profilu");
  const readout = document.createElement("output");
  readout.className = "dzialki-profile-readout";
  function inspect(index) {
    const point = samples[index], px = x(point.distance), valid = Number.isFinite(point.height);
    range.value = String(index);
    guide.setAttribute("x1", px);
    guide.setAttribute("x2", px);
    dot.setAttribute("visibility", valid ? "visible" : "hidden");
    if (valid) {
      dot.setAttribute("cx", px);
      dot.setAttribute("cy", y(point.height));
    }
    readout.textContent = meters(point.distance) + " od początku · "
      + (valid ? format.format(point.height) + " m n.p.m." : "brak wysokości");
    range.setAttribute("aria-valuetext", readout.textContent);
    onPoint(point);
  }
  range.addEventListener("input", () => inspect(Number(range.value)));
  chart.addEventListener("pointermove", event => {
    const point = chart.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const matrix = chart.getScreenCTM();
    if (!matrix) return;
    const target = point.matrixTransform(matrix.inverse()).x;
    const index = samples.reduce((best, sample, i) =>
      Math.abs(x(sample.distance) - target) < Math.abs(x(samples[best].distance) - target) ? i : best, 0);
    inspect(index);
  });
  container.replaceChildren(summary, unit, chart, axis, range, readout);
  inspect(0);
}
