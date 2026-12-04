# Potwierdzenie zapisu do raportu w Analizie działki

## Sprawdzenie ręczne

1. Otwórz [Analizę działki lokalnie](http://127.0.0.1:8138/#/dzialki) i przybliż mapę do działki. Pod prawym przyciskiem wybierz „Dodaj działkę do raportu”. Na środku mapy pojawi się informacja o pobieraniu danych i potwierdzenie po zapisaniu działki.
2. Włącz wybraną warstwę. Po jej wczytaniu wybierz pod prawym przyciskiem „Dodaj widok mapy do raportu”. Komunikat potwierdzenia po około czterech sekundach powinien zniknąć. Jeśli część warstw jest niedostępna, widoczny komunikat o niepełnym widoku można zamknąć.
3. Pobierz PDF z sekcji „Raport PDF”. Na obrazie mają być widoczne zapisane elementy mapy. Komunikat widoczny w aplikacji pozostaje poza obrazem.

## RAPORT dla kierownika

1. **Status — WYKONANE.** Poprawka dostępna do lokalnego odbioru.
2. **Repozytorium i gałąź** — `denem1984/centrum-analiz-nieruchomosci`, `fix/dzialki-potwierdzenie-raportu`, baza `4a7cc6a`. Końcowa rewizja jest w [PR #71](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/71).
3. **Zmienione pliki** — układ mapy, obsługa statusu raportu, style, istniejący scenariusz browser-smoke i dokumentacja. Statystyka linii znajduje się w diffie PR.
4. **Kryteria i dowody** — w Edge obie akcje z PPM pokazały postęp i wynik. Zapis czekał na MPZP, a komunikat opisywał oczekiwanie. Przy szerokości 390 px potwierdzenie było wyśrodkowane i nie powstało poziome przewijanie strony. Potwierdzenie znikało automatycznie. Sztucznie wywołany błąd dało się zamknąć z mapy. PNG był identyczny przy widocznym i ukrytym komunikacie. Na obejrzanych trzech stronach PDF potwierdzono obecność popupu i brak komunikatu.
5. **Uruchomione kontrole** — `git diff --check`, `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` (238/238 wspólnie z #76, 4,84 s), `node scripts/check-no-secrets.mjs` oraz wariant `--history` (PASS). Scenariusz `node scripts/browser-smoke.mjs --headed --browser "<ścieżka Edge>" --report-pdf --task dzialki-odbior-71-76` dał 18/18 zarówno osobno, jak i razem z #76. Podgląd i zmieniony moduł zwróciły HTTP 200.
6. **[FAKT]** Komunikat jest rodzeństwem elementu Leaflet. Kod zapisu obrazu pobiera wyłącznie zawartość elementu Leaflet. Nie dodano żądań do usług zewnętrznych. Pierwsze uruchomienia testów były ograniczone przez sandbox. Powtórzenie z dostępem do lokalnej przeglądarki i adresu 127.0.0.1 przeszło.
7. **Zakazane obszary — NIE.** Bez scalania i wdrażania.
8. **Sekrety** — nie odczytano ani nie zapisano.
9. **Ograniczenia** — scenariusz raportu pracował w Edge na danych fikcyjnych. Tego odbioru nie rozszerzano na osobny test ortofotomap porównawczych.
10. **Test właściciela** — trzy kroki powyżej.
11. **Następny krok** — odbiór zmiany w podglądzie lokalnym.
