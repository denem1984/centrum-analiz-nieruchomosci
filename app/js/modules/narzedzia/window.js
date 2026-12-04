const windowFeatures = "popup,width=1200,height=850";

export function toolLink(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
}

export function openLinkedTool(browser, event, url) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const href = toolLink(url);
  if (href) browser.open(href, "_blank", windowFeatures + ",noopener,noreferrer");
}

export async function openHtmlTool(browser, tool, status) {
  const popup = browser.open("about:blank", "_blank", windowFeatures);
  if (!popup) {
    status.textContent = "Przeglądarka zablokowała nowe okno. Zezwól na wyskakujące okna i otwórz narzędzie ponownie.";
    return;
  }
  status.textContent = "";
  popup.opener = null;
  const document = popup.document;
  document.documentElement.lang = "pl";
  document.title = tool.name;
  const viewport = document.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  const style = document.createElement("style");
  style.textContent = `
    body { margin: 0; min-height: 100dvh; display: grid; grid-template-rows: auto 1fr;
      font: 14px system-ui, sans-serif; color: #172f39; background: #f4f7f8; }
    header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: .5rem 1rem; padding: .65rem 1rem; border-bottom: 1px solid #d5e0e5; }
    h1 { margin: 0; font-size: 1rem; }
    a { color: #084b5b; }
    iframe { display: block; width: 100%; height: 100%; min-height: 0; border: 0; background: #fff; }
    p { margin: 1rem; }
  `;
  document.head.append(viewport, style);

  const header = document.createElement("header");
  const title = document.createElement("h1");
  title.textContent = tool.name;
  const download = document.createElement("a");
  download.textContent = "Pobierz HTML";
  download.href = popup.URL.createObjectURL(tool.file);
  download.download = tool.file.name;
  header.append(title, download);
  const loading = document.createElement("p");
  loading.setAttribute("role", "status");
  loading.textContent = "Otwieranie narzędzia…";
  document.body.append(header, loading);

  try {
    const text = await tool.file.text();
    if (popup.closed) return;
    const frame = document.createElement("iframe");
    frame.title = tool.name;
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-downloads allow-modals");
    frame.referrerPolicy = "no-referrer";
    frame.srcdoc = text;
    loading.replaceWith(frame);
  } catch {
    if (!popup.closed) loading.textContent = "Nie udało się otworzyć pliku HTML.";
  }
}
