# Miejskie mapy własności: Kraków, Żory, Tychy, Piekary Śląskie, Sosnowiec

## Przyczyna

Powiaty tych miast nie podają grup rejestrowych w usłudze krajowej, więc Mapa własności pokazywała szare działki. Miasta publikują własne mapy WMS struktury własności, ale bez nagłówka CORS, a Sosnowiec tylko przez `http`. Przeglądarka nie może zapisać takich obrazów w PDF, a obrazów `http` nie pokaże na stronie `https`.

## Rozwiązanie

Obrazy przekazuje usługa Działki (`analizator-nieruchomosci`, gałąź `feat/mapy-wlasnosci-miast`, wyjątek od zasady odczytu zatwierdzony przez właściciela 2026-12-22). Usługa ma zamkniętą listę pięciu miast. Centrum używa mapy miejskiej, gdy działki w widoku należą do jednego z tych miast i nie mają grup rejestrowych. Działki sąsiednich powiatów zachowują krajową paletę. PDF dostaje legendę miasta, a krajową tylko przy widocznych działkach sąsiadów. Białystok pozostaje przy rozwiązaniu D88, a powiat wrocławski przy D83.

| Źródło | Stary front | Obecny frontend |
| --- | --- | --- |
| Spis miast | Brak odpowiednika. | GET `/api/ownership-map/sources`, bez parametrów, JSON. Raz na sesję i tylko w jednym z pięciu miast. |
| Obraz mapy | Brak odpowiednika. | GET `/api/ownership-map`, parametry `source`, `bbox` (EPSG:3857, x/y), `width`, `height`; `image/png` z CORS. |

Dokładne adresy sprawdzają `tests/city-ownership.test.mjs` i `scripts/thematic-allowlist.test.mjs`.

## Odbiór

1. **Stan** — zmiana bez wdrożenia. Kolejność wdrożenia jest dowolna: usługa bez nowej ścieżki odpowiada 404 i Centrum pokazuje dotychczasową mapę. Kolory pojawiają się po wdrożeniu obu części.
2. **Rewizja** — baza `b868bb2`, gałąź `feat/mapy-wlasnosci-miast`.
3. **Kod** — `city-ownership.js`, podłączenie w `thematic-layers.js`, legenda w `report-data.js` i `report-snapshot.js`, host usługi w `img-src`. Identyfikatory działek z arkuszem (`AR_`) są przyjmowane także w popupie planowania.
4. **Dowody** — lokalna usługa i przeglądarka z wymuszonym CSP: wszystkie kafelki wczytane w pięciu miastach, brak naruszeń CSP, PDF z kolorami i legendą każdego miasta. Białystok działa jak wcześniej. Przeszło 305 testów.
5. **Powtórka** — `node --test scripts/*.test.mjs tests/*.test.mjs`; w usłudze `node --test api-dzialki/ownership-map.test.js`.
6. **Ograniczenia** — odpowiedź serwerów miast sprawdzono z komputera lokalnego, nie z Rendera. Pierwszy obraz Krakowa trwał do 6 s, kolejne odczyty są z pamięci usługi. Mapa miejska wymaga przybliżenia 14, a w Krakowie i Żorach 15.
7. **Legendy** — opisy pochodzą z legend miast i różnią się od 16 grup rejestrowych. W Sosnowcu szary oznacza połączenia praw nieopisane w legendzie miasta.
8. **Zakres operacji** — odczyty publicznych usług i zmiany w dwóch repozytoriach. Bez wdrożenia i operacji administracyjnych. Nie odczytano ani nie zapisano sekretów.
9. **Odbiór ręczny** — w Analizie działki przybliż jedno z miast, włącz Mapę własności, dodaj widok mapy do raportu i pobierz PDF. Po wdrożeniu wklej zaktualizowaną linię CSP z `docs/hosting-headers.md`.
