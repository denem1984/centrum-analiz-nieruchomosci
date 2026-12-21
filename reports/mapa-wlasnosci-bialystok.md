# Mapa własności w Białymstoku

## Diagnoza

[FAKT] W szerszym oknie testowym krajowy serwis zwrócił geometrie 363 działek. Wszystkie miały `GRUPA_REJESTROWA` równą `null`. KIEG zwrócił poprawny identyfikator zgłoszonej działki i pustą grupę rejestrową w obu wariantach odczytu punktowego, z CRS EPSG:4326 i EPSG:2180. Szary kolor jest istniejącym oznaczeniem grupy nieustalonej. Porównanie `102ab57` i `51463f5` wykazało zmianę parsera MPZP oraz jego testów i dokumentacji.

[FAKT] Publiczny GIS miasta oddał 80 obiektów w mniejszym oknie testowym. Zgłoszona działka miała grupę 7. Próba `fetch` w Edge z lokalnego origin zwróciła HTTP 200 i 80 obiektów. [Katalog usług GIS Białegostoku](https://wms.gisbialystok.pl/).

## Rozwiązanie i umowa odczytu

Aplikacja uzupełnia tylko brakujące grupy i zachowuje geometrię z usługi krajowej, gdy jest dostępna. Łączy rekordy po pełnym identyfikatorze, z uwzględnieniem obrębu. Gdy krajowa odpowiedź jest pusta, a środek mapy znajduje się w zakresie usługi miasta, przyjmuje miejskie geometrie z poprawnie podaną grupą. Pomija sprzeczne przypisania. Osiągnięcie udokumentowanego limitu 1000 obiektów oznacza wynik niepełny. W aplikacji i PDF źródło jest widoczne w atrybucji mapy.

| Źródło | Stary front | Obecny frontend |
| --- | --- | --- |
| Krajowa mapa własności i KIEG | `analizator-nieruchomosci`, `a1aa39d`, kod i pełne parametry opisane w [macierzy](../docs/parity-dzialki.md). | Dotychczasowy GET po obszarze oraz istniejące odczyty punktowe. |
| GIS Białegostoku | Brak odpowiednika. W mieście usługa krajowa nie zawsze zwraca grupy. | Publiczny GET `/arcgis/rest/services/Struktura_wlasnosci_wms/MapServer/4/query` w `wms.gisbialystok.pl`. Obszar to przecięcie widoku i zasięgu źródła. Wejście i wyjście EPSG:4326, format GeoJSON, pola `obreb_gus,numer_dz,grupa_rej`, bez danych osobowych właścicieli. |

Dokładny URL oraz odmowę dodatkowych parametrów i metody POST sprawdzają testy `dzialki-thematic.test.mjs` i `thematic-allowlist.test.mjs`. Zapas powiatu wrocławskiego ma dotychczasowy test WroSIP.

## Odbiór

1. **Stan** — poprawka lokalna, bez wdrożenia. Podgląd w [Centrum lokalnym](http://127.0.0.1:8127/#/start).
2. **Rewizja** — baza `51463f5`, gałąź `fix/mapa-wlasnosci-bialystok`. [Zmiany względem main](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/mapa-wlasnosci-bialystok).
3. **Kod** — źródło grup, dopasowanie działek, status, atrybucja, allowlista i testy.
4. **Dowody** — Edge z oknem wyświetlił zgłoszoną działkę w kolorze grupy 7 `#ffd92f`. W końcowej próbie źródło miejskie przypisało grupy 159 ze 161 obiektów. W Pile potwierdzono 74 obiekty z krajowego odczytu i brak zapytań do GIS Białegostoku. PDF z Białegostoku obejrzano po renderowaniu. Zawiera mapę, legendę i źródło miasta. Przeszło 300 testów oraz oba skany sekretów.
5. **Powtórka** — `node --test scripts/*.test.mjs tests/*.test.mjs`, publiczne GET-y, lokalna próba Edge/CDP i `pdftoppm`. Dowody, skrypty próby i licznik są w ignorowanym `.local-results/`.
6. **[FAKT]** Pierwsza próba działania przeglądarki wykazała, że selektor przełącznika w skrypcie sprawdzającym wymagał korekty. Po tej zmianie test aplikacji zaliczono.
7. **Zakres operacji** — odczyty publicznych usług i lokalna zmiana Centrum. Bez wdrożenia i operacji administracyjnych.
8. **Dane** — użyto publicznej działki kontrolnej. Nie odczytano ani nie zapisano sekretów.
9. **Zasięg** — odczyt GIS miasta obejmuje Białystok. W pozostałych miejscach w dalszym ciągu dostępne grupy zależą od źródeł używanych na danym obszarze.
10. **Odbiór ręczny** — w Starcie wczytaj zgłoszoną działkę, otwórz Analizę działki i włącz Mapę własności w grupie „Infrastruktura i własność”. Zapisz widok do PDF i sprawdź żółty kolor działki oraz legendę.
11. **Następny krok** — zatwierdzenie poprawki.
