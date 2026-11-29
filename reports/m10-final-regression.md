# Końcowa regresja lokalna M10

**29 listopada 2026** · [Podgląd demonstracyjny](http://127.0.0.1:8092/?start=demo#/start)

Sprawdzono rewizję aplikacji z `main` po scaleniu PR #41 jako `9d53716f7b06cee1a40564b11c47e9388a6ccfcf`. Zmiany etapu obejmują wyłącznie scenariusze testowe i dokumentację. Edge z oknem korzystał z atrap odpowiedzi i lokalnego pliku GUS BDL. W czterech uruchomieniach wspólnego budżetu nie wysłano żądań do zewnętrznych usług aplikacji.

## Macierz wyników

| Obszar | Sprawdzone w tym etapie | Wynik |
|---|---|---|
| Powłoka i Start | Start aplikacji z atrapą DOM, wybór miejskiego Olsztyna i przykładowej działki, wspólny kontekst pięciu modułów, wyczyszczenie oraz otwarcie odnośnika v2. | PASS |
| Działki | Popup na małym ekranie, zgodność koloru własności z legendą, lewy klik i zaznaczanie lub odznaczanie PPM, komunikat przy brakujących szczegółach MPZP. PDF zachowuje listę działek i widoków po zmianie zakładki. | 14/14 PASS |
| RCN | Lokale i oba rodzaje gruntów. Filtry, promień, poligon, gmina, wykluczenia i wykres. XLSX i Word z przechwyconymi żądaniami, brak stawek dla nieporównywalnych danych oraz poprawne numery i opisy kondygnacji. | PASS po wyzerowaniu promienia w scenariuszu przed próbą całej gminy |
| Oferty | Wspólna miejscowość, pięć przykładowych ofert, wskazanie jednej oferty oraz odczyt pobranego XLSX z ceną jako liczbą. Dobór Ofert do Worda RCN po wykonaniu wyszukiwania. | PASS |
| Podobne | Przekazanie działki ze Startu, trzy przykładowe porównania, obliczenie odległości i wpis do raportu zbiorczego. | PASS |
| Gminy | Dane GUS BDL 2025. Trzy profile, zakres krajowy i wojewódzki, 2478 porównań Olsztyna w kraju. Nowy Sącz na pierwszym miejscu dla działek budowlanych, 93,8%. PDF jednej pary. | PASS |
| Raporty | Word RCN z opcjonalną analizą Ofert, PDF Działek z oddzielnymi legendami MPZP i POG, PDF Gmin i PDF zbiorczy z pięciu modułów. Po wyczyszczeniu i ponownym otwarciu odnośnika raport pokazuje pięć brakujących wyników. | PASS |
| Środowisko docelowe | Rzeczywiste odpowiedzi usług i CORS, aktualność ofert i pokrycie mapy, pełne eksporty z danych właściciela. | Do odbioru właściciela |

Zestaw 204 testów Node.js obejmuje także dokładne URL-e, walidację i obliczenia. Scenariusze wykorzystują istniejące adresy i parametry usług. Porównanie starych i obecnych tras pozostaje w macierzach [Działek](../docs/parity-dzialki.md), [RCN](../docs/parity-rcn.md), [Ofert](../docs/parity-oferty.md), [Podobnych](../docs/parity-podobne.md), [Gmin](../docs/parity-gminy.md) oraz w [pomiarze ortofotomapy](m4b4-ortofotomapa.md).

## Odbiór na lokalnym komputerze

1. Otwórz [podgląd demonstracyjny](http://127.0.0.1:8092/?start=demo#/start). Jeśli serwer nie działa po ponownym uruchomieniu komputera, w katalogu projektu wykonaj `node scripts/serve.mjs --port 8092`.
2. W Start wybierz tryb **Działka** i wpisz przykładową działkę `286201_1.0001.12/3`. Dodaj miejscowość i wybierz **Olsztyn** o SIMC `0964465`. Zapisz lokalizację.
3. Otwórz **Działki**, **RCN**, **Oferty**, **Podobne** i **Gminy**. Sprawdź, czy każda zakładka korzysta z odpowiedniej części lokalizacji. W RCN i Ofertach uruchom wyszukiwania. W Podobnych wstaw przykład. W Gminach oblicz podobieństwo.
4. Wróć do **RCN**, ponów wyszukiwanie i pobierz **Raport Word**. Sprawdź opis kondygnacji oraz opcjonalny dodatek Ofert. W zakładce **Raport** pobierz wspólny PDF i porównaj liczbę pięciu sekcji.
5. Próba docelowa obejmuje rzeczywistą lokalizację z własnymi danymi i przejście przez macierz w [planie](../IMPLEMENTATION_PLAN.md#macierz-testów-regresyjnych). [Podgląd standardowy](http://127.0.0.1:8092/#/start) uruchamia zwykły tryb aplikacji.

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Scenariusze z atrapami i eksporty są sprawdzone. Docelowy adres oraz usługi pozostają do odbioru.
2. `denem1984/centrum-analiz-nieruchomosci`, gałąź `fix/m10-final-regression`, początek `9d53716`. [Porównanie rewizji](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/m10-final-regression)
3. Zmiany w dwóch skryptach Edge, README, planie, stanie projektu i raporcie. Dokładna statystyka w PR.
4. Kryteria i dowody podaje macierz. Pobrano i sprawdzono pliki XLSX, DOCX i trzy PDF-y. Wyrenderowano pięć stron PDF i obejrzano zrzuty interfejsu.
5. `node --test` — 204/204. `node scripts/rcn-browser-smoke.mjs --headed --browser … --task m10-final-regression` — pierwszy przebieg przerwała asercja zakresu, a końcowy przeszedł. `node scripts/browser-smoke.mjs --headed --browser … --planning-presentation --task m10-final-regression` — 14/14. `node scripts/combined-report-smoke.mjs --headed --browser … --task m10-final-regression` — PASS. PDFium i pdfplumber zweryfikowały tekst, granice i render PDF. Lokalna strona i zasoby otrzymały HTTP 200.
6. [FAKT] Asercja pierwszego RCN oczekiwała pełnej gminy przy wciąż aktywnym promieniu. Korekta scenariusza wybiera zakres bez promienia. Ścieżki aplikacji są identyczne jak w scalonej rewizji.
7. Zakazane obszary — NIE. Scalono zatwierdzony PR #41. Właściciel odbiera etap M10.
8. Wartości sekretów i konfiguracji nie były odczytywane ani zapisywane.
9. Otwarty pozostaje odbiór z rzeczywistymi usługami i danymi, w tym eksport pełnego Worda RCN oraz sprawdzenie dostępności na docelowym adresie.
10. Scenariusz ręczny znajduje się powyżej. Artefakty przebiegu w ignorowanym `.local-results/`.
11. Zatrzymanie na akceptację właściciela. Ocena projektu **80,5/93, około 87%**.
