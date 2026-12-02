# MPZP w popupie zaznaczonej działki

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Etap gotowy do odbioru.
2. **Repozytorium i rewizja.** Centrum, `fix/popup-mpzp-zaznaczonej-dzialki`, baza `ce8f408`. Końcowa rewizja widnieje w PR.
3. **Zmiany.** Obsługa kliknięcia obrysu w `egib-layers.js`, kolejność treści w `planning-popup.js`, aktualizacja scenariusza Edge, testów i dokumentacji. Statystyki plików są w PR.
4. **Kryteria.** W Edge na danych rzeczywistych pierwszy lewy klik we wcześniej wyszukany i zaznaczony obrys otworzył Plan miejscowy z uchwałą i dwoma przeznaczeniami. Obie strefy były widoczne bez przewijania popupu przy rozmiarze 1400 × 940. Zaznaczenie pozostało na mapie.
5. **Komendy.** `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 226/226, w tym start z atrapą DOM. Scenariusz z danymi rzeczywistymi uruchomiono lokalnym skryptem `node .local/test-popup.mjs` i obejrzano zapisany zrzut. Scenariusz z fiksturami `node scripts/browser-smoke.mjs --headed --planning-presentation --task mpzp-popup` przeszedł 16/16 w Edge, w tym lewy klik w zaznaczony obrys, PPM i PDF. Pierwszy odczyt rozmiaru popupu w małym oknie nastąpił podczas animacji Leaflet, więc scenariusz czeka na położenie w granicach mapy.
6. **[FAKT]** W rewizji bazowej Leaflet przechwytywał kliknięcie zaznaczonego obrysu przez przypisany mu popup EGiB. Teraz kliknięcie otwiera wspólny popup. Używa znanego ID działki i współrzędnych kliknięcia. Przy włączonym MPZP korzysta z istniejących adresów i parametrów opisanych w [raporcie PR #72](mpzp-zrodla-gminne.md).
7. **Zakazane obszary — NIE.** Zmiany w Centrum oraz publiczne odczyty GET w lokalnej próbie.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano.
9. **Otwarte kwestie.** W małym oknie dalsza część popupu może wymagać przewinięcia. Sekcja planu korzysta z przełącznika warstwy MPZP.
10. **Test właściciela.** W Start wybierz działkę. W Analizie działki włącz „MPZP – plany miejscowe” i kliknij lewym przyciskiem zaznaczenie. W popupie odczytaj uchwałę i obie strefy. Sprawdź, czy obrys pozostał zaznaczony.
11. **Następny krok.** Odbiór lokalny właściciela.
