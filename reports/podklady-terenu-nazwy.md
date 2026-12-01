# Podkłady terenu i nazwy modułów

Stan na 1 grudnia 2026 r.

## Adresy usług

| Podkład | Centrum przed zmianą | Centrum po zmianie |
|---|---|---|
| Cieniowanie terenu | Brak w katalogu podkładów na rewizji `307f13e` | [`…/NMT/GRID1/WMTS/ShadedRelief`](https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WMTS/ShadedRelief?SERVICE=WMTS&REQUEST=GetCapabilities), `LAYER=Cieniowanie` |
| Wysokość terenu z cieniowaniem | Brak w katalogu podkładów na rewizji `307f13e` | [`…/NMT/GRID1/WMTS/HypsometryAndShadedRelief`](https://mapy.geoportal.gov.pl/wss/service/PZGIK/NMT/GRID1/WMTS/HypsometryAndShadedRelief?SERVICE=WMTS&REQUEST=GetCapabilities), `LAYER=HipsoCien` |

Każde żądanie tile to GET z `SERVICE=WMTS`, `REQUEST=GetTile`, `VERSION=1.0.0`, `STYLE=default`, `FORMAT=image/jpeg`, `TILEMATRIXSET=EPSG:2180`, `TILEMATRIX=EPSG:2180:<poziom>`, `TILEROW` i `TILECOL`. GUGiK zwrócił obrazy 512 × 512 w PNG dla bezpośrednio sprawdzonych kafelków. Przeglądarka przelicza kafelki na układ EPSG:3857 używany w Centrum. Cieniowanie WMS przekroczyło limit czasu w pomiarze, a oba odpowiedniki WMTS zwróciły obrazy. [Dane NMT Geoportalu](https://www.geoportal.gov.pl/pl/dane/numeryczny-model-terenu-nmt/) · [Katalog WMTS i WMS](https://www.geoportal.gov.pl/pl/usluga/uslugi-przegladania-wms-i-wmts/)

## Odbiór ręczny

1. W [Starcie](http://127.0.0.1:8124/#/start) wybierz Olsztyn i przybliż jezioro Ukiel. Wybierz **Cieniowanie terenu – GUGiK**, a potem **Wysokość terenu z cieniowaniem – GUGiK**. Oba powinny pokazać rzeźbę terenu przy brzegu.
2. W [Analizie działki](http://127.0.0.1:8124/#/dzialki) otwórz **Podkłady mapowe**. Porównaj osiem opcji ze Startem. Włącz MPZP lub własność na wybranym podkładzie.
3. W Analizie RCN i Rozkładzie nieruchomości podobnych sprawdź panel **Podkłady mapy** oraz wyniki swoich wyszukiwań. Panel podkładów zawiera wybór tła.

Scenariusz do uruchomienia w Edge. Wariant `--start-basemaps` korzysta z atrap usług. W `--terrain-live` oba podkłady NMT są pobierane z Geoportalu, a pozostałe usługi są symulowane.

```powershell
node scripts/start-browser-smoke.mjs --headed --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --terrain-live
```

## RAPORT dla kierownika

1. **Status:** WYKONANE lokalnie, gotowe do odbioru.
2. **Repozytorium i gałąź:** `denem1984/centrum-analiz-nieruchomosci`, `307f13e` → [`feat/podklady-terenu-i-nazwy`](https://github.com/denem1984/centrum-analiz-nieruchomosci/commits/feat/podklady-terenu-i-nazwy/). Podstawa to otwarty [PR #67](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/67).
3. **Zmienione pliki:** wspólny katalog, obsługa WMTS, panele i etykiety, testy i dokumentacja. [Diff gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/fix/ortofotomapa-archiwalna...feat/podklady-terenu-i-nazwy)
4. **Kryteria:** osiem wspólnych podkładów, dwa podkłady terenu zamiast mapy jasnoszarej, warstwy tematyczne w dziale Analiza działki i pięć nowych nazw. Asercje w testach rejestru, aplikacji i Edge.
5. **Komendy i wyniki:** `node --test` 220/220 z testem startowym DOM. `--terrain-live` w Edge przeszedł, wykonując 28 GET do Geoportalu. Potwierdzono render cieniowania, render kolorowego kafelka, dokładny URL i pozycję kafelka obu usług, wczytanie podkładu w Analizie działki oraz działający przełącznik MPZP z atrapą. `curl.exe` potwierdził lokalne HTTP 200 dla strony i zmienionych zasobów. Oba skany Git wykonano zgodnie z README.
6. **[FAKT]** Podkład kolorowy to hipsometria z cieniowaniem. Wskazuje różnice wysokości i pozwala odczytać spadek jakościowo. **[FAKT]** Pierwszy końcowy przebieg Node podczas pracy Edge nie zaliczył testu czasowego licznika. Powtórzenie bez równoległego Edge przeszło.
7. **Zakazane obszary:** NIE. Brak zmian w repozytoriach źródłowych i wdrożeń.
8. **Sekrety:** Żadnych wartości poświadczeń nie odczytano ani nie zapisano.
9. **Otwarte:** Odbiór właściciela obu PR-ów i decyzja o publikacji.
10. **Test właściciela:** Scenariusz powyżej.
11. **Następny krok:** Odbiór lokalny. Kolejność to PR #67, a następnie zmiana podkładów i nazw.
