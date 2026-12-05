# Klawiatura i długie popupy przy 200% i 400%

| Środowisko | Zakres | Wynik |
|---|---|---|
| Render, Edge 200%, 766 × 443 px obszaru strony | Analiza działki, RCN, Rozkład nieruchomości podobnych z długimi danymi fikcyjnymi | Klawiatura nie otwierała badanego popupu w żadnym z trzech przebiegów, a po otwarciu kliknięciem fokus pozostawał poza treścią. |
| Render, Edge 400%, 383 × 221 px | Te same trzy moduły | Obejrzano długie popupy we wszystkich modułach. Dwa pomiary przerwał zapis pierwszego zrzutu, więc cały przebieg klawiaturą na Renderze przy 400% pozostaje częściowy. Dodatkowe uruchomienie zatrzymał licznik odczytów strony. |
| Lokalnie, Edge 200% | Enter, fokus treści, Page Down i End, Tab oraz Esc | Potwierdzono klawiaturę, przewinięcie do końca i oddanie fokusu we wszystkich trzech modułach. W Działkach pomiar jeszcze wykrył krótkie przemieszczenie okna po doładowaniu treści. Po poprawce to przejście obejmuje test jednostkowy zdarzenia Leaflet `contentupdate`. |
| Lokalny komponent Leaflet, Edge 400% | Środek mapy i dwa przeciwległe narożniki | 3/3. Fokus trafia do treści, Page Down i End przewijają do ostatniej linii i przycisku, popup mieści się na mapie, Escape zamyka. Obejrzano zrzut przy ostatnim przycisku. |

Zoom ustawiono w Edge lub we wstępnych preferencjach nowego profilu. Pomiar sprawdzał rzeczywiste `devicePixelRatio` względem 100% oraz skalę `visualViewport` równą 1. Dane i obrazy bazowe w próbach były fikcyjne. Render udostępniał produkcyjny HTML, CSS i JS.

## Raport dla kierownika

1. **Stan** — poprawka lokalna, oczekuje na odbiór. Główna nawigacja aplikacji i test na fizycznym telefonie pozostają poza tym pomiarem popupów.
2. **Rewizja** — Centrum, baza `e472575`, gałąź `fix/klawiatura-popupow-mapowych`. [Zmiany](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/klawiatura-popupow-mapowych)
3. **Zmiana** — wspólny fokus i klawisze przewijania popupu, dopasowanie po aktualizacji treści, wejścia klawiaturowe w trzech modułach.
4. **Kontrole** — 250 testów Node, w tym start aplikacji z atrapą DOM i nowy test fokusu oraz dopasowania popupu. Test izolowanego komponentu w Edge przy 400% zaliczył trzy pozycje.
5. **Powtórka** — `node scripts/keyboard-popup-smoke.mjs "<Edge>" 2` albo argument `4` dla natywnej skali Edge. Test komponentu to `node scripts/popup-stress-smoke.mjs "<Edge>" 4`.
6. **[NIEZWERYFIKOWANE]** Pełny przebieg wszystkich modułów przy 400% na Renderze. Test lokalnego komponentu dotyczy wspólnej obsługi popupu.
7. **Zakres operacji** — odczyty publicznego frontu po GET. Brak wdrożenia i zmian ustawień. Publiczny dokument miał CSP Report-Only bez nagłówka egzekwującego politykę.
8. **Dane** — fikcyjne transakcje, dane planu i adres. Sekretów nie odczytano ani nie zapisano.
9. **Dowody lokalne** — JSON i obejrzane zrzuty w `.local-results/`. Podgląd lokalny ma CSP Report-Only.
10. **Test ręczny** — w Edge ustaw 200% lub 400%. W Analizie działki przejdź Tabem do mapy i naciśnij Enter. W RCN przejdź do adresu wybranej transakcji, a w Podobnych do punktu analizowanej nieruchomości. Po otwarciu użyj Page Down, End, Tab do zamknięcia albo Escape.
11. **Dalszy krok** — odbiór właściciela. [Podgląd lokalny](http://127.0.0.1:8153/#/start)
