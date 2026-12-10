# Wynik lokalnej próby nagłówków i CSP

**Status** — pełny lokalny test RCN w Edge zaliczony 10 grudnia 2026 r. Wymuszenie CSP nadal ogranicza starsze pliki Narzędzi HTML. Rewizja bazowa `1ffcf70`, gałąź `fix/csp-naglowki`. [Instrukcja nagłówków](../docs/hosting-headers.md).

| Próba | Wynik i dowód |
| --- | --- |
| Odpowiedzi HTTP | [FAKT] Testy rozróżniają brak CSP, Report-Only i wymuszanie. Sprawdzają X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy i cztery warianty Cache-Control. |
| Osiem modułów w Edge | [FAKT] Test z atrapami przeszedł przez Start, Analizę działki, RCN, Oferty, Podobne, Gminy, Raport i wejście do Narzędzi. Rejestr zwykłych przebiegów był pusty. Obejrzano zrzut raportu. |
| Word i PDF w Edge | [FAKT] Zapisano Word RCN z Ofertami i bez nich, PDF działki z danymi lokalu i bez nich, PDF Gmin oraz PDF zbiorczy. Test sprawdził otwieralność jako dokument Word ZIP lub nagłówek i zakończenie PDF. |
| XLSX | [FAKT] Przebieg Edge pobrał XLSX Ofert. W osobnej lokalnej próbie RCN z atrapą API przycisk przekazał 12 rekordów i utworzył plik o sygnaturze ZIP (15 893 bajty) w obu trybach CSP. Próba RCN nie potwierdziła fizycznego zapisu na dysk ani zawartości pliku produkcyjnego. |
| MPZP gminny | [FAKT] Po błędzie rastra krajowego aplikacja wykryła w katalogu fikcyjny host HTTPS i narysowała rastrowy kafelek z oznaczeniem „WMS gminny”. Po zamknięciu listy `connect-src` ten sam test zablokował `GetCapabilities` i kafelek zgłosił błąd. Dowód `wms-csp.json`. |
| Narzędzia | [FAKT] Edge pokazał pięć linków z katalogu i otworzył testowy link w osobnym oknie. Starsze zapisane narzędzie HTML zachowało izolowaną ramkę i widoczny link „Pobierz HTML”. Wymuszenie CSP zatrzymało próbny skrypt inline w tej ramce. Obejrzano zrzut osobnego okna. [Wcześniejszy odbiór Report-Only](mpzp-widok-pdf.md). |
| Dymek RCN | [FAKT] Na fiksturze z trzema stawkami w miesiącu programowa aktywacja pokazała średnią i liczebność na wykresie w obu trybach. Obejrzano zrzut z wynikiem 7 334 zł/m² i ostrzeżeniem o małej próbie. [NIEZWERYFIKOWANE] Ręczne najechanie w środowisku użytkownika. |

## Testy i ograniczenia

- `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 251/251, poniżej 5 s, w tym testy DOM startu.
- Przeglądarkowe scenariusze `combined-report-smoke.mjs`, `rcn-browser-smoke.mjs` i `tools-browser-smoke.mjs` uruchomiono w Edge z oknem i parametrem `--csp-enforce`. Dodatkowy pomiar RCN wykonała przeglądarka w aplikacji na lokalnym stanowisku testowym. Pomiar używał fikstur.
- Pierwszy etap obejmował cztery uruchomienia Edge. W ponownym odbiorze RCN wykonano trzy pełne próby z atrapami. PR #97 przeszedł z `--csp-enforce`, a lokalne zestawienie zmian z `--csp-enforce` i `--csp-report-only`. Na zestawieniu sprawdzono również klasy stawek, progi i zawartość pobranych Word i XLSX. Każda próba miała zero żądań zewnętrznych i zero zgłoszeń CSP. Regresja automatyczna zestawienia przeszła 269/269 w 4,74 s.
- W zestawieniu z wymuszaniem CSP Edge zapisał jedno anulowane XHR (`net::ERR_ABORTED`). Test dopasował zdarzenie Network do błędu `Invalid InterceptionId` według identyfikatora żądania. Pozostałe błędy są nadal asercjami. Dowody to `cdp-interceptions.json`, `csp-violations.json`, `result.json` i zrzuty.
- [NIEZWERYFIKOWANE] Odpowiedzi Rendera po dodaniu proponowanego zestawu nagłówków. W tym etapie obowiązywał lokalny zakres.

## Odtworzenie pełnego testu RCN

```powershell
$edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node scripts/rcn-browser-smoke.mjs --headed --browser $edge --task rcn-cdp-audit --csp-enforce
node scripts/rcn-browser-smoke.mjs --headed --browser $edge --task rcn-cdp-audit --csp-report-only
```

Przy rozwiązywaniu konfliktu z #95 zachowaj oczekiwanie dziewięciu pozycji z lokalizacją i wywołanie `checkPriceTooltip()` zaraz po nim. Obie próby uruchamia lokalny serwer testowy.

## Sprawdzenie ręczne

Otwórz [podgląd lokalny](http://127.0.0.1:8139/?start=demo#/start), wybierz miejscowość przykładową i uruchom analizę RCN. Na wykresie **Dynamika cen/m² w czasie** najedź na środkowy punkt. Sprawdź miesiąc, cenę i liczbę pozycji. Porównaj zachowanie w trybie Report-Only według instrukcji nagłówków. Rozwiązanie dla starszych Narzędzi i kolejne działania na Renderze wymagają osobnej decyzji.
