# Wynik lokalnej próby nagłówków i CSP

**Status** — lokalna próba ukończona z wyjątkiem zgodności starszych plików Narzędzi i pełnego odbioru RCN w Edge. Rewizja bazowa `1ffcf70`, gałąź `fix/csp-naglowki`. Produkcja i panele usług pozostały poza zakresem. [Instrukcja nagłówków](../docs/hosting-headers.md).

| Próba | Wynik i dowód |
| --- | --- |
| Odpowiedzi HTTP | [FAKT] Testy rozróżniają brak CSP, Report-Only i wymuszanie. Sprawdzają X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy i cztery warianty Cache-Control. |
| Osiem modułów w Edge | [FAKT] Test z atrapami przeszedł przez Start, Analizę działki, RCN, Oferty, Podobne, Gminy, Raport i wejście do Narzędzi. Rejestr zwykłych przebiegów był pusty. Obejrzano zrzut raportu. |
| Word i PDF w Edge | [FAKT] Zapisano Word RCN z Ofertami i bez nich, PDF działki z danymi lokalu i bez nich, PDF Gmin oraz PDF zbiorczy. Test sprawdził otwieralność jako dokument Word ZIP lub nagłówek i zakończenie PDF. |
| XLSX | [FAKT] Przebieg Edge pobrał XLSX Ofert. W osobnej lokalnej próbie RCN z atrapą API przycisk przekazał 12 rekordów i utworzył plik o sygnaturze ZIP (15 893 bajty) w obu trybach CSP. Próba RCN nie potwierdziła fizycznego zapisu na dysk ani zawartości pliku produkcyjnego. |
| MPZP gminny | [FAKT] Po błędzie rastra krajowego aplikacja wykryła w katalogu fikcyjny host HTTPS i narysowała rastrowy kafelek z oznaczeniem „WMS gminny”. Po zamknięciu listy `connect-src` ten sam test zablokował `GetCapabilities` i kafelek zgłosił błąd. Dowód `wms-csp.json`. |
| Narzędzia | [FAKT] Edge pokazał pięć linków z katalogu i otworzył testowy link w osobnym oknie. Starsze zapisane narzędzie HTML zachowało izolowaną ramkę i widoczny link „Pobierz HTML”. Wymuszenie CSP zatrzymało próbny skrypt inline w tej ramce. Obejrzano zrzut osobnego okna. [Wcześniejszy odbiór Report-Only](mpzp-widok-pdf.md). |
| Dymek RCN | [FAKT] Sam wykres rysuje się. W dodatkowej próbie przeglądarkowej programowa aktywacja dymka pokazała „Średnia: 7328 zł” i „Liczba pozycji w miesiącu: 1” pod oboma nagłówkami. Próba najechania nie aktywowała dymka. Wynik był ten sam w obu trybach. Pełny scenariusz Edge RCN przerwał się na tej asercji. Zaktualizowany scenariusz sprawdza render dymka osobno od sterowania wskaźnikiem. [NIEZWERYFIKOWANE] Ręczne najechanie w rzeczywistym środowisku użytkownika oraz pełne ponowne przejście scenariusza Edge RCN. |

## Testy i ograniczenia

- `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 251/251, poniżej 5 s, w tym testy DOM startu.
- Przeglądarkowe scenariusze `combined-report-smoke.mjs`, `rcn-browser-smoke.mjs` i `tools-browser-smoke.mjs` uruchomiono w Edge z oknem i parametrem `--csp-enforce`. Dodatkowy pomiar RCN wykonała przeglądarka w aplikacji na lokalnym stanowisku testowym. Pomiar używał fikstur.
- Licznik lokalny obejmuje 4 uruchomienia Edge. Pierwszą próbę WMS powtórzono po wymianie uszkodzonej próbki PNG. Browser-smoke nie wysłał żądań do zewnętrznych usług aplikacji. Powtórzenie całego poprawionego scenariusza RCN przekroczyłoby budżet tej próby.
- [NIEZWERYFIKOWANE] Odpowiedzi Rendera po dodaniu proponowanego zestawu nagłówków. W tym etapie obowiązywał lokalny zakres.

## Sprawdzenie ręczne

Otwórz [podgląd lokalny](http://127.0.0.1:8139/?start=demo#/start), wybierz miejscowość przykładową i uruchom analizę RCN. Na wykresie **Dynamika cen/m² w czasie** najedź na środkowy punkt. Sprawdź miesiąc, cenę i liczbę pozycji. Porównaj zachowanie w trybie Report-Only według instrukcji nagłówków. Rozwiązanie dla starszych Narzędzi i kolejne działania na Renderze wymagają osobnej decyzji.
