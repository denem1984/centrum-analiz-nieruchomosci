# Odbiór MPZP w Analizie działki

[FAKT] W pierwszym pomiarze krajowa integracja zwróciła HTML z błędem MapServer zamiast PNG. W kolejnym pomiarze ten sam docelowy adres KIMPZP zwrócił prawidłowy obraz. Adres pod domeną integracja.gugik.gov.pl przekierowywał do Geoportalu. Niezależnym źródłem rysunku jest usługa gminna.

| Próba w Edge | Rysunek | Opis po kliknięciu |
| --- | --- | --- |
| Zwykły odczyt, obszar w Markach | Widoczny rysunek krajowy | Akt, uchwała, data i dwie różne strefy działki |
| Kontrolowana odpowiedź HTTP 200 z HTML z KIMPZP i niedostępny backend | Rzeczywisty rysunek gminny z e-mapy | Gminny tytuł, status, data i odsyłacze. Sygnalizacja niepełnych danych działki |
| Przezroczysty krajowy PNG i niedostępny backend | WMS gminny uzupełnił obraz | Odczyt aktu gminnego |
| Punkt publiczny w Krakowie, bez identyfikatora działki i backendu | Kontury i symbole | Z KIMPZP odczytano symbol, przeznaczenie, nazwę i uchwałę |
| Ten sam punkt przy niedostępności KIMPZP i backendu | Miejski WMS zgłoszony w EZiUDP, EPSG:4326 | Miejski WMS zwrócił ten sam symbol i uchwałę |

W pięciu próbach mechanizm zapisu mapy do raportu wykrył widoczną warstwę MPZP. Zrzuty obrazu raportowego i liczniki ruchu pozostają w lokalnym katalogu wyników. Oględziny w Krakowie wykazały kontury z symbolami oraz przezroczyste wnętrza. Próba sprawdza oznaczenia w sąsiedztwie punktu. W Markach sprawdza również piksel w miejscu kliknięcia. Test dotyczy obrazu przygotowanego do dokumentu. Pełnego PDF na prywatnych danych w tym etapie nie generowano.

## Żądania

| Żądanie GET | Dotychczasowy front Centrum w 988bcdb | Nowy wariant |
| --- | --- | --- |
| KIMPZP GetMap | planning-services.js, definicja mpzp, WMS 1.1.1, EPSG:3857, PNG 1024 × 1024 | Te same parametry. Dekodowanie obrazu i sprawdzenie przezroczystości |
| publiczny PRG FeatureServer/0/query | search.js, lista gmin dla powiatu | Punkt EPSG:4326 lub obwiednia kafla EPSG:3857, intersects, tylko TERYT, JSON |
| EZiUDP /eziudp/api.php | Nowe żądanie | Gmina po TERYT, zbiór MPZP, usługa przeglądania, JSON |
| Gminny GetCapabilities i GetMap | Brak dla rysunku MPZP | Adres z rejestru, WMS 1.1.1. Katalog XML, rysunek PNG. Preferowany EPSG:3857, alternatywnie EPSG:4326 z przeliczeniem wierszy rastra |
| GetFeatureInfo | Trasy backendowe, bezpośredni RU dla Olsztyna, odnośnik do krajowego WMS | Także HTML krajowego i gminnego WMS dla środka obwiedni EPSG:4326, format e-mapy i tabele ArcGIS. Rejestr Urbanistyczny dostępny dla całego kraju |

[Dokumentacja rejestru usług EZiUDP](https://integracja.gugik.gov.pl/eziudp/opis.html) · [Krajowa integracja MPZP](https://dane.gov.pl/pl/showcase/960%2Ckrajowa-integracja-miejscowych-planow-zagospodarow)

## RAPORT dla kierownika

1. Status — WYKONANE lokalnie. Odbiór właściciela oczekuje.
2. Centrum, `fix/mpzp-zrodla-gminne`, baza `988bcdb`. Końcowa rewizja i statystyki znajdują się w historii PR.
3. Zmiany obejmują warstwę planowania, popup, dane raportu, testy, scenariusz Edge i dokumentację.
4. Próby na dwóch implementacjach WMS, poprawny rysunek w eksporcie oraz błędy źródeł opisuje tabela. Granicę dwóch gmin sprawdza osobny test z atrapą PRG.
5. Pełna regresja Node zakończyła się wynikiem 225/225, w tym start aplikacji z atrapą DOM. Uruchomiono `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs`. Osobno wykonano `node scripts/mpzp-sources-smoke.mjs <Edge> <lat> <lon> <id>`. Wersja lokalna i nowe moduły zwróciły HTTP 200.
6. [FAKT] Gminne uzupełnienie obrazu działa od powiększenia 13. Zbliżenia ogólnokrajowe korzystają z KIMPZP. Wybór obsługuje rozpoznane warstwy rysunku i przeznaczeń, EPSG:3857/4326 oraz publiczne odczyty dostępne w przeglądarce. Nieprzewidziany schemat może wymagać dodatkowego adaptera.
7. Zakazane obszary — NIE. Zmiany tylko w Centrum. Odczyty publiczne, bez czynności administracyjnych.
8. Sekrety i wartości konfiguracji środowiska nie były odczytywane ani zapisywane.
9. Nie istnieje dowód pełnego pokrycia wszystkich gmin. Dostępność rysunku, opisu strefy i danych całej działki zależy od publikacji dostawców.
10. Test ręczny — otworzyć Analizę działki, wyszukać działkę, włączyć MPZP, przybliżyć i kliknąć wewnątrz. Porównać uchwałę i strefy z publikacją gminy. Dodać widok do raportu i sprawdzić oznaczenia na zapisanym obrazie.
11. Następny krok — odbiór lokalny właściciela.
