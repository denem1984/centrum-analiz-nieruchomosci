# Odbiór uwag do PDF, Analizy działki i RCN

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Podgląd na porcie 8129.
2. **Repozytorium i rewizja.** Centrum, `fix/analiza-dzialki-rcn-raport`, baza `745e038`. Rewizja końcowa i statystyki widnieją w PR.
3. **Zmiany.** Standardowy podkład we wspólnym katalogu, obsługa adresu, eksport mapy, kontrolka zakresu RCN, testy i dokumentacja.
4. **Kryteria.** W Edge przy rzeczywistym adresie potwierdzono wybór działki i zachowanie adresu ze Startu. Wczytało się po 20 kafli standardowej ortofotomapy i budynków. Obejrzano obrazy PDF z obrysem na mapie własności oraz popupem z danymi planu. Scenariusz RCN potwierdził żądanie z ulicą, żądanie z miejscowością i ponowne zawężenie do ulicy.
5. **Komendy.** `pdftoppm` dla załącznika i wyników, `pdfinfo` dla wygenerowanych raportów, `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 226/226. `node scripts/start-browser-smoke.mjs --headed --browser <Edge> --rcn-street-scope` — PASS. `node scripts/browser-smoke.mjs --headed --browser <Edge> --planning-presentation --task uwagi-pdf` — 18/18 z fiksturami, w tym pobranie PDF. Lokalny `node .local/test-pdf-live.mjs` potwierdził działania w Edge na publicznych danych. Osobną próbkę PDF z rzeczywistych zrzutów utworzono przez generator Centrum w Node i wyrenderowano Popplerem. Pierwszą próbę zapisu pliku w skrypcie z danymi rzeczywistymi zakończono przed zapisaniem pobrania na dysku.
6. **[FAKT]** W załączniku widok z budynkami zgłaszał 37 pominiętych elementów. Eksport mógł ponownie pobierać kafle i serializował SVG z ręcznie dodaną przestrzenią nazw. Teraz używa już zdekodowanych kafli budynków dostępnych dla canvasu oraz poprawnie serializuje SVG. W początkowej próbie RCN pojawił się HTTP 500 dla ulicy. Po ponowieniu API zwróciło 43 wyniki z dopasowaną ulicą i 2943 dla całej miejscowości, dla użytych filtrów. To liczby odpowiedzi API.
7. **Zakazane obszary — NIE.** Kod zmieniono tylko w Centrum. Testy usług używały publicznych GET.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano. Dane właściciela i rzeczywiste zrzuty pozostają poza Git.
9. **Ograniczenia.** GUGiK może zmieniać czasy i dostępność. Nie odtworzono stanu usług z czasu powstania załącznika. PNG w PDF odwzorowuje widoczną i aktualnie przewiniętą treść popupu. Wybór parceli opiera się na punkcie adresowym budynku. Gdy punkt nie trafia w oczekiwaną działkę, można ją wskazać na mapie.
10. **Test właściciela.** W Start wybierz dokładny adres. W RCN porównaj wyszukiwanie z ulicą i z zaznaczoną opcją „Cała miejscowość”. W Analizie działki kliknij „Zaznacz działkę pod adresem”. Włącz kontury budynków oraz wybrany podkład i zapisz widok. Osobno włącz mapę własności i sprawdź obrys. Otwórz popup i zapisz kolejny widok z menu PPM. Pobierz PDF i porównaj mapy.
11. **Następny krok.** Lokalny odbiór właściciela.

## Porównanie żądań

| Funkcja | Front Centrum w 745e038 | Nowa wersja |
|---|---|---|
| Standardowa ortofotomapa | `imagery.js`, WMS `StandardResolution`, GET `GetMap`, `Raster`, EPSG:3857, JPEG | WMTS `StandardResolution`, GET `GetTile`, `ORTOFOTOMAPA`, `default`, EPSG:3857, JPEG, TileMatrix/TileRow/TileCol. Dokładny URL w `tests/imagery.test.mjs`. W próbie trzech kafli w tej samej siatce WMS zwrócił JPEG w 0,41–1,62 s, a WMTS w 0,09–0,20 s. [Dokumentacja GUGiK](https://www.geoportal.gov.pl/pl/dane/ortofotomapa-orto/) |
| Zaznaczenie działki | `egib-layers.js`, KIEG GetFeatureInfo oraz ULDK po ID | Te same żądania co w akcji pod PPM, ze współrzędnymi punktu adresowego ze Startu. |
| RCN | `frontend.js`, GET `/api/search`, JSON, miasto i ulica ze Startu | Checkbox pozostawia miasto, TERYT oraz wybrane filtry, z wyjątkiem ulicy. Wspólna lokalizacja pozostaje adresem. |
