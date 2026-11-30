# Końcowy odbiór map na rzeczywistych danych

Właściciel zatwierdził precyzyjny zoom. [PR #55](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/55) scalono jako `a1e486f`. W lokalnym Edge z oknem sprawdzono cztery mapy i ich wspólny katalog warstw. Punkty prób to publiczne lokalizacje w Olsztynie i Pile oraz przykład wektorowych linii zabudowy z instrukcji GUGiK.

## Widoki i dane

| Widok | Potwierdzony wynik |
|---|---|
| Start | UUG potwierdził punkt adresowy ratusza, pl. Jana Pawła II 1. W końcowym widoku wczytało się 20 kafelków OpenStreetMap i 12 kafelków ortofotomapy GUGiK HD po przełączeniu. |
| Działki | Przy dworcu w Olsztynie wczytało się 16 kafelków konturów działek oraz 718 etykiet numerów z WFS. Ortofotomapa standardowa, archiwum GUGiK dla 2025 r. i Esri wczytały po 16 kafelków i pokazały obraz. |
| RCN | W wyszukiwaniu mieszkań w Olsztynie z ostatnich 12 miesięcy odpowiedź HTTP 200 dała w interfejsie 1565 transakcji z położeniem. Mapa pokazała 1500 markerów zgodnie z limitem. Po włączeniu czterech kafelków MPZP licznik markerów nadal wynosił 1500, a punkty były widoczne na tle warstwy. W tym widoku potwierdzono też 25 kafelków OpenStreetMap. |
| Podobne | Przejęto punkt ratusza ze Startu. UUG odnalazł muzeum przy Zamkowej 2. Mapa pokazała dwa markery i odległość 364 m, 16 kafelków OpenStreetMap i cztery kafelki MPZP. |

## Warstwy i pokrycie w punktach prób

| Warstwa | Wynik |
|---|---|
| MPZP | Rysunek pojawił się przy dworcu w Działkach i w widokach RCN oraz Podobnych. Popup przy dworcu zwrócił tytuł planu dla rejonu Dworca Głównego w obu pełnych przebiegach. |
| Uchwalony POG z Rejestru Urbanistycznego | Przy dworcu 16 kafelków było przezroczystych. Popup raz zwrócił strefę **11SK**, a w powtórce przeglądarka zgłosiła reset połączenia. Przy ratuszu wczytało się 16 kafelków, w których obejrzano napis i elementy graficzne planu. Popup pokazał strefę **92SU** i maksymalną wysokość zabudowy 63 m. Próbka przy ratuszu potwierdza widoczny fragment rastra oraz odczyt parametrów strefy z osobnego zapytania. |
| Projekty POG | GUGiK zwrócił rysunek w widoku dworca. Wszystkie 16 kafelków projektu z Rejestru Urbanistycznego w tym widoku było przezroczystych. |
| Linie zabudowy | Przy dworcu próbka była przezroczysta. Na publicznym przykładzie planu wektorowego wczytało się 25 kafelków i widać było linie z pełnymi i pustymi trójkątami. [Przykład GUGiK i pełny URL warstwy](../docs/map-panel-scroll.md). |
| Budynki EGiB | Olsztyn przy dworcu zwrócił 16 przezroczystych kafelków. W Pile wczytało się 11, a na mapie widać było obrysy budynków. |
| RWDZ i KIUT | Przy dworcu w Olsztynie każda usługa dostarczyła 16 kafelków. Odczyt pikseli potwierdził rysunek na obu warstwach. |
| Zagrożenie powodziowe ISOK | Przy dworcu wszystkie 16 kafelków było przezroczystych. W Pile wczytało się 25 kafelków i wyświetliły się linie stref. |
| Własność | Przy dworcu narysowano 18 geometrii i wszystkie grupy pozostały nieustalone. Aplikacja pokazała stan niepełny i szary kolor. W Pile narysowano 13 obiektów, dla wszystkich odczytano grupy i wyświetlono kolory. |

Próba jest punktowa. Przezroczysty kafelek informuje o obrazie zwróconym przez usługę w wybranej skali i miejscu. Przy tematycznych próbach dodatkowych pomijano podkład oraz odczyty formularza poza zakresem próby, aby odizolować warstwy. Pierwsze dwa przebiegi wyczerpały stosowany limit OpenStreetMap przed widokiem Podobnych. Trzeci przebieg potwierdził rzeczywisty podkład Podobnych.

## Stary front vs nowa aplikacja

W próbach użyto istniejących tras aplikacji. Macierze zawierają rewizje i linie starego frontu, pełne adresy, metody, parametry, CRS oraz formaty. Zestaw testów obejmuje porównania pełnych adresów.

| Zakres | Porównanie i walidacja adresów |
|---|---|
| Podkłady i ortofoto | [Macierz wspólnych podkładów](shared-maps-layout-a.md#porównanie-źródeł-map). Dodatkowy scenariusz dopuszcza kafelki OSM i Esri w rejonie Olsztyna oraz istniejące GetMap GUGiK w EPSG:3857, w tym właściwy parametr czasu dla 2025 r. |
| EGiB i planowanie | [KIEG i WFS](../docs/dzialki-module.md) · [MPZP i POG](../docs/dzialki-planning.md) · [Uzupełnienie Olsztyna](m10-olsztyn-planning-details.md). W próbie obowiązują dotychczasowe allowlisty oraz ograniczenie punktów danych wykonywanych przez API. |
| Warstwy tematyczne | [RWDZ, ISOK, KIUT i własność](../docs/dzialki-thematic.md). Kafle GetMap i bbox własności sprawdza dotychczasowa allowlista. Węzły KIUT i KIEG są obsługiwane przy rzeczywistym przekierowaniu. |
| Punkty adresowe i RCN | [Podobne i UUG](../docs/parity-podobne.md) · [RCN i odbiór danych właściciela](m10-owner-data.md). Próba dopuszcza dwie dokładne trasy UUG oraz GET `/api/search` dla miasta Olsztyn, z TERYT 286201, warstwą lokali, datami pobranymi z formularza i wyłączonym ograniczeniem przestrzennym. |

## RAPORT dla kierownika

1. Status — WYKONANE jako punktowy odbiór czterech map. Ograniczenia źródeł są w tabeli.
2. `denem1984/centrum-analiz-nieruchomosci`, `test/final-live-maps`, baza `a1e486f600d89df7c9c1342e27745567e8886e5c`, scenariusz `18da57a011d01878222539f6590855832e3e970f`. [Gałąź, końcowy SHA i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...test/final-live-maps).
3. `scripts/final-live-maps.mjs` +495 linii. Drugi commit obejmuje raport, plan i stan projektu. [Pełny diff](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/a1e486f...test/final-live-maps).
4. Kryteria — rzeczywiste dane na czterech mapach TAK. Podkłady, EGiB, MPZP, uchwalony POG, projekt GUGiK, linie, RWDZ, KIUT, ISOK i własność sprawdzone w punktach powyżej. Projekt POG z Rejestru Urbanistycznego zwrócił obrazy bez rysunku w badanym miejscu. Pełna publikacja i dostępność krajowa pozostają poza dowodem tej próby.
5. `node scripts/final-live-maps.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --live-public-get` wykonano dwa razy, potem po jednym razie z `--remaining-layers` i `--adopted-pog`. W czterech przebiegach nie zarejestrowano wyjątków JavaScript. Obejrzano zrzuty. `node --test --test-concurrency=1 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 212/212 w 5,20 s. Końcowa próba z `--test-concurrency=2` — 212/212 w 2,98 s, wraz z testami startu z atrapą DOM. `node --check scripts/final-live-maps.mjs` i `git diff --cached --check` — PASS. Podgląd i pliki map zwróciły HTTP 200.
6. [FAKT] Wykorzystano 4/4 uruchomienia i 982 rezerwacje GET łącznie, w tym 253 OSM, 240 KIEG, 83 Rejestru Urbanistycznego i 15 backendu Działek. Rezerwacja obejmuje także żądania później anulowane. W pierwszym przebiegu licznik renderu nie skojarzył przekierowanych kafelków z adresem w DOM, a część żądań przerwano przy zmianie widoku. Powtórka uwzględniła adres pierwotny i dała czas na odpowiedź WFS.
7. Zakazane obszary — NIE. Wykonano tylko zatwierdzone scalenie PR #55, testowe odczyty GET i pracę w repozytorium Centrum. Wdrożenia nie wykonywano.
8. Sekretów ani wartości środowiska nie odczytano ani nie zapisano. Zrzuty i zbiorcze odpowiedzi są w ignorowanym katalogu `.local-results/final-live-maps/`.
9. Pozostały okresowe błędy połączenia z Rejestrem Urbanistycznym i braki grup własności w wybranym widoku Olsztyna. Potwierdzono docelowe użycie warstw lokalnie. Osobny pozostaje odbiór połączeń z docelowego adresu aplikacji.
10. [Podgląd lokalny](http://127.0.0.1:8092/#/start). Wybrać pl. Jana Pawła II 1 w Olsztynie. W Działkach przełączać MPZP i uchwalony POG pojedynczo oraz kliknąć mapę w punkcie ratusza. W Podobnych wpisać Zamkowa 2 i włączyć MPZP. Widok podkładów i warstw można też porównać w RCN.
11. Po akceptacji wrócić do pozostałych zadań końcowego odbioru projektu. Szacowany postęp **90,0% (92,75/103 pkt)**.
