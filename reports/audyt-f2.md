# Odbiór etapu F2

**Status** — cztery poprawki gotowe do odbioru. Gałąź `fix/poprawki-f2` powstała bezpośrednio z `1ffcf70`. Pozostałe PR-y nie są wymagane. W tym etapie obowiązuje zakres lokalny.

## Profil terenu

[FAKT] Wartość 0 m jest zachowana, gdy co najmniej dwa różne niezerowe odczyty w promieniu 10 m mieszczą się między −0,5 i 0,5 m, a pozostałe niezerowe odczyty w tym promieniu ich nie podważają. Brak lub słabe potwierdzenie zostawia lukę. Weryfikacja obejmuje wyniki z różnych partii zapytania. Nie powtarza zapytania dla pojedynczej wysokości. Zachowane jest dotychczasowe ponowienie partii bez użytecznych odczytów.

[FAKT] Edge z atrapą pokazał profil długości 54,3 m, od 0 do 2,6 m n.p.m. Suwak wyświetlił 0 m w odległości 4 m od początku. Drugie, niepotwierdzone zero pozostawiło lukę, a znacznik poruszał się po linii. [NIEZWERYFIKOWANE] Rzeczywista wysokość 0 m w konkretnej lokalizacji. Próba używała syntetycznych wysokości i geometrii.

## PDF nachylenia

[FAKT] Zapis widoku pobiera krok siatki z rastra faktycznie widocznego na mapie. W próbce z Edge panel i PDF miały 18 m. Pod sześcioma przedziałami procentowymi znajduje się uwaga o rozdzielczości modelu NMT i możliwości pominięcia drobnych zmian terenu. Odczytano tekst i obejrzano pełną stronę PDF z mapą, legendą, atrybucją i stopką 1 / 1. Krok opisuje próbkowanie mapy, niezależnie od rozdzielczości źródła.

## Percentyle Gmin

[FAKT] Pozycje `null`, `NaN`, `undefined` i nieskończoności otrzymują `null` i nie biorą udziału w obliczeniu. Zero jest prawidłowym wskaźnikiem. Remisy zachowują średnią rangę. Na migawce BDL 2025 wyniki i kolejność wszystkich 2478 porównań Olsztyna były identyczne przed zmianą i po niej w trzech profilach. Edge wyświetlił ranking na lokalnym BDL, a pliki PDF dla danych przykładowych i Olsztyna zostały pobrane. Pełny scenariusz przerwała dopiero końcowa asercja o przechwyconych zapytaniach Klimady. Dopisano ich atrapy. [NIEZWERYFIKOWANE] Pozytywny przebieg całego skryptu Edge Gmin z dopisanymi atrapami. Wyczerpano cztery uruchomienia przewidziane dla etapu.

[FAKT] Ponowne pełne testy Gmin w Edge przeszły 9 grudnia na gałęzi F2 i 10 grudnia po połączeniu jej z poprawkami RCN, Ofert i CSP. W obu próbach przeglądarka pobrała lokalny plik BDL i zapisała dwa PDF-y. Olsztyn miał 2478 porównań, a Nowy Sącz był pierwszy z wynikiem 93,8% w profilu działek. Zero żądań zewnętrznych. [Zestawienie audytowe](../docs/AUDIT_FIX_ROUND3.md).

## Wersja

[FAKT] Wersja lokalnej gałęzi to `2026.12.08`. Jedynym źródłem jest `APP_STAGE` w konfiguracji. Stopka pobiera tę wartość przy starcie, a stan projektu odsyła do konfiguracji. Atrapa DOM i Edge potwierdziły treść stopki. Daty historycznych wdrożeń zachowano w dokumentacji audytowej.

## Odtworzenie

```powershell
$edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs
node scripts/terrain-browser-smoke.mjs audit-f2 $edge --fixture
node scripts/gminy-browser-smoke.mjs --headed --browser $edge --bdl
```

[FAKT] Pełne testy automatyczne przeszły 253/253 poniżej 5 s. Zmienione zasoby są dostępne w lokalnym podglądzie, a skany plików i historii przeszły. Scenariusze F2 używały atrap usług. Żaden adres, parametr, CRS ani format publicznych żądań aplikacji nie uległ zmianie. [Opis dotychczasowych usług i scenariusza terenu](nachylenie-profil-terenu.md).

## Podgląd i granice zakresu

1. Otwórz [lokalny Start](http://127.0.0.1:8143/?start=demo#/start) i sprawdź wersję na dole strony.
2. W Analizie działki rozwiń **Nachylenie i profil terenu**. Narysuj linię lub zaznacz mapę nachylenia i dodaj gotowy widok do PDF. Porównaj krok siatki z wartością w stopce legendy.
3. Na [lokalnym podglądzie Gmin](http://127.0.0.1:8143/?gminy=demo#/gminy) wybierz Żurawin i zmień profil porównania.

Render pozostaje w trybie Report-Only według ostatniego ustalenia właściciela. Gałąź nie zawiera zmian w konfiguracji produkcyjnej ani danych właściciela.
