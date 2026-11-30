# Zachowanie wyników między zakładkami

Pierwotny przebieg usuwał tabelę RCN przy przejściu do Ofert i powrocie. Router uruchamiał za każdym razem nową instancję modułu. Teraz RCN, Oferty, Podobne i Gminy przywracają poprzedni widok i analizę w tej samej karcie. Załadowana tabela, filtry, zaznaczenia oraz wykluczenia pozostają dostępne po powrocie. Po zmianie albo wyczyszczeniu lokalizacji cztery moduły zaczynają nową analizę. Odświeżenie strony kończy sesję.

[Podgląd demonstracyjny](http://127.0.0.1:8092/?start=demo#/start) · [Podgląd standardowy](http://127.0.0.1:8092/#/start)

## Próba w Edge

| Przebieg | Wynik |
|---|---|
| RCN → Oferty → RCN | Tabela nadal ma 12 wierszy. Zachowano pominięcie transakcji. Mapa i wykres mają dodatnią szerokość. Word z analizą Ofert jest dostępny po powrocie bez ponownego wyszukiwania transakcji. |
| Oferty → RCN → Oferty | Pięć przykładowych ofert, jedna wybrana i przycisk XLSX wciąż dostępny. |
| Podobne i Gminy | Po dwóch przejściach zachowano trzy odległości porównawcze, ranking 20 gmin oraz wybrane porównanie gotowe do eksportu. |
| Działki | Po powrocie widoczna przykładowa działka. Moduł używa swojego istniejącego magazynu danych. |
| Raport i zmiana lokalizacji | Pięć podsumowań i pobranie PDF. Wyczyszczenie lokalizacji oraz otwarcie tego samego odnośnika od nowa dały puste tabele RCN i Ofert. Test z atrapą DOM potwierdził aktualizację otwartej sekcji raportu po otrzymaniu wyniku. |

Scenariusze korzystają z atrap. [Macierz RCN](../docs/parity-rcn.md) · [Macierz Ofert](../docs/parity-oferty.md) · [Macierz Podobnych](../docs/parity-podobne.md).

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Szacowany postęp projektu po naprawie **90,5% (93,25/103 pkt)**. Pozostaje odbiór na publicznym adresie.
2. `denem1984/centrum-analiz-nieruchomosci`, `fix/retain-module-results`, baza `514256cbaa77c01501db186d5d3effbf957c7455`. [Końcowy SHA, diff i PR](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/514256c...fix/retain-module-results).
3. Powłoka, magazyny raportów, widok Raportu, obsługa rozmiarów map RCN i Podobnych, testy oraz dokumentacja. [Zmienione pliki i liczby linii](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/514256c...fix/retain-module-results).
4. Zachowanie wyników i ustawień przy zmianie zakładki — TAK, asercje powyżej. Dane poprzedniej lokalizacji zresetowane — TAK. Raport i ponowny dostęp do eksportów — TAK na atrapach. Podgląd — HTTP 200.
5. `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 212/212 w 2,57 s, w tym start aplikacji z atrapą DOM. `node scripts/combined-report-smoke.mjs --headed --browser "<ścieżka do Edge>" --task retain-module-results` — PASS w dwóch końcowych przebiegach, w tym eksporty XLSX, DOCX i PDF. `node scripts/rcn-browser-smoke.mjs --headed --browser "<ścieżka do Edge>" --task retain-module-results` — PASS w trzech trybach RCN z atrapami. Obejrzano zrzuty. `git diff --cached --check`, skan śledzonych plików i historii — PASS.
6. [FAKT] Pierwszy przebieg Edge ujawnił wyjątek Leaflet podczas usuwania mapy Podobnych. Odpięto obsługę końca ruchu przed usunięciem mapy. Pierwsza równoległa próba Node zgłosiła błąd czasowy testu licznika stanu usług. Końcowy przebieg samodzielny zaliczył wszystkie testy. Wykorzystano cztery uruchomienia Edge i zero publicznych żądań testowych.
7. Zakazane obszary — NIE. Praca w repozytorium Centrum i podglądzie lokalnym.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano ani nie zapisano.
9. Próba dotyczy sesji bieżącej karty. Zapis trwały (D11) oraz publikacja poprawki stanowią osobne decyzje właściciela.
10. W podglądzie demonstracyjnym wybierz w Start Olsztyn w warmińsko-mazurskim, wykonaj wyszukiwanie RCN, przejdź do Ofert i wyszukaj mieszkania. Wróć do RCN bez naciskania „Szukaj”. Sprawdź tabelę i dostępność opcji dołączenia Ofert do Worda. Wróć do Ofert i potwierdź pozostawione wyniki.
11. Zatrzymanie po testach. Po akceptacji pozostają scalenie, publikacja i próba na adresie używanym w pracy.
