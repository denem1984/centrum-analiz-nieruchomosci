import { addDashboardIcon } from "../../dashboard-icons.js";
import { createToolsStore } from "./store.js";
import { openHtmlTool, openLinkedTool, toolLink } from "./window.js";
import { PUBLISHED_TOOLS } from "./published.js";

export const TOOLS_ENTRY_CODE = "489022";
let unlocked = false;

function mountTools(container) {
  const document = container.ownerDocument;
  const browser = document.defaultView;
  const store = createToolsStore(browser.indexedDB);
  let disposed = false;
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
  add(gate, "h3", "Wpisz kod dostępu");
  const pinForm = add(gate, "form");
  const pin = field(pinForm, "Kod do Narzędzi", "password", "tools-pin");
  pin.inputMode = "numeric";
  pin.autocomplete = "off";
  pin.required = true;
  const unlock = button(pinForm, "Otwórz", "lock", "primary");
  unlock.type = "submit";
  const pinStatus = add(gate, "p");
  pinStatus.setAttribute("role", "status");
  add(gate, "p", "Twoje narzędzia są zapisane w tej przeglądarce.", "tools-detail");

  const sidebar = add(root, "section", "", "dashboard-card tools-library");
  add(sidebar, "h3", "Wspólne narzędzia");
  add(sidebar, "p", "Wybierz nazwę, aby otworzyć narzędzie w osobnym oknie.", "tools-detail");
  const published = add(sidebar, "ul", "", "tools-list tools-published");
  for (const tool of PUBLISHED_TOOLS) addLink(add(published, "li"), tool);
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
  const address = field(form, "Link do aplikacji", "url", "tools-address");
  address.placeholder = "https://";
  address.required = true;
  const save = button(form, "Zapisz narzędzie", "check", "primary");
  save.type = "submit";
  const status = add(sidebar, "p");
  status.setAttribute("role", "status");
  const list = add(sidebar, "ul", "", "tools-list");
  list.id = "tools-local-list";

  function addLink(parent, tool) {
    const href = toolLink(tool.url);
    if (!href) {
      add(parent, "span", tool.name + " · nieprawidłowy adres", "tools-detail");
      return;
    }
    const link = add(parent, "a", tool.name);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", event => openLinkedTool(browser, event, link.href));
  }

  function renderList() {
    list.replaceChildren();
    if (!tools.length) add(list, "li", "Brak zapisanych narzędzi.", "tools-detail");
    for (const tool of tools) {
      const item = add(list, "li");
      if (tool.kind === "url") {
        addLink(item, tool);
      } else {
        button(item, tool.name, "external").addEventListener("click", () => openHtmlTool(browser, tool, status));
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
    sidebar.hidden = lock.hidden = false;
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
    sidebar.hidden = lock.hidden = true;
    list.replaceChildren();
    tools = [];
    pinStatus.textContent = "";
  }

  lock.addEventListener("click", () => {
    unlocked = false;
    showLocked();
    pin.focus();
  });
  pinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (pin.value.trim() !== TOOLS_ENTRY_CODE) {
      pinStatus.textContent = "Nieprawidłowy kod.";
      pin.select();
      return;
    }
    pinForm.reset();
    unlocked = true;
    void showUnlocked();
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
    const url = toolLink(address.value);
    if (!url) {
      status.textContent = "Podaj adres HTTPS lub HTTP.";
      return;
    }
    const tool = { id: browser.crypto.randomUUID(), kind: "url", name: label, url };
    save.disabled = true;
    try {
      await store.save(tool);
      if (disposed || !unlocked) return;
      tools = [...tools, tool].sort((a, b) => a.name.localeCompare(b.name, "pl"));
      renderList();
      form.reset();
      form.hidden = true;
      showForm.setAttribute("aria-expanded", "false");
      status.textContent = "Zapisano „" + tool.name + "”.";
      showForm.focus();
    } catch {
      if (!disposed) status.textContent = "Nie udało się zapisać narzędzia w pamięci przeglądarki.";
    } finally {
      save.disabled = false;
    }
  });

  if (unlocked) void showUnlocked();
  else showLocked();
  return () => {
    disposed = true;
    store.close();
  };
}

export const toolsModule = Object.freeze({
  id: "narzedzia",
  label: "Narzędzia",
  description: "Wspólna lista narzędzi i lokalnie dodawane linki.",
  backend: null,
  mount: mountTools,
});
