import { pairSheet } from "./pairs.js";
import { qualificationFacts, rcnTransactionHeaders, rcnTransactionRows } from "./rates.js";

const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const currency = "#,##0.00";
const decimal = "0.00";

export function rcnWorkbook(xlsx, analysis, streets, filters = [], { title = "Średnie wg ulic", column = "Ulica" } = {}, describe = row => row.address || row.local_id || "") {
  const book = xlsx.utils.book_new();
  function sheet(name, headers, rows, widths, formats = {}) {
    const data = xlsx.utils.aoa_to_sheet([headers, ...rows]);
    data["!cols"] = widths.slice(0, headers.length).map(wch => ({ wch }));
    if (rows.length) data["!autofilter"] = { ref: data["!ref"] };
    rows.forEach((row, index) => {
      for (const [column, format] of Object.entries(formats)) {
        const cell = data[xlsx.utils.encode_cell({ r: index + 1, c: Number(column) })];
        if (cell?.t === "n") cell.z = format;
      }
    });
    xlsx.utils.book_append_sheet(book, data, name);
  }

  const widths = [12, 38, 21, 20, 25, 25, 25, 34, 65, 16, 20, 14, 14, 25, 25, 24, 12, 12, 16, 16, 16, 15, 23, 16, 22, 30, 34, 34, 20, 18, 32];
  const formats = { 2: currency, 3: decimal, 4: currency, 5: decimal, 6: currency, 30: currency };
  sheet("Transakcje", rcnTransactionHeaders(analysis), rcnTransactionRows(analysis, true), widths, formats);
  sheet("Statystyki", ["Miara", "Wartość"], qualificationFacts(analysis), [48, 77]);
  if (streets.length) sheet(title, [column, "Liczba", "Średnia", "Różnica względem średniej ogółem", "Udział rynku pierwotnego", "Mediana", "Min", "Max"],
    streets.map(entry => [entry.street, entry.count, entry.avg_price_m2, entry.difference, entry.primary_share,
      entry.median_price_m2, entry.min_price_m2, entry.max_price_m2]), [30, 12, 18, 34, 27, 18, 18, 18],
    { 2: currency, 3: "+0%;-0%;0%", 4: "0%", 5: currency, 6: currency, 7: currency });
  if (analysis.pairs) {
    const { headers, rows, widths } = pairSheet(analysis.pairs, describe);
    sheet("Porównanie parami", headers, rows, widths, { 1: "0.0%", 2: currency, ...Object.fromEntries(analysis.pairs.items.map((_, i) => [5 + 2 * i, currency])) });
  }
  sheet("Diagnostyka", ["Pozycja", "Liczba"], [
    ["Wiersze po filtrach i ręcznych pominięciach", analysis.rows.length],
    ["Wiersze w statystykach", analysis.records.length],
  ], [55, 18]);
  sheet("Audyt filtrów", ["Etap", "Przed", "Po", "Usunięto", "Opis"],
    filters.map(({ stage, before, after, removed, note }) =>
      [String(stage ?? ""), Number(before) || 0, Number(after) || 0, Number(removed) || 0, String(note ?? "")]),
    [40, 12, 12, 12, 75]);
  sheet("AUDYT_RCN", rcnTransactionHeaders(analysis), rcnTransactionRows(analysis), widths, formats);
  return book;
}

export function rcnWorkbookBlob(xlsx, book) {
  const raw = xlsx.write(book, { type: "array", bookType: "xlsx", compression: true });
  const archive = xlsx.CFB.read(new Uint8Array(raw), { type: "array" });
  const decoder = new TextDecoder(), encoder = new TextEncoder();
  const frozen = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>';
  for (let i = 1; i <= book.SheetNames.length; i++) {
    const part = xlsx.CFB.find(archive, "/xl/worksheets/sheet" + i + ".xml");
    const xml = decoder.decode(part.content).replace('<sheetView workbookViewId="0"/>',
      '<sheetView workbookViewId="0">' + frozen + '</sheetView>');
    part.content = encoder.encode(xml);
    part.size = part.content.length;
  }
  return new Blob([xlsx.CFB.write(archive, { type: "array", fileType: "zip", compression: true })], { type: mime });
}
