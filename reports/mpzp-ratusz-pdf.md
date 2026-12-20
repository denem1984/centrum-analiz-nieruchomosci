# MPZP i PDF przy ratuszu w Olsztynie

## Ustalenia

W publicznym EZiUDP adres Olsztyna jest poprzedzony `WMS=`. Centrum odrzucało tę wartość przy odczycie URL i próbowało użyć standardowego punktu e-mapy, który dla Olsztyna zwrócił HTTP 404. Poprawka rozpoznaje prefiks i zachowuje dotychczasową walidację adresu. [Rejestr usług GUGiK](https://mapy.geoportal.gov.pl/wss/ext/EZiUDP).

Sprawdzono cztery punkty w geometrii działki ratusza z ULDK. Miejski WMS, KIMPZP oraz publiczny WMS Rejestru Urbanistycznego zwróciły poprawne puste wyniki MPZP dla wszystkich czterech punktów. Odczyt planu ogólnego przy ratuszu osobno potwierdził strefę `92SU`. Rysunek MPZP na mapie obejmuje także sąsiednie tereny i może zawierać oznaczenia poza działką. [Miejskie zestawienie planów](https://bip.olsztyn.eu/kategoria/196/plany-miejscowe-obowiazujace.html).

| Punkt | Odczyt w Edge | Wygenerowany PDF |
|---|---|---|
| Ratusz, Plac Jana Pawła II 1 | Miejski WMS odpowiedział HTTP 200 bez obiektu w punkcie. Popup pokazał brak szczegółów i wskazał, że również miejski WMS nie znalazł planu. | Pole MPZP miało wartość „Brak danych”. Poprawnie zapisano obrys, mapę z planami sąsiednich terenów i legendę. Dwie strony osobnego PDF i końcowe strony raportu zbiorczego miały identyczny tekst oraz obrazy PNG. |
| Punkt kontrolny przy Dworcu Głównym | Miejski WMS zwrócił uchwałę `XLVI/757/13` i strefę `2KDZ`. | Raport zawierał uchwałę, symbol, opis dróg zbiorczych oraz rysunek i legendę MPZP. |

[Uchwała planu dworca w BIP](https://bip.olsztyn.eu/1627/63.-miejscowy-plan-zagospodarowania-przestrzennego-srodmiescie-dworzec-glowny.html).

## Kontrakty i odtworzenie

Zmiana dotyczy formatu zapisu adresu w odpowiedzi katalogu. Ścieżki, metoda GET, parametry, CRS i format poszczególnych żądań pozostają zgodne z opisem [starego frontu i Centrum](mpzp-popup-olsztyn.md). Test w `tests/dzialki-mpzp-sources.test.mjs` asertywnie porównuje pełne URL-e `GetCapabilities` i `GetFeatureInfo` po odczycie adresu z katalogu. Fikstura obejmuje adres poprzedzony `WMS=`, starszy surowy adres, wynik ze strefą i poprawną pustą odpowiedź.

W [podglądzie lokalnym](http://127.0.0.1:8126/#/start) wybierz ratusz w Olsztynie, a w Analizie działki zaznacz działkę pod adresem i włącz MPZP. Kliknij działkę, potem dodaj ją oraz widok do raportu. W drugiej próbie kliknij teren przy dworcu w punkcie `53.78447, 20.49702`. Odczyt punktowy odzwierciedla miejsce kliknięcia.

## Raport dla kierownika

1. **Stan** — wykonano lokalną poprawkę w Centrum i test powtórnego eksportu. Dane MPZP dla sprawdzonych punktów działki ratusza pozostają puste w publicznych usługach.
2. **Rewizja** — baza `102ab57`, gałąź `fix/mpzp-adresy-wms-rejestru`. [Zmiany względem main](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/mpzp-adresy-wms-rejestru).
3. **Pliki** — parser `mpzp-municipal.js`, test regresji, decyzja i dokumentacja odbioru.
4. **Dowody** — test regresji wykazał błąd przed zmianą. Po zmianie cały zestaw 299 testów przeszedł. Edge z oknem potwierdził oba przypadki, trzy PDF-y pobrano i wyrenderowano. Obejrzano oba PDF-y Analizy działki, a strony załącznika porównano pikselowo.
5. **Komendy** — `node --test scripts/*.test.mjs tests/*.test.mjs`, publiczne GET-y i lokalna próba Edge/CDP, `pdftoppm` i odczyt tekstu z PDF. Dowody i liczniki w ignorowanym `.local-results/mpzp-ratusz-pdf/`.
6. **[FAKT]** Pierwszy test zatrzymał się na niepełnym kontekście adresu testowego, drugi na dostępie do lokalnego podglądu. Trzeci test użył prawidłowego kontekstu i serwera uruchomionego razem z Edge.
7. **Zakres operacji** — odczyty GET do istniejących usług publicznych. Bez wdrożenia i operacji administracyjnych.
8. **Dane** — użyto publicznych punktów kontrolnych. Nie odczytano ani nie zapisano sekretów.
9. **Ograniczenia** — pusty odczyt dotyczy sprawdzonych punktów, a nie sąsiadów ani całego miasta.
10. **Odbiór ręczny** — według kroków w sekcji powyżej.
11. **Następny krok** — zatwierdzenie poprawki. Odbiór backendu RCN odłożony zgodnie z decyzją właściciela.
