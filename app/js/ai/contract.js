export const AI_REPORT_PATH = "/api/ai-report";
export const MAP_IMAGE_LIMIT = 1_200_000;
export const AI_MODULES = Object.freeze({
  rcn: { label: "Rynek transakcyjny", search: "rynek nieruchomości inwestycje komunikacja" },
  dzialki: { label: "Działka i otoczenie", search: "planowanie przestrzenne inwestycje infrastruktura" },
  gminy: { label: "Porównanie gmin", search: "gmina inwestycje demografia rozwój lokalny" },
});
export const AI_SECTIONS = Object.freeze({
  map: "Obserwacje z mapy",
  analysis: "Interpretacja wyników",
  web: "Bieżące informacje",
  limitations: "Ograniczenia analizy",
});

function boundedText(value, max) {
  return typeof value === "string" && value.trim() && value.length <= max;
}

export function validAiInput(input) {
  if (!input || !Object.hasOwn(AI_MODULES, input.module) || typeof input.demo !== "boolean"
    || !boundedText(input.location, 240) || !canExportAiText(input.location) || !boundedText(input.searchArea, 160)
    || !/^[\p{L}\p{M}\p{N} .(),’'–-]+$/u.test(input.searchArea)
    || !boundedText(input.mapNote, 700)
    || !Array.isArray(input.facts) || !input.facts.length || input.facts.length > 16
    || !input.facts.every((fact) => boundedText(fact, 320))) return false;
  if (!input.map) return input.module === "gminy";
  return boundedText(input.map.data, MAP_IMAGE_LIMIT)
    && (input.map.mime === "image/jpeg" && input.map.data.startsWith("/9j/")
      || input.map.mime === "image/png" && input.map.data.startsWith("iVBORw0KGgo"))
    && input.map.data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(input.map.data);
}

export function canExportAiText(text) {
  return boundedText(text, 5500)
    && !/(?:https?:|www\.|\b[\p{L}\d-]+\.(?:pl|com|org|net|gov|eu|info)\b|\[\d+(?:\s*[,–-]\s*\d+)*\]|^\s*(?:#{1,6}\s*)?(?:źródła|bibliografia|przypisy|linki)\s*(?::|$))/imu.test(text);
}

export function aiDraftText(sections) {
  if (!sections || Object.keys(sections).length !== Object.keys(AI_SECTIONS).length) return null;
  const paragraphs = Object.entries(AI_SECTIONS).map(([key, title]) => {
    const value = sections[key];
    return boundedText(value, 1200) && canExportAiText(value) ? title + "\n" + value.trim() : null;
  });
  return paragraphs.every(Boolean) ? paragraphs.join("\n\n") : null;
}
