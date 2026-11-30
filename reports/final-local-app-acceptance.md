# Końcowy odbiór lokalny Centrum Analiz Nieruchomości

30 listopada 2026. [PR #56](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/56) scalono jako `33b21e0` po pomyślnym CI. Scenariusze sprawdziły kod aplikacji z tej rewizji. Do odbioru przygotowano wyłącznie poprawki skryptów i dokumentację.

[Podgląd standardowy](http://127.0.0.1:8092/#/start) · [Podgląd demonstracyjny](http://127.0.0.1:8092/?start=demo#/start)

## Wyniki w Edge

| Obszar | Sprawdzony wynik |
|---|---|
| Start i wspólna lokalizacja | Przykładowa działka Olsztyna otrzymała obrys i kontekst w adresie. Pięć modułów przejęło potrzebne dane. Reset i ponowne otwarcie adresu odtworzyły lokalizację z pustymi wynikami. |
| Działki | 14/14 asercji z danymi testowymi. Przewijany popup, informacja o niedostępnych szczegółach MPZP, kolor własności zgodny z legendą, wybór przez PPM bez wypełnienia nad własnością, działka i mapy zachowane po zmianie zakładki. Obejrzano trzy strony PDF, w tym odrębne legendy MPZP i POG. |
| RCN | Trzy odpowiedzi HTTP 200 z R2. Liczby wierszy i stawek oraz wyświetlana średnia zgodziły się z analizą odpowiedzi API. Word z Ofertami pobrano w scenariuszu demonstracyjnym, sprawdzono tekst „Kondygnacja” i obecność dodatku. |
| Oferty | Wynik na żywo w Olsztynie dla mieszkań 62 m² ±20%, bez promienia. Pięć portali zgłosiło 494 pozycje. Po usunięciu 215 duplikatów zostało 279. W tej próbie wszystkie portale zgłosiły wyniki przed deduplikacją, a wszystkie wyniki Gratki zostały odrzucone jako duplikaty. Wybór oferty zasilił porównanie. XLSX z danymi demonstracyjnymi odczytano i sprawdzono liczbę wierszy oraz liczbową cenę. |
| Podobne | Kontekst referencyjnej działki, trzy nieruchomości porównawcze z przykładu oraz odległości trafiły do raportu. [Odbiór rzeczywistych punktów i map](final-live-maps.md). |
| Gminy | Z lokalnego pliku GUS BDL za 2025 r. otrzymano ranking 2478 gmin porównywanych z Olsztynem. Sprawdzono zmianę zakresu i profilu oraz PDF porównania z Nowym Sączem, 93,8% dla profilu działek. |
| Raport zbiorczy | Pięć sekcji zachowało filtry, wyniki i informacje o brakach. Ceny transakcyjne i ofertowe widoczne osobno. Obejrzano PDF A4 oraz zrzuty układu przy 1440 i 390 px. |

Wyniki RCN dla Olsztyna od 30.11.2025 do 30.11.2026:

| Tryb | Wiersze | Stawki w statystykach | Średnia stawka |
|---|---:|---:|---:|
| Lokale | 1 565 | 1 565 | 9 417 zł/m² |
| Grunty niezabudowane | 41 | 25 | 338 zł/m² gruntu |
| Grunty zabudowane | 86 | 8 | 5 448 zł/m², stawka pomocnicza z gruntem |

Wszystkie 86 wyników gruntów zabudowanych miało powiązane budynki w danych zwróconych przez API. Osiem zakwalifikowanych stawek opierało się na powierzchni użytkowej. [Zasady kwalifikowania stawek](m5-rcn-review.md).

## Stary front a aplikacja

| Moduł | Stary front | Scenariusz odbioru |
|---|---|---|
| RCN | `static/app.js` wysyła GET `/api/search` z warstwą, trybem gruntu, lokalizacją, datami i filtrami. [Macierz i rewizja](../docs/parity-rcn.md). | Test ogranicza origin, trasę, miasto, TERYT, tryb, daty i filtry. Potwierdzono trzy żądania GET oraz trzy odpowiedzi HTTP 200. |
| Oferty | `index.html` wysyła GET `/api/live/combined` z miejscowością, TERYT, SIMC, powierzchnią, tolerancją, promieniem i typem. [Macierz i rewizja](../docs/parity-oferty.md). | Test dopuszcza tylko skonfigurowany origin, tę trasę i komplet siedmiu oczekiwanych parametrów. Potwierdzono jeden GET i HTTP 200. |

## RAPORT dla kierownika

1. **Status — WYKONANE.** Końcowy odbiór lokalny w opisanym zakresie. Szacowany postęp projektu **90,3% (93/103 pkt)**, pozostało **9,7%** według dotychczasowych wag.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/final-app-acceptance`. Baza `33b21e0b34668aa3db15eaae0a8b2395bd476d79`. [Końcowy SHA, PR i diff](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/33b21e0...docs/final-app-acceptance).
3. `scripts/combined-report-smoke.mjs` +1/−1, `scripts/m10-owner-data.mjs` +8/−3, `IMPLEMENTATION_PLAN.md` +2/−0, `docs/PROJECT_STATE.md` +12/−6 i niniejszy raport. [Statystyka zmian](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/33b21e0...docs/final-app-acceptance).
4. Scalenie #56 — TAK. Odbiór pięciu modułów i raportu — TAK, zakres w tabeli. Podgląd — TAK, strona, powłoka i zasoby wejściowe wszystkich modułów zwracają HTTP 200. Tryby RCN i aktualne Oferty — TAK w punktowej próbie. Wdrożenie — poza zakresem.
5. `node --test --test-concurrency=2 --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs` — 212/212 w około 3 s, w tym start z atrapą DOM. `node --check` dla dwóch skryptów — PASS. W Edge uruchomiono scenariusze poniżej. `pdfinfo` i `pdftoppm` — pięć obejrzanych stron A4 w trzech PDF-ach. `Start-Process` uruchomił serwer `node scripts/serve.mjs --port 8092`. `Invoke-WebRequest` potwierdził dziewięć odpowiedzi HTTP 200. `git diff --check` oraz skany plików i historii `node scripts/check-no-secrets.mjs` i `node scripts/check-no-secrets.mjs --history` — PASS.
6. [FAKT] Pierwszy test końcowy użył nieaktualnego selektora nagłówka mobilnego raportu. Po zmianie selektora cały przebieg zaliczono. Pierwszy przebieg Node bez dostępu do lokalnych gniazd zwrócił dwa błędy EACCES. Przebieg z dostępem zaliczył 212 testów. Zużyto 4/4 startów Edge, trzy GET do RCN i jeden GET do Ofert. [Wcześniejsze próby Word i XLSX na rzeczywistych danych](m10-live-exports.md) stanowią uzupełnienie. Tym razem eksporty sprawdzono lokalnie na danych demonstracyjnych.
7. Zakazane obszary — NIE. Wykonano zatwierdzone scalenie #56 i cztery publiczne odczyty GET. Bez wdrożenia i operacji zarządzania usługami.
8. Nie odczytano ani nie zapisano sekretów lub wartości zmiennych środowiskowych. Zrzuty i pliki testowe pozostają w ignorowanym `.local-results/`.
9. W stopce nadal widnieje oznaczenie wersji `M4b.4`. Odbiór z docelowego adresu i uruchomionej poprawki komercyjnej Ofert pozostają otwarte. Wyniki map zależą od pokrycia usług, opisanego w [odbiorze map](final-live-maps.md).
10. Test właściciela — w podglądzie standardowym wybrać np. Olsztyn, następnie wykonać analizy w RCN, Ofertach i Gminach. W Działkach i Podobnych dodać położenia albo wskazać działkę i widok. Otworzyć Raport i pobrać PDF. Sprawdzić wariant Worda RCN z dołączonymi Ofertami po wykonaniu obu analiz dla tej samej lokalizacji. Wariant demonstracyjny pozwala powtórzyć przepływ z przykładową działką `286201_1.0001.12/3`.
11. Zatrzymanie po testach do zatwierdzenia. Po odrębnej decyzji właściciela pozostaje odbiór z docelowego adresu oraz sprawdzenie komercyjnych Ofert na uruchomionej wersji backendu.

### Scenariusze Edge

```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/combined-report-smoke.mjs --headed --browser $edge --task final-app-acceptance
node scripts/m10-owner-data.mjs --headed --browser $edge --task final-app-acceptance
node scripts/browser-smoke.mjs --headed --browser $edge --planning-presentation --task final-app-acceptance
```

Wszystkie trzy scenariusze przeszły. Wykonano także pierwszą próbę `combined-report-smoke.mjs` przed korektą selektora. Ponowienie przez właściciela stanowi osobny odbiór z własnym identyfikatorem zadania i wspólnym licznikiem dla jego przebiegów.
