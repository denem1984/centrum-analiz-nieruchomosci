import { rcnSample } from "./rates.js";
import { marketKind, rateExtrema } from "./records.js";

// Wykres cen w czasie: linie cen u góry, liczba transakcji w osobnym pasku pod nimi.
const BLUE = "#1557ff", ORANGE = "#f58220", PICKED = "#c2185b", COUNT = "#b8c4d6";
// Rozmiar obrazu wykresu w raportach Word i PDF.
export const CHART_WIDTH = 640, CHART_HEIGHT = 280;
const UNITS = {
  month: { size: 1, label: (year, part) => year + "-" + String(part + 1).padStart(2, "0") },
  quarter: { size: 3, label: (year, part) => ["I", "II", "III", "IV"][part] + " kw. " + year },
  year: { size: 12, label: year => String(year) },
};
// Rejestr zapisuje garaże jako „transportu i łączności”, a budynki pomocnicze często jako „pozostałe niemieszkalne”.
const HOME_TYPES = ["mieszkalny", "gospodarczy", "transportuILacznosci", "pozostaleNiemieszkalne"];
// Domyślny filtr „Rodzaj budynku”: budynek mieszkalny jest wymagany, pozostałe są dopuszczone.
export const HOME_BUILDINGS = "only:" + HOME_TYPES.join("+");

const monthOf = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

function group(points, unit) {
  const { size, label } = UNITS[unit];
  const first = Math.floor(points[0].month / size), last = Math.floor(points.at(-1).month / size);
  const periods = Array.from({ length: last - first + 1 }, (_, i) => {
    const at = first + i, year = Math.floor(at * size / 12);
    return { label: label(year, at - year * 12 / size), start: at * size, end: (at + 1) * size, points: [] };
  });
  for (const point of points) periods[Math.floor(point.month / size) - first].points.push(point);
  return periods;
}

const enough = (periods) => periods.filter(({ points }) => points.length >= 3).length;

// Najdrobniejszy podział, przy którym prawie każdy okres ma z czego policzyć medianę.
function choosePeriods(points, units) {
  let chosen = null;
  for (const unit of units) {
    const periods = group(points, unit);
    if (chosen && periods.length < 3) break;
    chosen = { unit, periods };
    const counts = periods.map(period => period.points.length).sort((a, b) => a - b);
    if (enough(periods) >= 0.8 * periods.length && counts[Math.floor(counts.length / 2)] >= 5) break;
  }
  return chosen;
}

// Domy razem z garażem i budynkiem gospodarczym, bez aktów na sam garaż czy lokal użytkowy.
export function homesOnly(records) {
  const homes = records.filter(({ building_type_codes: codes }) =>
    codes?.includes("mieszkalny") && codes.every(code => HOME_TYPES.includes(code)));
  return homes.length >= 3 ? homes : null;
}

// `picked` ({ label, test }) dodaje linię wybranych transakcji, liczoną tą samą miarą co pozostałe, i kropkę dla każdej z nich.
export function priceSeries(records, { value, land = false, dateFrom = "", dateTo = "", average = true, picked = null }) {
  const points = records.map(record => ({ date: record.date, value: value(record), market: marketKind(record.market), picked: Boolean(picked?.test(record)) }))
    .filter(point => typeof point.date === "string" && /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(point.date) && point.value > 0)
    .map(point => ({ ...point, month: monthOf(point.date) }))
    .sort((a, b) => a.month - b.month);
  if (!points.length) return { unit: "month", labels: [], counts: [], lines: [], dots: [], partial: [], trend: [] };
  const { unit, periods } = choosePeriods(points, land ? ["quarter", "year"] : ["month", "quarter", "year"]);
  const samples = (test) => periods.map(period => rcnSample(period.points.filter(test).map(point => point.value)));
  const line = (label, color, list, key, measure = "") => ({ label, color, measure, values: list.map(sample => sample[key]), samples: list });
  const known = ({ values }) => values.filter(number => number != null).length;
  let lines = [], groups = [["", () => true]];
  if (!land) {
    const tests = [["Rynek wtórny", point => point.market === "wtorny"], ["Rynek pierwotny", point => point.market === "pierwotny"]];
    const markets = tests.map(([label, test], i) => line(label, [BLUE, ORANGE][i], samples(test), "median", "mediana"));
    if (markets.every(market => known(market) >= 2 && known(market) >= periods.length / 2)) {
      lines = markets;
      groups = tests;
    }
  }
  if (!lines.length) {
    const all = samples(() => true);
    lines = [line("Średnia", BLUE, all, "average"), line("Mediana", ORANGE, all, "median")];
  }
  const { size } = UNITS[unit];
  // Położenie kropki to numer okresu i dzień w jego obrębie; środek okresu wypada w punkcie linii.
  const dots = points.filter(point => point.picked).map(({ month, date, value: rate }) =>
    ({ x: (month - periods[0].start + (Number(date.slice(8)) - 1) / 31) / size - 0.5, period: Math.floor((month - periods[0].start) / size), value: rate }));
  if (dots.length) {
    const key = groups.length > 1 || !average ? "median" : "average";
    const own = line(picked.label, PICKED, samples(point => point.picked), key, key === "median" ? "mediana" : "średnia");
    lines = [...lines, own];
  }
  // Ostatni okres jest pełny tylko wtedy, gdy wybrany zakres kończy się dokładnie na jego ostatnim dniu,
  // a pierwszy, gdy zakres nie zaczyna się w jego środku.
  const next = dateTo && new Date(Date.parse(dateTo) + 86_400_000).toISOString().slice(0, 10);
  const closed = Boolean(next) && next.endsWith("-01") && monthOf(next) === periods.at(-1).end;
  const cut = Boolean(dateFrom) && (monthOf(dateFrom) > periods[0].start || monthOf(dateFrom) === periods[0].start && !dateFrom.endsWith("-01"));
  const partial = periods.map((_, i) => cut && i === 0 || !closed && i === periods.length - 1);
  // Zmiana ceny: mediana z pierwszej i drugiej połowy okresu objętego danymi.
  const days = points.map(({ date }) => Date.parse(date));
  const middle = (rateExtrema(days).min + rateExtrema(days).max) / 2;
  const half = (test, early) => rcnSample(points.filter((point, i) => test(point) && days[i] <= middle === early).map(point => point.value)).median;
  const trend = groups.map(([label, test]) => ({ label, first: half(test, true), second: half(test, false) }));
  return { unit, labels: periods.map(period => period.label), counts: periods.map(period => period.points.length), lines, dots, partial, trend };
}

// Kropki rysujemy pod liniami, poza seriami wykresu, żeby nie zakłócały podpowiedzi dla całego okresu.
function dotsPlugin(dots, index) {
  const few = dots.length <= 30;
  return {
    id: "transactionDots",
    beforeDatasetsDraw(chart) {
      if (!chart.isDatasetVisible(index)) return;
      const { ctx, scales: { x, y } } = chart;
      ctx.save();
      ctx.globalAlpha = few ? 0.8 : 0.35;
      ctx.fillStyle = PICKED;
      for (const dot of dots) {
        ctx.beginPath();
        ctx.arc(x.getPixelForValue(dot.x), y.getPixelForValue(dot.value), few ? 5 : 4, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    },
  };
}

export const hasPrices = ({ lines }) => lines.some(({ values }) => values.some(value => value != null));

export function priceChartConfig(series, { money, number, unit, average = true }) {
  const { labels, counts, partial, dots } = series;
  const lines = average ? series.lines : series.lines.filter(({ label }) => label !== "Średnia");
  const empty = !hasPrices(series);
  // Linia wybranych transakcji jest zawsze ostatnia.
  const own = dots.length ? lines.at(-1) : null;
  const extent = dots.length ? rateExtrema(dots.map(dot => dot.value)) : null;
  return {
    type: "line",
    plugins: own ? [dotsPlugin(dots, lines.length - 1)] : [],
    data: {
      labels: labels.length ? labels : ["brak danych"],
      datasets: [...lines.map(({ label, color, values }) => ({
        label, data: values, yAxisID: "y", tension: 0.25, borderWidth: 2, pointRadius: labels.length > 40 ? 2 : 3, pointHitRadius: 12,
        borderColor: color, backgroundColor: color, pointBackgroundColor: partial.map(open => open ? "#ffffff" : color),
        segment: { borderDash: ({ p0DataIndex, p1DataIndex }) => partial[p0DataIndex] || partial[p1DataIndex] ? [5, 4] : undefined },
      })), {
        type: "bar", label: "Liczba transakcji", data: empty ? [] : counts, yAxisID: "n",
        backgroundColor: COUNT, borderRadius: 3, categoryPercentage: 0.9, barPercentage: 0.85, maxBarThickness: 28,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { boxWidth: 12, boxHeight: 12 } },
        tooltip: { callbacks: {
          title: (items) => items.length ? items[0].label + (partial[items[0].dataIndex] ? " · okres niepełny" : "") : "",
          label: ({ dataset, datasetIndex, dataIndex, raw }) => {
            const line = lines[datasetIndex];
            if (!line) return dataset.label + ": " + number(raw);
            const { label, measure, samples } = line;
            return label + (measure ? " (" + measure + "): " : ": ") + money(raw) + (measure ? " · transakcje: " + number(samples[dataIndex].count) : "");
          },
          // Gdy transakcji jest za mało na punkt linii, podpowiedź podaje ich ceny.
          afterBody: (items) => {
            const at = items[0]?.dataIndex;
            const rates = own && own.values[at] == null ? dots.filter(dot => dot.period === at).map(dot => money(dot.value)) : [];
            return rates.length ? own.label + ": " + rates.join(", ") : "";
          },
        } },
        title: { display: empty, text: "Brak danych do wykresu dynamiki" },
      },
      scales: {
        x: { offset: true, ticks: { maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } },
        // Kolejność ma znaczenie: pierwsza oś jest na dole.
        n: { stack: "ceny", stackWeight: 1, display: !empty, beginAtZero: true, grid: { display: false },
          title: { display: true, text: "liczba" }, ticks: { maxTicksLimit: 2, precision: 0 } },
        y: { stack: "ceny", stackWeight: 4, offset: true, title: { display: true, text: unit }, ticks: { callback: value => number(value) }, beginAtZero: false,
          ...(extent && { suggestedMin: extent.min, suggestedMax: extent.max }) },
      },
    },
  };
}
