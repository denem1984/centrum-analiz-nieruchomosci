import { AI_MODULES, AI_REPORT_PATH, canExportAiText, validAiInput } from "./contract.js";
import { captureAiView } from "./map-view.js";

const checkedDate = new Intl.DateTimeFormat("pl", { dateStyle: "medium", timeStyle: "short" });
const demoLabel = "Tekst przykładowy. Usługi Gemini i wyszukiwania nie zostały wywołane.";
const prerequisites = {
  rcn: "Najpierw wyszukaj transakcje RCN.",
  dzialki: "Wybierz działkę i poczekaj na mapę.",
  gminy: "Najpierw oblicz podobieństwo gmin. Widok możesz zapisać w Start.",
};

export function mountAiReport(container, { module, demo, readContext, lifetime, word = false, ready }) {
  const document = container.ownerDocument;
  const section = document.createElement("details");
  section.className = "ai-report";
  section.dataset.aiReport = module;
  container.append(section);
  function add(tag, text, parent = section) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    parent.append(element);
    return element;
  }
  add("summary", "Raport Gemini");
  add("p", demo ? "Tryb demonstracyjny. Raport zawiera tekst przykładowy."
    : "Po kliknięciu aplikacja przekaże dostawcy AI zakres analizy i obraz mapy. Sprawdź i popraw szkic przed eksportem.");
  const unavailable = add("p", prerequisites[module]);
  const generate = add("button", "Przygotuj szkic Gemini");
  generate.type = "button";
  const status = add("p");
  status.setAttribute("role", "status");
  const editor = add("label", "Szkic do sprawdzenia");
  const text = add("textarea", "", editor);
  text.rows = 12;
  text.maxLength = 5500;
  const action = add("label", "");
  const approve = add("input", "", action);
  approve.type = "checkbox";
  add("span", word ? "Dołącz sprawdzony tekst do raportu Word" : "Tekst sprawdzony i gotowy do pobrania", action);
  const download = word ? null : add("button", "Pobierz raport PDF");
  if (download) download.type = "button";

  let request;
  let result;
  let exporting = false;
  const refresh = () => {
    const valid = Boolean(result && canExportAiText(text.value));
    unavailable.hidden = !ready || Boolean(ready());
    generate.disabled = Boolean(request) || !unavailable.hidden;
    editor.hidden = action.hidden = !result;
    approve.disabled = !valid;
    if (download) {
      download.hidden = !result;
      download.disabled = !valid || !approve.checked || exporting;
    }
  };
  function invalidate() {
    if (request || result) status.textContent = "Zmieniono zakres analizy. Przygotuj aktualny szkic.";
    request?.abort();
    request = result = undefined;
    text.value = "";
    approve.checked = false;
    refresh();
  }
  lifetime?.addEventListener("abort", () => request?.abort(), { once: true });
  text.addEventListener("input", () => {
    approve.checked = false;
    status.textContent = canExportAiText(text.value) ? "Sprawdź tekst po edycji." : "Raport wymaga tekstu bez linków i przypisów.";
    refresh();
  });
  approve.addEventListener("change", refresh);
  function approved() {
    if (approve.checked && result && canExportAiText(text.value)) {
      return {
        title: "Uzupełnienie analityczne Gemini",
        lines: [result.location, result.demo ? demoLabel : "Sprawdzenie internetu · " + checkedDate.format(new Date(result.researchedAt)),
          ...text.value.trim().split(/\r?\n+/).map((line) => line.trim()).filter(Boolean)],
      };
    }
    return null;
  }
  download?.addEventListener("click", async () => {
    const report = approved();
    if (!report || exporting) return;
    exporting = true;
    refresh();
    const expected = result;
    const expectedText = text.value;
    try {
      const { downloadAiPdf } = await import("./report-pdf.js");
      await downloadAiPdf(AI_MODULES[module].label, report, module, lifetime, () => (
        result === expected && text.value === expectedText && approve.checked
      ));
    } catch {
      if (result === expected && !lifetime.aborted) status.textContent = "Nie udało się przygotować PDF. Spróbuj ponownie.";
    } finally {
      exporting = false;
      refresh();
    }
  });
  generate.addEventListener("click", async () => {
    if (request) return;
    result = undefined;
    approve.checked = false;
    const controller = new AbortController();
    request = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(65_000)]);
    refresh();
    status.textContent = "Przygotowywanie widoku i danych do raportu…";
    try {
      const { mapNode, mapView, location, searchArea, facts, mapNote } = readContext();
      const view = mapNode ? await captureAiView(mapNode, signal, mapNote) : mapView ?? { mapNote };
      const input = { module, demo, location, searchArea, facts, ...view };
      if (!validAiInput(input)) throw new Error("Sprawdź lokalizację, wyniki i widok mapy.");
      status.textContent = demo ? "Przygotowywanie tekstu przykładowego…" : "Przygotowywanie analizy mapy i internetu…";
      const response = await globalThis.fetch(AI_REPORT_PATH, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
      });
      if (!response.headers.get("Content-Type")?.includes("application/json")) {
        throw new Error("Usługa Gemini jest niedostępna w tym uruchomieniu aplikacji.");
      }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (!canExportAiText(payload.text)
        || typeof payload.demo !== "boolean" || (!payload.demo && !Number.isFinite(Date.parse(payload.researchedAt)))) {
        throw new Error("Usługa zwróciła niekompletny raport.");
      }
      signal.throwIfAborted();
      result = { ...payload, location };
      text.value = payload.text;
      status.textContent = payload.demo ? demoLabel : "Sprawdzenie internetu · " + checkedDate.format(new Date(payload.researchedAt)) + ". Szkic jest gotowy do sprawdzenia.";
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.name === "TimeoutError"
        ? "Przekroczono czas oczekiwania na raport." : error.message || "Nie udało się przygotować raportu.";
    } finally {
      if (request === controller) {
        request = undefined;
        refresh();
      }
    }
  });
  refresh();
  return { approved, invalidate, refresh };
}
