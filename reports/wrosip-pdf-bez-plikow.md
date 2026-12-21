# Zapis mapy własności WroSIP i legendy

1. **Status.** Gotowe do lokalnego odbioru.
2. **Kod.** Centrum, gałąź `fix/wrosip-pdf-bez-plikow`, baza `b868bb2`.
3. **Zakres.** Analiza działki, przycisk przy warstwie WroSIP, szablon wydruku i test obsługi niepełnego widoku.
4. **Wynik.** [FAKT] Edge z oknem na serwerze lokalnym przy CSP Report-Only potwierdził 20/20 kafelków WroSIP, pobranie oryginalnej legendy o wymiarach 874 × 288 i stworzenie jednostronicowego PDF A4 przez silnik drukowania Edge. Wyrenderowaną stronę sprawdzono wzrokowo. Mapa ma kolory WroSIP, czytelny obrys wybranej działki oraz pełną legendę powiatu. Wydruk pozostawia szkic raportu bez zmian.
5. **Kontrole.** `node --test scripts/*.test.mjs tests/*.test.mjs` zaliczył 301 testów, w tym start aplikacji z atrapą DOM. `pdfinfo`, `pdftoppm` i odczyt tekstu przez `pypdf` potwierdziły układ i zawartość pliku.
6. **Przyczyna.** [FAKT] W kontroli sieciowej `GetMap` i `GetLegendGraphic` dały HTTP 200 przy ładowaniu jako obrazy. Edge odrzucił odczyt przez `fetch` z powodu wielu wartości `Access-Control-Allow-Origin`. Zapis korzysta z renderowania obrazów przez mechanizm wydruku. [Katalog usług WroSIP](https://wrosip.pl/strona-glowna/wms-i-wfs-update/).
7. **Zakres sieci.** WroSIP jest odpytywany zwykłymi GET do istniejącego WMS z `app/js/modules/dzialki/wrosip.js` i `thematic-layers.js` w `b868bb2`. `GetMap` zachowuje wersję 1.1.1, warstwę `0`, EPSG:4326 i PNG. `GetLegendGraphic` zachowuje wersję 1.1.1, warstwę `0` i PNG. W teście sprawdzono ścieżkę, parametry oraz pełny URL legendy.
8. **Dane.** Materiały z testu na rzeczywistym przykładzie są lokalne. Żadnych sekretów ani ustawień usług nie odczytano i nie zmieniono.
9. **Ograniczenia.** Automatyzacja potwierdziła przygotowanie widoku i plik z silnika Edge przez CDP. [NIEZWERYFIKOWANE] Ręczne zatwierdzenie systemowego okna zapisu. Bezpośrednie dołączenie mapy do pełnego raportu działki pozostaje dostępne przez wgranie obrazów.
10. **Odbiór ręczny.** Otwórz Analizę działki dla działki w Bielanach Wrocławskich. Włącz **Infrastruktura i własność → Mapa własności**. Po wczytaniu WroSIP kliknij **Zapisz mapę WroSIP z legendą jako PDF**. W oknie drukowania wybierz **Zapisz jako PDF**. W pliku sprawdź obrys, legendę i źródło Powiatu Wrocławskiego.
11. **Dalsze działania.** Odbiór przez właściciela. Zmiana czeka na decyzję o scaleniu i wdrożeniu.
