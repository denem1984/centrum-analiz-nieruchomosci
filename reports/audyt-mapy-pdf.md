# Odbiór porównania ortofotomap i mapy własności w PDF

## Wyniki w Edge z oknem

- [FAKT] W Pile sprawdzono dwa rozmiary mapy dla tego samego publicznego punktu (53.1508, 16.7385). Usługa zwróciła odpowiednio 25 i 13 geometrii. Wszystkie miały ustaloną grupę rejestrową. Sprawdzono zgodność kolorów mapy z legendą. PDF dla większego widoku mieści cały rysunek i wszystkie 17 pozycji legendy na jednej stronie.
- [FAKT] W Olsztynie, dla roczników 2004 i 2023, pierwotny zapis zachował lata i separator w odległości około 62% szerokości mapy od lewej krawędzi. W chwili zapisu oba rastry były puste, a PDF wskazał przekroczenie czasu oczekiwania. Po wymuszeniu odrysowania przez narzędzie pomiarowe GUGiK zwrócił obrazy PNG (HTTP 200). Edge oznaczał kartę jako ukrytą, a aktualizacje kolejki zależały od klatek animacji.
- [FAKT] Kolejka pobierania ortofotomapy może teraz działać niezależnie od klatek animacji. Eksport używa przezroczystości warstwy dla już załadowanych zdjęć. W raporcie pozostaje ostrzeżenie o rzeczywistych brakach.
- [NIEZWERYFIKOWANE] Pełny zapis po zmianie z rzeczywistymi zdjęciami GUGiK. Oba roczniki, położenie separatora i wychwycenie gotowych kafelków w trakcie animacji pokrywają nowe testy z atrapami. Pomiary sieci i pliki PDF z Edge pozostają lokalne.

## Odtworzenie

1. Uruchom podgląd poleceniem `node scripts/serve.mjs --port 8142 --csp-report-only`.
2. W Analizie działki przejdź do Olsztyna (publiczny punkt 53.778, 20.48), wybierz archiwalną ortofotomapę i zaznacz „Porównaj dwa lata”. Wybierz 2004 i 2023, przesuń separator i dodaj widok do PDF. Sprawdź obrazy po obu stronach, podpis z rocznikami i położenie separatora.
3. Dla Piły włącz mapę własności na powiększeniu 19. Sprawdź kolory obiektów na mapie i w PDF oraz to, czy cała legenda mieści się na stronie z mapą.
4. Uruchom `node --test tests/dzialki-archive-pdf.test.mjs`. Scenariusz przeglądarkowy z atrapami `node scripts/archive-comparison-smoke.mjs --headed --browser "<ścieżka do Edge>"` sprawdza dodatkowo kolory map po przesunięciu i przybliżeniu.

## RAPORT dla kierownika

- Status: poprawka lokalna, oczekuje na odbiór. Podstawa `fd7b47e`, gałąź `fix/mapy-audyt-pdf`.
- Testy automatyczne obejmują kolejkę bez klatek animacji, limit równoczesnych pobrań, oba przycięcia i położenie separatora w eksporcie oraz pomijanie niegotowych kafelków.
- Przeglądarka korzystała z publicznych odczytów GET adresów używanych przez aplikację. Zmiana korzysta z istniejących usług i nie wprowadza nowych żądań. CSP ma tryb Report-Only.
- Kontrole PR obejmują pakiet regresji, uruchomienie lokalnego podglądu, `git diff --check` oraz skany sekretów plików i historii. Artefakty testowe pozostają poza repozytorium.
