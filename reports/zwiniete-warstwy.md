# Domyślnie zwinięte grupy warstw Analizy działki

- **Status** — gotowe do lokalnego odbioru na gałęzi `fix/zwiniete-grupy-warstw`, baza `86d509a`.
- **Zmiana** — Podkłady mapowe i EGiB zaczynają zwinięte, tak samo jak planowanie, inwestycje, infrastruktura, profil terenu oraz wygląd i narzędzia. Ręczne rozwinięcie grup jest nadal zapamiętywane przy powrocie do modułu w tej samej sesji.
- **[FAKT] Testy** — 248/248 w Node, w tym start aplikacji z atrapą DOM, domyślne zwinięcie i zachowanie ustawienia po zmianie modułu. Edge z oknem i atrapami usług przeszedł 13 sprawdzeń. Na obejrzanym zrzucie wszystkie siedem nagłówków pozostaje zwiniętych, gdy mapa wyświetla działkę z warstwy EGiB.
- **Podgląd** — `node scripts/serve.mjs --port 8145 --csp-report-only`. Wejdź w Analizę działki i rozwiń Podkłady lub EGiB. Przełącz moduł i wróć, aby sprawdzić, czy ręcznie rozwinięta grupa pozostała otwarta.
- **Test Edge** — `node scripts/browser-smoke.mjs --headed --thematic-layers --offline-thematic --task zwiniete-grupy-warstw`. Zrzuty są w ignorowanym katalogu wyników.
- **Zakres operacji** — publiczny nagłówek CSP odczytano na Renderze. Zmienione zasoby lokalne zwróciły HTTP 200. Zakres zmian ograniczono do Centrum. Bez wdrażania.
