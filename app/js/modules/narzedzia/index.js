import { addDashboardIcon } from "../../dashboard-icons.js";
import { createToolsStore } from "./store.js";

const storageSlot = "centrum-narzedzia-kod";
let unlocked = false;

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function pinDigest(crypto, salt, code) {
  const bytes = new TextEncoder().encode(salt + ":" + code);
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

function mountTools(container) {
  const document = container.ownerDocument;
  const browser = document.defaultView;
  const store = createToolsStore(browser.indexedDB);
  let disposed = false;
  let opening = 0;
  let downloadUrl = null;
  let tools = [];

  function add(parent, tag, text = "", className = "") {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  function button(parent, text, icon, variant = "secondary") {
    const node = add(parent, "button", text, variant + " dashboard-action");
    node.type = "button";
    if (icon) addDashboardIcon(node, icon);
    return node;
  }

  function field(parent, name, type, id) {
    const label = add(parent, "label", name);
    const input = add(label, "input");
    input.type = type;
    input.id = id;
    return input;
  }

  const root = add(container, "section", "", "tools-module");
  const header = add(root, "header", "", "dashboard-heading");
  add(header, "h2", "Narzędzia");
  const lock = button(header, "Zablokuj", "lock");
  const gate = add(root, "section", "", "dashboard-card tools-gate");
  const gateTitle = add(gate, "h3", "Kod dostępu");
  const pinForm = add(gate, "form");
  const pin = field(pinForm, "Kod (4–8 cyfr)", "password", "tools-pin");
  const confirmPin = field(pinForm, "Powtórz kod", "password", "tools-pin-confirm");
  for (const input of [pin, confirmPin]) {
    input.inputMode = "numeric";
    input.pattern = "[0-9]{4,8}";
    input.maxLength = 8;
  }
  pin.required = true;
  const unlock = button(pinForm, "Otwórz", "lock", "primary");
  unlock.type = "submit";
  const pinStatus = add(gate, "p");
  pinStatus.setAttribute("role", "status");
  add(gate, "p", "Kod i narzędzia są zapisane w tej przeglądarce.", "tools-detail");

  const layout = add(root, "div", "", "dashboard-layout tools-layout");
  const sidebar = add(layout, "aside", "", "dashboard-card dashboard-sidebar");
  add(sidebar, "h3", "Moje narzędzia");
  const showForm = button(sidebar, "Dodaj narzędzie", "add", "primary");
  showForm.setAttribute("aria-expanded", "false");
  const form = add(sidebar, "form", "", "tools-add");
  form.id = "tools-add-form";
  form.hidden = true;
  showForm.setAttribute("aria-controls", form.id);
  const name = field(form, "Nazwa narzędzia", "text", "tools-name");
  name.required = true;
  name.maxLength = 80;
  const kind = add(add(form, "label", "Typ narzędzia"), "select");
  kind.id = "tools-kind";
  add(kind, "option", "Plik HTML").value = "html";
  add(kind, "option", "Link do aplikacji").value = "url";
  const file = field(form, "Wybierz plik HTML", "file", "tools-file");
  file.accept = ".html,.htm,text/html";
  const address = field(form, "Adres aplikacji", "url", "tools-address");
  address.placeholder = "https://";
  const save = button(form, "Zapisz narzędzie", "check", "primary");
  save.type = "submit";
  const status = add(sidebar, "p");
  status.setAttribute("role", "status");
  const list = add(sidebar, "ul", "", "tools-list");
  const viewer = add(layout, "section", "", "dashboard-card tools-viewer");

  function clearViewer() {
    opening += 1;
    if (downloadUrl) browser.URL.revokeObjectURL(downloadUrl);
    downloadUrl = null;
    viewer.replaceChildren();
    add(viewer, "h3", "Podgląd narzędzia");
    add(viewer, "p", "Wybierz plik HTML z listy, aby go uruchomić.", "tools-detail");
  }

  async function displayTool(tool) {
    clearViewer();
    const currentOpening = opening;
    try {
      const text = await tool.file.text();
      if (disposed || !unlocked || currentOpening !== opening) return;
      viewer.replaceChildren();
      const actions = add(viewer, "header", "", "tools-viewer-header");
      add(actions, "h3", tool.name);
      const download = add(actions, "a", "Pobierz HTML", "dashboard-action");
      downloadUrl = browser.URL.createObjectURL(tool.file);
      download.href = downloadUrl;
      download.download = tool.file.name;
      const frame = add(viewer, "iframe");
      frame.title = tool.name;
      frame.setAttribute("sandbox", "allow-scripts allow-forms allow-downloads allow-modals");
      frame.referrerPolicy = "no-referrer";
      frame.srcdoc = text;
    } catch {
      if (!disposed && currentOpening === opening) status.textContent = "Nie udało się otworzyć pliku HTML.";
    }
  }

  function renderList() {
    list.replaceChildren();
    if (!tools.length) add(list, "li", "Brak zapisanych narzędzi.", "tools-detail");
    for (const tool of tools) {
      const item = add(list, "li");
      if (tool.kind === "url") {
        const link = add(item, "a", tool.name);
        link.href = tool.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else {
        button(item, tool.name).addEventListener("click", () => displayTool(tool));
      }
      const remove = button(item, "Usuń", "remove");
      remove.setAttribute("aria-label", "Usuń " + tool.name);
      remove.addEventListener("click", async () => {
        if (!browser.confirm("Usunąć „" + tool.name + "” z listy narzędzi?")) return;
        remove.disabled = true;
        try {
          await store.remove(tool.id);
          if (disposed || !unlocked) return;
          tools = tools.filter(item => item.id !== tool.id);
          clearViewer();
          renderList();
          status.textContent = "Usunięto narzędzie.";
        } catch {
          if (!disposed) status.textContent = "Nie udało się usunąć narzędzia.";
          remove.disabled = false;
        }
      });
    }
  }

  async function showUnlocked() {
    gate.hidden = true;
    layout.hidden = lock.hidden = false;
    clearViewer();
    status.textContent = "Wczytywanie zapisanych narzędzi…";
    try {
      const saved = await store.list();
      if (disposed || !unlocked) return;
      tools = saved.sort((a, b) => a.name.localeCompare(b.name, "pl"));
      renderList();
      status.textContent = "";
    } catch {
      if (!disposed && unlocked) status.textContent = "Przeglądarka nie udostępniła lokalnej pamięci narzędzi.";
    }
  }

  function showLocked() {
    gate.hidden = false;
    layout.hidden = lock.hidden = true;
    list.replaceChildren();
    tools = [];
    clearViewer();
    try {
      const setting = browser.localStorage.getItem(storageSlot) === null;
      gateTitle.textContent = setting ? "Ustaw kod dostępu" : "Wpisz kod dostępu";
      confirmPin.parentElement.hidden = !setting;
      confirmPin.disabled = !setting;
      confirmPin.required = setting;
      pin.autocomplete = setting ? "new-password" : "current-password";
      unlock.textContent = setting ? "Zapisz i otwórz" : "Otwórz";
      unlock.disabled = false;
    } catch {
      unlock.disabled = true;
      pinStatus.textContent = "Przeglądarka nie udostępniła pamięci kodu.";
    }
  }

  lock.addEventListener("click", () => {
    unlocked = false;
    showLocked();
    pin.focus();
  });
  pinForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (unlock.disabled || !/^[0-9]{4,8}$/.test(pin.value)) return;
    unlock.disabled = true;
    pinStatus.textContent = "";
    try {
      const saved = JSON.parse(browser.localStorage.getItem(storageSlot));
      if (!saved && pin.value !== confirmPin.value) {
        pinStatus.textContent = "Wpisane kody się różnią.";
        return;
      }
      const salt = saved?.salt ?? hex(browser.crypto.getRandomValues(new Uint8Array(16)));
      const digest = await pinDigest(browser.crypto, salt, pin.value);
      if (disposed) return;
      if (saved && saved.digest !== digest) {
        pinStatus.textContent = "Nieprawidłowy kod.";
        return;
      }
      if (!saved) browser.localStorage.setItem(storageSlot, JSON.stringify({ salt, digest }));
      pinForm.reset();
      unlocked = true;
      void showUnlocked();
    } catch {
      if (!disposed) pinStatus.textContent = "Nie udało się sprawdzić kodu w tej przeglądarce.";
    } finally {
      unlock.disabled = false;
    }
  });

  function updateKind() {
    const html = kind.value !== "url";
    file.parentElement.hidden = !html;
    file.disabled = !html;
    file.required = html;
    address.parentElement.hidden = html;
    address.disabled = html;
    address.required = !html;
  }

  kind.addEventListener("change", updateKind);
  file.addEventListener("change", () => {
    if (!name.value && file.files[0]) name.value = file.files[0].name.replace(/\.html?$/i, "").slice(0, name.maxLength);
  });
  showForm.addEventListener("click", () => {
    form.hidden = !form.hidden;
    showForm.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) name.focus();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!unlocked || save.disabled) return;
    const label = name.value.trim();
    if (!label) {
      status.textContent = "Wpisz nazwę narzędzia.";
      name.focus();
      return;
    }
    const tool = { id: browser.crypto.randomUUID(), kind: kind.value, name: label };
    if (tool.kind === "url") {
      const url = URL.canParse(address.value) ? new URL(address.value) : null;
      if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) {
        status.textContent = "Podaj adres HTTPS lub HTTP.";
        return;
      }
      tool.url = url.href;
    } else {
      tool.file = file.files[0];
      if (!tool.file?.size || !/\.html?$/i.test(tool.file.name)) {
        status.textContent = "Wybierz plik HTML.";
        return;
      }
    }
    save.disabled = true;
    try {
      await store.save(tool);
      if (disposed || !unlocked) return;
      tools = [...tools, tool].sort((a, b) => a.name.localeCompare(b.name, "pl"));
      renderList();
      form.reset();
      form.hidden = true;
      updateKind();
      showForm.setAttribute("aria-expanded", "false");
      status.textContent = "Zapisano „" + tool.name + "”.";
      showForm.focus();
    } catch {
      if (!disposed) status.textContent = "Nie udało się zapisać narzędzia w pamięci przeglądarki.";
    } finally {
      save.disabled = false;
    }
  });

  updateKind();
  if (unlocked) void showUnlocked();
  else showLocked();
  return () => {
    disposed = true;
    clearViewer();
    store.close();
  };
}

export const toolsModule = Object.freeze({
  id: "narzedzia",
  label: "Narzędzia",
  description: "Lokalna biblioteka plików HTML i linków do aplikacji.",
  backend: null,
  mount: mountTools,
});
