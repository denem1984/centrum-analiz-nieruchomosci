# RAPORT dla kierownika

1. **Status — WYKONANE.** Oba etapy gotowe do lokalnego odbioru.
2. **Rewizje.** Centrum, `feat/raport-laczny-czytelnosc` od `2a0e9de` z [PR #83](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/83). [Gałąź i rewizja końcowa](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/feat/pdf-dane-lokalu...feat/raport-laczny-czytelnosc).
3. **Zmiany.** Układ i generator PDF w `app/js/modules/raport/`, style w `app/css/modules/raport.css`, przechowywanie wyników i ich pola w `app/js/location/` oraz w modułach Gminy i Podobne. Zmiany w dwóch scenariuszach Edge, teście DOM i testach magazynu. Statystyki plików są w PR.
4. **Kryteria.** Podgląd i PDF pokazują wyłącznie wyniki bieżącej lokalizacji, z tabelami i statusami. PDF fikcyjnej pełnej analizy objął sześć sekcji na trzech stronach. PDF po samej weryfikacji objął jedną sekcję na jednej stronie. Tekst i położenie znaków sprawdzono w obu PDF. Obejrzano każdą stronę obu plików oraz podgląd mobilny.
5. **Komendy.** `node --test --test-concurrency=2 scripts/*.test.mjs tests/*.test.mjs` → 231/231. `node scripts/combined-report-smoke.mjs --headed --browser "<Edge>" --task raport-laczny-czytelnosc` i `node scripts/start-browser-smoke.mjs --headed --browser "<Edge>" --dashboard-layout` → PASS. Lokalny podgląd i sprawdzone zasoby HTTP 200. Render `pdftoppm -r 100 -png` i odczyt przez pdfplumber.
6. **Założenia.** [FAKT] Wykonane wyszukiwanie bez wyników jest informacją do raportu. Raport używa wyników zapisanych w pamięci, więc tworzenie wykresów nie wysyła żądań. Próby Edge korzystały z fikstur.
7. **Zakazane obszary.** NIE.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano. Oba skany kod 0.
9. **Otwarte kwestie.** Odbiór właściciela na jego danych.
10. **Odbiór ręczny.** [Podgląd](http://127.0.0.1:8136/#/start). Ustal miejscowość, wykonaj tylko analizę Ofert i otwórz Raport. W PDF sprawdź tabelę, wykres i brak sekcji RCN. Wróć do RCN, wykonaj wyszukiwanie i powtórz eksport. Sprawdź, czy sekcja RCN dołączyła.
11. **Następny krok.** Recenzja #83, następnie gałęzi układu raportu. Osobna decyzja po odbiorze.
