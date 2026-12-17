# Mapa własności i legenda w PDF

1. **Stan:** poprawka lokalna do odbioru. Automatyczny eksport rastra WroSIP wymaga dostępnego dla przeglądarki źródła obrazu lub geometrii z grupami rejestrowymi.
2. **Kod:** poprawka na bazie wdrożonej rewizji `f3e78eb` (#110). [Gałąź i diff](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/mapa-wlasnosci-w-pdf).
3. **Zakres:** zapis obrazu mapy, wykrywanie obecności warstwy własności, skład PDF, formularz plików, testy i dokumentacja.
4. **Przyczyna:** [FAKT] na opublikowanej wersji zapis z WroSIP zwrócił same obrysy. Kod wykluczał powiatowe kafelki WMS z płótna eksportu i usuwał odpowiadającą im legendę. Legenda Centrum odpowiada krajowej warstwie wektorowej. [Wyniki sprawdzenia źródeł](dzialki-wlasnosc-oznaczenia.md).
5. **Weryfikacja:** `node --test scripts/*.test.mjs tests/*.test.mjs`, skany plików i historii oraz `node scripts/browser-smoke.mjs --headed --report-pdf --task pdf-wrosip-obrazy`. Edge z oknem potwierdził zapis krajowego widoku i odmowę dodania samych konturów przy WroSIP. Następnie zapisał dwa fikcyjne obrazy w tym samym widoku PDF. Po renderze `pdftoppm` obejrzano stronę z legendą krajową oraz stronę z mapą i legendą z plików.
6. **[FAKT]** Formularz przyjmuje PNG i JPG oraz przetwarza je w przeglądarce użytkownika. Dołącza je w parze, a PDF wskazuje źródło warstwy. Odpowiedzialność za to, czy wybrane obrazy przedstawiają właściwy obszar i odpowiadającą mu legendę, pozostaje po stronie użytkownika.
7. **Zakres operacyjny:** zmiany w Centrum. Bez nowych zapytań do usług, zmian serwisów i wdrożenia.
8. **Dane:** scenariusz w repo korzysta z fikcyjnych danych i obrazów. Wyniki lokalne w ignorowanym katalogu. Nie odczytywano ani nie zapisywano sekretów.
9. **Źródło:** katalog powiatu podaje WMS analizy własnościowej i warunki udostępniania map. Opisane w D83 żądania WMS i żądania do krajowej warstwy pozostały bez zmian. [Warunki WroSIP](https://wrosip.pl/warunki-udostepniania/).
10. **Odbiór ręczny:** włącz Mapę własności w miejscu obsługiwanym przez WroSIP i dodaj widok mapy. Kliknij „Wybierz obrazy”. Wskaż obraz kolorowej mapy oraz obraz jej legendy. Kliknij „Dodaj mapę z legendą”, następnie „Pobierz PDF”. Sprawdź kolory, legendę i źródło w tym samym widoku.
11. **Dalszy krok:** odbiór lokalny. Automatyczny eksport danych WroSIP pozostaje zależny od możliwości udostępnionych przez dostawcę.
