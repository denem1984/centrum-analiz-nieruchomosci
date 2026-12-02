# Nachylenie i profil terenu w Analizie działki

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Wspólny [podgląd z PR #71](http://127.0.0.1:8138/#/dzialki) jest gotowy do odbioru.
2. **Rewizja.** Centrum Analiz Nieruchomości, gałąź feat/nachylenie-profil-terenu, baza `4a7cc6a`. Końcowa rewizja jest w [PR #76](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/76).
3. **Zmienione pliki i liczba linii.** [Diff gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/nachylenie-profil-terenu). Moduły terenu, wpięcie do panelu i rysowania, styl, widok PDF, testy i dokumentacja.
4. **Kryteria.** Dwie próby w Edge, w tym wspólna z #71, potwierdziły identyfikator ULDK działki przy plaży nad Ukielem, pięć klas na mapie i sześć przedziałów w legendzie. Linia 54,3 m dała 56 próbek, od 105,5 do 107,6 m n.p.m. Znacznik reagował na suwak i ruch kursora po wykresie. Obejrzano zrzut mapy i stronę PDF z kolorową warstwą, linią profilu i pełną legendą. PDF zawiera obraz mapy z linią. Wykres wysokości jest w panelu aplikacji.
5. **Komendy.** `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 238/238 we wspólnym checkoutcie w 4,84 s, w tym test startowy DOM. `node scripts/terrain-browser-smoke.mjs dzialki-odbior-71-76 "<Edge>"` — wynik pozytywny osobno i razem z #71. Strona i cztery nowe moduły JS zwróciły HTTP 200. Skan plików i historii oraz `git diff --check` przeszły. Do obrazu PDF użyto `pdftoppm`.
6. **[FAKT] Źródło i obliczenia.** Jedno publiczne źródło wysokości NMT GUGiK. Nachylenie to zmiana wysokości na jednostkę odległości poziomej, pomnożona przez 100. Centrum oblicza wartość na siatce w układzie metrycznym i koloruje raster według sześciu przedziałów. Odstęp punktów jest podany w panelu. Zerowe odpowiedzi usługi w próbach bywały zastępnikiem braku danych, więc są pomijane. Może to również pominąć rzeczywiste wartości 0 m. [Dokumentacja NMT](https://services.gugik.gov.pl/nmt/), [profil Geoportalu](https://mapy.geoportal.gov.pl/imapnext/pomoc/aplikacja/geoportal/4_narzedzia_paska_menu_glownego.html).
7. **Zakazane obszary — NIE.** Wszystkie zmiany w Centrum. Lokalny test korzystał z publicznych GET do usług mapowych. Gałąź przeznaczona do odbioru, bez scalania i wdrożenia.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano.
9. **Ograniczenia.** Nachylenie pojawia się od poziomu 17. To przybliżenie z siatki próbkowanej zależnie od widoku, na zrzucie 18 m. Profil obsługuje od 2 m do 10 km i maksymalnie 80 wierzchołków. Próby na żywo ograniczono do ULDK, NMT i OSM. Wynik stanu pozostałych usług Działek na zrzucie wynika z blokady ich żądań w scenariuszu.
10. **Test właściciela.** W Start wybierz działkę 286201_1.0044.1/15 przy plaży Ukiel. W Analizie działki rozwiń „Nachylenie i profil terenu”, włącz warstwę i odczytaj wartości z legendy. Wybierz „Rysuj linię”, kliknij pierwszy punkt na lądzie i drugi bliżej brzegu, a następnie użyj „Zakończ linię” lub dwukliku. Przesuń kursor po wykresie i porównaj położenie znacznika. Zapisz widok z aktywną warstwą do PDF i sprawdź legendę. Skrypt dla oddzielnego odbioru właściciela to `node scripts/terrain-browser-smoke.mjs odbior-nachylenie "<Edge>"`. Przy ponowieniu użyj identycznego identyfikatora odbioru.
11. **Następny krok.** Odbiór właściciela.

## Porównanie żądań

| Funkcja | Stary front Analizatora | Nowa aplikacja |
|---|---|---|
| Nachylenie i profil terenu | Nowa funkcja Centrum. Referencją obsługi jest instrukcja Geoportalu. | GET `https://services.gugik.gov.pl/nmt/?request=GetHByPointList&list=600000+500000%2C600010+500010` (przykładowe punkty). Układ EPSG:2180, w liście kolejność północ–wschód. Odpowiedź tekstowa, trójki północ, wschód, wysokość rozdzielone przecinkami. Dokładna ścieżka i kolejność osi sprawdzane testem URL. |
