# Położenie numerów i punktów działek EGiB

## Wynik

[FAKT] W próbie w Rucianem-Nidzie obrysy z ULDK i WFS były zgodne, a położenie numeru działki było przesunięte o ok. 20 m. KIEG rozpoznawał w starym punkcie sąsiednią działkę. Na małych wielokątach iloczyny obliczane z pełnych współrzędnych długości i szerokości tracą precyzję podczas odejmowania, dlatego stary wzór mógł zwrócić punkt poza obrysem. Ta sama metoda była używana w punkcie lokalizacji po wyszukaniu.

Wspólne obliczenie przesuwa początek układu do pierwszego wierzchołka pierścienia i sprawdza, czy wynik leży w obrębie wielokąta. Przy otworze, wklęsłości lub rozłącznych częściach używa punktu wewnątrz geometrii. Środek tekstu na mapie pokrywa się z punktem etykiety.

## Weryfikacja

- Publiczne GET porównały siedem obrysów ULDK z warstwą WFS. Sprawdzono cztery wskazania GetFeatureInfo KIEG. Po poprawce etykieta i punkt z wyszukiwania identyfikują tę samą oczekiwaną działkę, a wszystkie siedem punktów etykiet mieści się w swoich obrysach.
- `node --test` — 280/280. Nowe testy na fikcyjnych danych obejmują etykietę małej działki, działkę z otworem, wklęsłą i rozłączną.
- `node scripts/parcel-label-smoke.mjs "<ścieżka do Edge>"` sprawdza w oknie Edge środek tekstu, odczyt ID w popupie oraz zaznaczenie. Wariant z dodatkowymi argumentami `plik-lokalny.json identyfikator` używa zapisanych obrysów w formacie `{ "wfs": [{ "id": "...", "geometry": {...} }] }`. Oba testy używają lokalnej warstwy z wektorami i atrapy odpowiedzi popupu. Osobne odczyty publiczne potwierdziły rzeczywistą odpowiedź KIEG.

| Żądanie GET | Stary front analizatora | Centrum |
|---|---|---|
| Obrys z wyszukania ULDK | `index.html:560`, `GetParcelById`, wynik WKT w EPSG:4326 | Ten sam URL i parametry, weryfikuje je `dzialki-search.test.mjs`. |
| WFS widocznych działek | `index.html:211`, `/api/wfs?bbox=…`, GeoJSON, współrzędne geograficzne | Ten sam URL i porządek `południe,zachód,północ,wschód`, sprawdza `dzialki-egib-layers.test.mjs`. |
| KIEG po kliknięciu | `GetFeatureInfo`, `SRS=EPSG:4326`, `INFO_FORMAT=text/xml` | Ten sam format i parametry, sprawdza `dzialki-egib-layers.test.mjs`. |

## Próba ręczna

Na lokalnym podglądzie wyszukaj działkę po pełnym identyfikatorze. W Analizie działki włącz numery i kontury w grupie EGiB. Kliknij środek numeru. Popup powinien pokazać identyfikator tego samego obrysu. Odznacz działkę prawym przyciskiem, aby obejrzeć numery sąsiednich obrysów.
