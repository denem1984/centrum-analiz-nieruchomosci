import { children, textOf, write } from "./report-word-subject.js";

// Przy zerowych wagach usługa daje każdej transakcji tyle samo punktów i zachowuje kolejność ułożoną w Centrum.
export const keepOrder = params => ({ ...params, w_area: "0", w_location: "0", w_market: "0" });

const ADDRESS = 2;
const number = (value, digits) => value.toLocaleString("pl-PL",
  { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });

// Zwraca nowe wartości wiersza. Inna data oznacza, że usługa zmieniła kolejność i ocena trafiłaby do złej transakcji.
export function similarCells(ranked, position, date) {
  const row = ranked[position - 1];
  if (!row || date !== (row.date || "—")) throw new Error("Nie udało się dopasować podobieństwa do transakcji.");
  return { score: number(row.similarity_score, 1) + "%", area: number(row.rate_area, 0), exactArea: number(row.rate_area, 2),
    land: row.area > 0 ? ", grunt " + number(row.area, 0) + " m²" : "" };
}

// Tabela najbardziej zbliżonych pokazuje powierzchnię, którą porównano, a załącznik zawsze tę, przez którą podzielono cenę.
export function similarColumns(names, byUnit) {
  const attachment = !names.includes("Budynki"), area = names.indexOf("Pow. gruntu m²");
  return names[0] !== "Lp." || area < 0 ? null
    : { score: names.indexOf("Podob."), area: attachment || byUnit ? area : -1, exact: attachment };
}

export function placeSimilarity(body, ranked, byUnit = true) {
  for (const table of children(body, "tbl")) {
    const [header, ...rows] = children(table, "tr").map(row => children(row, "tc"));
    const columns = similarColumns(header?.map(textOf) ?? [], byUnit);
    if (!columns) continue;
    const { score, area, exact } = columns;
    if (area >= 0) write(header[area], "Pow. porówn. m²");
    for (const cells of rows) {
      const values = similarCells(ranked, Number(textOf(cells[0])), textOf(cells[1]));
      if (score >= 0) write(cells[score], values.score);
      if (area >= 0) {
        write(cells[area], exact ? values.exactArea : values.area);
        // Kolumna z powierzchnią gruntu pokazuje teraz jednostkę, więc grunt przechodzi do adresu.
        if (values.land) write(cells[ADDRESS], textOf(cells[ADDRESS]) + values.land);
      }
    }
  }
}
