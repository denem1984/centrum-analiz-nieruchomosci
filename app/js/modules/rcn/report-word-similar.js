import { children, textOf, write } from "./report-word-subject.js";

// Przy zerowych wagach usługa daje każdej transakcji tyle samo punktów i zachowuje kolejność ułożoną w Centrum.
export const keepOrder = params => ({ ...params, w_area: "0", w_location: "0", w_market: "0" });

const number = (value, digits) => value.toLocaleString("pl-PL",
  { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });

// Zwraca nowe wartości wiersza. Inna data oznacza, że usługa zmieniła kolejność i ocena trafiłaby do złej transakcji.
export function similarCells(ranked, position, date) {
  const row = ranked[position - 1];
  if (!row || date !== (row.date || "—")) throw new Error("Nie udało się dopasować podobieństwa do transakcji.");
  return { score: number(row.similarity_score, 1) + "%", area: number(row.rate_area, 0) };
}

export function placeSimilarity(body, ranked) {
  for (const table of children(body, "tbl")) {
    const [header, ...rows] = children(table, "tr").map(row => children(row, "tc"));
    const names = header?.map(textOf) ?? [];
    const score = names.indexOf("Podob.");
    if (names[0] !== "Lp." || score < 0) continue;
    // Tabela najbardziej zbliżonych pokazuje powierzchnię, którą porównano. Powierzchnia gruntu jest w załączniku.
    const area = names.includes("Budynki") ? names.indexOf("Pow. gruntu m²") : -1;
    if (area >= 0) write(header[area], "Pow. porówn. m²");
    for (const cells of rows) {
      const values = similarCells(ranked, Number(textOf(cells[0])), textOf(cells[1]));
      write(cells[score], values.score);
      if (area >= 0) write(cells[area], values.area);
    }
  }
}
