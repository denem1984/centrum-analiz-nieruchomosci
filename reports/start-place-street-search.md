# Start — miejscowość, filtr ulic i kompozycje pulpitu

Na polecenie właściciela scalono [PR #4 backendu Ofert](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4) jako `a3db5e7` i [PR #51 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/51) jako `cd6fda2`. Wdrożenia nie wykonywano.

## Wyszukiwanie

W trybie „Miejscowość lub adres” można zatwierdzić miasto lub wieś z pustą ulicą. Kontekst zapisuje kody SIMC i TERC. Ten sam wybór działa dla miejscowości bez ulic i pozostaje możliwy po błędzie odczytu katalogu ULIC. Numer adresowy staje się dostępny po wybraniu ulicy.

Pole „Filtruj ulice” zawęża listę wybranej miejscowości po fragmencie nazwy, bez względu na wielkość liter, polskie znaki i typowe przedrostki typu „ul.” albo „al.”. Enter wybiera jedyne dopasowanie, a strzałka w dół przenosi do listy. Zmiana miejscowości albo wybranie „Cała miejscowość” czyści filtr, ulicę i numer.

| Operacja | Dotychczasowy Start | Po zmianie |
|---|---|---|
| Miejscowość i ulica | Lokalne katalogi `app/data/location`, wybór ulicy z pełnej listy. | Te same katalogi. Filtrowanie wykonuje się w przeglądarce. |
| Punkt lub granica | GET do UUG albo PRG oraz dotychczasowe odczyty ULDK. | Te same adresy i formaty. UUG otrzymuje samą nazwę dla całej miejscowości. Pełne URL-e sprawdza `tests/shared-location.test.mjs`. |

## Kompozycje do wyboru

- **A. Pulpit analityczny** — panel narzędzi po lewej i mapa obok. Dobrze mieści rozbudowane filtry oraz listy warstw.
- **B. Pasek wyszukiwania** — najczęstsze pola nad szeroką mapą. Dodatkowe ustawienia zmieszczą się w rozwijanych grupach.
- **C. Panel właściwości** — mapa po lewej, kontekst i szczegóły wybranego obiektu po prawej.

[Porównaj trzy makiety](http://127.0.0.1:8094/start-layouts.html). Makiety używają ilustracyjnej mapy i kompaktowej typografii. Po decyzji właściciela wybrany układ będzie punktem odniesienia dla całej aplikacji. W planie są też wspólne warstwy i podkłady, priorytet mapy w modułach analitycznych, grupowanie opcji i spójne ikony z podpisami. [Kryteria](../docs/shared-location-start.md#wspólny-wygląd-modułów)

## RAPORT dla kierownika

1. Status — WYKONANE w zakresie Startu i przygotowania trzech wariantów.
2. `denem1984/centrum-analiz-nieruchomosci`, `feat/start-place-street-search`, baza `cd6fda295baad63b760c8e3c029f35c8bcd313eb`. Końcowa rewizja i PR w [porównaniu](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/start-place-street-search).
3. Zmieniono UI Startu, test startowy z atrapą DOM, scenariusz Edge oraz plan i makiety. [Pliki i linie](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/cd6fda2...feat/start-place-street-search)
4. Kryteria — wybór miejscowości bez wpisanej ulicy TAK, filtr z klawiaturą TAK, miasto z ulicami i wieś bez ulic TAK, trzy makiety TAK, wdrożenie wspólnego wyglądu oczekuje na wybór.
5. `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` 208/208. `node scripts/start-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --street-search` PASS na katalogach repozytorium i atrapach usług, bez zewnętrznego ruchu. Próba objęła Olsztyn, Barczewko, adres, działkę, przekazanie kontekstu do modułów i makiety na komputerze oraz telefonie. Podglądy i moduł JS zwróciły HTTP 200.
6. [FAKT] W jednym przebiegu z szybkim przełączaniem zakładek wystąpił wyjątek Leaflet. Końcowy scenariusz czeka na zakończenie animacji RCN. Zrzuty pokazują stan sprzed korekty komunikatu po wyborze ulicy. Ostateczny komunikat sprawdzono w teście z atrapą DOM.
7. Zakazane obszary — NIE. Wykonano wyłącznie autoryzowane scalenia, bez wdrażania.
8. Sekretów ani wartości zmiennych środowiskowych nie odczytano i nie zapisano.
9. Otwarta decyzja — wybór kompozycji. Ujednolicanie map i paneli pozostaje w kolejce. W etapie map warto zweryfikować zachowanie RCN przy zmianie zakładki podczas animacji.
10. Ręczny test — [Start](http://127.0.0.1:8092/#/start), „Miejscowość lub adres”, wybierz Olsztyn i kliknij „Ustal lokalizację” z pustą ulicą. Następnie wpisz „swierk” albo „warszawska” w filtr i wybierz dopasowanie. [Makiety](http://127.0.0.1:8094/start-layouts.html)
11. Po akceptacji dopracować wybrany układ i wspólny katalog warstw. Postęp po poszerzeniu zakresu **83,6% (85,25/102 pkt)**.
