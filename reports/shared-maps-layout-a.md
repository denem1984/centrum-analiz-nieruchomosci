# Wariant A — mapy i wspólne warstwy

Po akceptacji właściciela [PR #52](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/52) scalono jako `c01464d`. Etap zastosowano w podglądzie lokalnym.

RCN, Działki i Podobne mają mapę w głównej kolumnie i przewijany panel po lewej na komputerze. Wykres dynamiki cen znajduje się pod mapą RCN. Start zbliża mapę z widoku Polski do pierwszej lokalizacji, a kolejne wyszukiwania zaczyna z aktualnego widoku. Przy systemowym ograniczeniu ruchu mapa przechodzi od razu do wyniku. Wspólny punkt Startu wyznacza początkowy środek i skalę map RCN, Podobnych i Działek. Obrys wybranej działki pozostaje podstawą dopasowania widoku w Działkach. Po wyszukaniu transakcji RCN dopasowuje mapę do wyników.

Wspólny katalog obejmuje OpenStreetMap, obie aktualne ortofotomapy GUGiK, zdjęcia Esri i archiwum GUGiK. Warstwy to EGiB, MPZP, linie zabudowy, uchwalony i projektowany POG, inwestycje RWDZ, zagrożenie powodziowe, uzbrojenie i własność. Każdy widok ma własny wybór aktywnych warstw. Szczegóły planowania dla klikniętej działki, zaznaczanie działek i PDF obsługuje moduł Działki. W RCN i Podobnych wynik analizy ma własne kontrolki.

## Porównanie źródeł map

| Obszar | Stary front lub dotychczasowy kod Centrum | Układ A i weryfikacja |
|---|---|---|
| Podkład uliczny | Podobne `a750201`, `index.html:333–334` używał Esri World Street Map. Start Centrum używał już OpenStreetMap z hosta `tile.openstreetmap.org`. [Macierz Podobnych](../docs/parity-podobne.md) | Wszystkie mapy używają domyślnie GET `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, kafle PNG w EPSG:3857, bez parametrów zapytania. Test katalogu sprawdza pełny szablon URL, a Edge sprawdza wczytanie kafla w Podobnych. |
| Zobrazowania | Działki `a1aa39d`, `index.html:177,211` i RCN `85cb2f9`, `static/app.js:704–711` używały Esri Imagery. Działki używały także GUGiK `StandardResolutionTime`. Centrum dodało GUGiK HD i standard. [Adresy, metody, parametry i metadane](m4b4-ortofotomapa.md) | Wspólny katalog przenosi istniejące definicje. Test jednostkowy sprawdza adresy i parametry archiwalnego WMS, a Edge wybiera 2023 i sprawdza `time=2023-12-01`. |
| MPZP i POG | [Stary front, adresy, WMS, warstwy i CRS](../docs/dzialki-planning.md). [Uzupełnienie Olsztyna](m10-olsztyn-planning-details.md) | Te same kontrolery rysują warstwy w pozostałych modułach. Testy planowania sprawdzają pełne URL-e, a Edge przełącza MPZP w RCN i sprawdza wczytany obraz z atrapy. |
| EGiB, inwestycje, ryzyko i własność | [KIEG i WFS w starym froncie, URL-e i parametry](../docs/dzialki-module.md) oraz [macierz RWDZ, ISOK, KIUT i własności](../docs/dzialki-thematic.md). | Kontrolery z Działek dodają istniejące warstwy na kolejne mapy po wyborze użytkownika. Podstawą sprawdzenia adresów są dotychczasowe testy EGiB i warstw tematycznych. |

## RAPORT dla kierownika

1. Status — WYKONANE w zakresie map i katalogu. Ręczny odbiór nowych widoków z rzeczywistymi usługami pozostaje otwarty.
2. `denem1984/centrum-analiz-nieruchomosci`, `feat/shared-maps-layout-a`, baza `c01464d3d14a993755fdb3e80ddf5569905a74b7`, implementacja `aef200c9fed8d36fc09548fbf74b0dcba64449e8`. [Gałąź, aktualny SHA i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/shared-maps-layout-a).
3. W commicie implementacji 23 pliki, +510/−464. Panel, fabryka podkładów, zmiany widoków, testy. [Pliki i linie całego etapu](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/c01464d...feat/shared-maps-layout-a).
4. Kryteria — wspólny katalog i OSM w Podobnych TAK. Większa mapa RCN, wykres pod mapą i niezależne przewijanie TAK. Centrowanie i animacja Startu TAK. Sprawdzenie dostępności wszystkich usług w nowych widokach oczekuje na ręczny odbiór.
5. `node --test --test-concurrency=1 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 209/209, około 4,57 s. `node scripts/start-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --maps-layout` — dwa przebiegi PASS na atrapach, bez wysłanych żądań do usług zewnętrznych, z obejrzanymi zrzutami. `node --check scripts/start-browser-smoke.mjs` i `git diff --cached --check` — PASS. Skan plików przeszedł przed commitem implementacji. Lokalne GET nowych zasobów zwróciły HTTP 200.
6. [FAKT] W trzecim przebiegu Edge anulował część żądań kafli przy przełączaniu widoków. Skrypt rozpoznaje teraz anulowanie na podstawie zdarzeń sieciowych. Czwarty przebieg zatrzymał się na porównaniu środków map RCN i Podobnych wymagającym identycznych współrzędnych. Odchylenie wyniosło mniej niż metr przy tych samych danych wejściowych i zoomie 16. W skrypcie przyjęto tolerancję 2 m dla zaokrągleń kadru Leaflet. Ostatniej korekty scenariusza nie powtarzano w Edge po wyczerpaniu czterech uruchomień. Jeden równoległy przebieg testów zatrzymał się na asercji czasu w istniejącym teście zdrowia usług. Końcowy przebieg sekwencyjny przeszedł.
7. Zakazane obszary — NIE. Użyto zgody na scalenie PR #52. Etap map pozostaje na osobnej gałęzi. Wdrożenia nie wykonywano.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Odbiór na żywo — sprawdzić pokrycie oraz czytelność MPZP, POG, własności, EGiB i RWDZ przy rzeczywistych danych oraz ich nakładanie z wynikami.
10. [Podgląd lokalny](http://127.0.0.1:8092/#/start). Wybrać Olsztyn i Aleję Warszawską. Porównać środek w RCN i Podobnych, przewinąć panel RCN i zejść pod mapę do wykresu. W „Warstwy mapy” wybrać GUGiK HD, włączyć MPZP i POG. Powtórzyć na działce w Działkach i sprawdzić szczegóły odczytane po kliknięciu.
11. Po akceptacji kontynuować ujednolicenie paneli, typografii, grup i ikon pozostałych widoków. Postęp projektu **87,7% (89,5/102 pkt)**.
