// Gdy hosting nie odda jednego z plików, aplikacja się nie uruchomi i strona zostaje pusta.
// Ten skrypt nie zależy od żadnego innego pliku i w takiej sytuacji wczytuje stronę ponownie.
(() => {
  const KEY = "centrum:ponowne-wczytanie";
  const MAX_ATTEMPTS = 3;
  const STALL_MS = 10_000;

  // Menu powstaje dopiero po wczytaniu wszystkich plików aplikacji.
  const started = () => document.getElementById("module-nav")?.childElementCount > 0;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let loaded = -1;
  let lastProgress = Date.now();
  let retrying = false;

  function showMessage() {
    const text = document.createElement("p");
    text.setAttribute("role", "alert");
    text.textContent = "Nie udało się wczytać aplikacji, bo serwer nie odpowiada. ";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Wczytaj ponownie";
    button.addEventListener("click", () => {
      try { sessionStorage.removeItem(KEY); } catch { /* Bez pamięci karty nie ma licznika. */ }
      location.reload();
    });
    document.getElementById("module-view")?.replaceChildren(text, button);
  }

  // Licznik w pamięci karty nie pozwala wczytywać strony bez końca.
  function countAttempt() {
    try {
      const attempt = Number(sessionStorage.getItem(KEY)) + 1;
      if (attempt > MAX_ATTEMPTS) return false;
      sessionStorage.setItem(KEY, String(attempt));
      return true;
    } catch { return false; }
  }

  async function retry() {
    if (retrying) return;
    retrying = true;
    clearInterval(timer);
    while (countAttempt()) {
      await wait(1000);
      try {
        // Najpierw sprawdzamy, czy serwer odpowiada, żeby nie trafić na jego stronę błędu.
        const response = await fetch(location.pathname + location.search, { cache: "no-store", signal: AbortSignal.timeout(STALL_MS) });
        if (response.ok) return location.reload();
      } catch { /* Kolejna próba. */ }
    }
    if (!started()) showMessage();
  }

  const timer = setInterval(() => {
    if (started()) {
      clearInterval(timer);
      try { sessionStorage.removeItem(KEY); } catch { /* Bez pamięci karty nie ma licznika. */ }
      return;
    }
    // Przy wolnym łączu pliki wciąż przybywają, więc liczy się czas od ostatniego z nich.
    const count = performance.getEntriesByType("resource").length;
    if (count !== loaded) {
      loaded = count;
      lastProgress = Date.now();
    } else if (Date.now() - lastProgress >= STALL_MS) void retry();
  }, 1000);

  window.addEventListener("error", ({ target }) => {
    if (["SCRIPT", "LINK"].includes(target?.tagName) && !started()) void retry();
  }, true);
})();
