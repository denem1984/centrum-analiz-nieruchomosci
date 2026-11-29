# M10 — Adresowo i statusy portali dla ofert komercyjnych

Właściciel zatwierdził wyniki wcześniejszego odbioru. [PR #50 Centrum](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/50) scalono jako `819262ae0f524e34433cec87656b542350b3b49d`. Osobny [PR #4 Analizatora Cen Ofertowych](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4) zawiera poprawkę backendu.

## Wynik lokalny

W Edge uruchomiono Centrum z lokalną wersją poprawionego backendu. Wyszukano nieruchomości komercyjne w Olsztynie, **100 m² ±50%, promień 0 km**. Pięć źródeł odpowiedziało HTTP 200 dla sprawdzonych wyszukiwań. Łącznie **110 ofert po filtrze, 46 duplikatów i 64 wyniki w tabeli**. [Publiczna kategoria komercyjna Adresowo dla Olsztyna](https://adresowo.pl/nieruchomosci-komercyjne/olsztyn/)

| Portal | HTTP w statusie źródła | Po filtrze | Duplikaty | W tabeli |
|---|---:|---:|---:|---:|
| Morizon | 200 | 36 | 0 | 36 |
| Gratka | 200 | 28 | 28 | 0 |
| Domiporta | 200 | 5 | 5 | 0 |
| Nieruchomości-online | 200 | 26 | 12 | 14 |
| Adresowo | 200 | 15 | 1 | 14 |

Edge potwierdził pięć kart źródeł i zgodność ich liczników z tabelą. Próba z atrapą potwierdziła także rozróżnienie odmowy HTTP 403 od poprawnej odpowiedzi bez ofert.

## Stary front vs Centrum

| Operacja | Stary front | Centrum z poprawionym backendem |
|---|---|---|
| Wyszukiwanie komercyjne | `index.html:84–91`, `server.js:11–16` rewizji `596451b`. GET `/api/live/combined` z parametrami `location, teryt, simc, area, tolerance, radius, propertyType`. Powierzchnia w m², promień w km, JSON. | Te same trasa i parametry. Dokładne URL-e sprawdza `tests/oferty.test.mjs`. W lokalnym podglądzie ten sam GET trafia na loopback. JSON komercyjny zawiera teraz `sources` ze stanami portali i licznikami po deduplikacji. |
| Adresowo w backendzie | Kategoria komercyjna w `parser-commercial-v01.js:245`, GET HTML. Wynik był później zastępowany odczytem mieszkań w `parser-commercial-v07.js:77–81`. | Zachowano komercyjną kategorię i jej format filtra `/f/nieruchomosci-komercyjne/<miejscowosc>/a<min>-<max>`. Bez filtra używany jest adres kategorii. Parser wiąże cenę i powierzchnię z jedną kartą, a następne strony pobiera ze wskazań portalu. Test sprawdza dokładne trzy warianty URL, odrzucenie mieszkania, brak ceny i odnośnik do innej miejscowości. |

## Podgląd i test ręczny

Otwórz [lokalny podgląd poprawki](http://127.0.0.1:8093/#/start), wybierz Olsztyn w Starcie i przejdź do Ofert. Ustaw nieruchomości komercyjne, **100 m²**, **±50%** i **0 km**. Naciśnij „Szukaj ofert” i rozwiń „Wyniki według źródła”. Podgląd odtwarza tę jedną sprawdzoną konfigurację. Pomocnicza usługa na loopbacku zachowuje odpowiedź w pamięci, więc ponowne użycie formularza w podglądzie nie odpytuje portali.

Odczyt miejscowości w lokalnym teście pochodził z wcześniej potwierdzonych kodów TERC i SIMC. Przeglądarka wykonała jeden GET do lokalnego API, backend wykonał 19 publicznych odczytów do portali. Zrzut i zbiorcze wyniki znajdują się w ignorowanym `.local-results/`. Gdy serwer lokalny będzie wyłączony, z katalogu Centrum można go ponownie uruchomić poleceniem `node .local/oferty-commercial-preview.mjs`. Scenariusz z oknem można powtórzyć lokalnie poleceniem `node .local/oferty-commercial-edge.mjs` w granicach budżetu zadania.

## RAPORT dla kierownika

1. Status — WYKONANE lokalnie, backend gotowy do odbioru w PR.
2. Backend `denem1984/Analizator-cen-ofertowych`, `fix/commercial-adresowo-sources`, `b974f05b0dd5ccbb5951830c07278af123a9cddd` → `bc4a893afbc850581357e237124e96c567b6f2cf`. [PR #4](https://github.com/denem1984/Analizator-cen-ofertowych/pull/4)
3. Backend — `live-combined-api-v05.js` (+38/−2), `parser-commercial-v01.js` (+58/−6), `parser-commercial-v07.js` (+0/−5), `test-combined-without-otodom.cjs` (+83/−4). W Centrum wyłącznie plan i dokumentacja. [Porównanie dokumentacji](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-commercial-and-start-plan)
4. Kryteria — scalenie #50 TAK, oferty komercyjne Adresowo TAK, pięć kart i spójne liczniki TAK, lokalny podgląd TAK.
5. Polecenia — `node --test --test-reporter=spec .local/oferty-five-source/test-combined-without-otodom.cjs` 4/4 w Node 24.22.3. Regresja Centrum `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` 208/208. Kontrola składni, skan zmienionych plików i dodanych linii oraz `git diff --check` zaliczone. Po poprawieniu lokalnej atrapy procesu Edge zaliczył próbę na danych bieżących.
6. Odstępstwa i założenia — [FAKT] w przeglądarce zbadano jeden filtr w jednym mieście. PR nie trafił do uruchomionej publicznej usługi.
7. Dotknięto zakazanych obszarów? NIE. Zapis w gałęzi backendu wynika z wyraźnej zgody właściciela. Bez wdrożenia, zarządzania usługami i scalenia #4.
8. Sekrety — żadnych nie odczytano ani nie zapisano.
9. Otwarte kwestie — odbiór uruchomionej wersji i z docelowego adresu. Nowe uwagi do Startu i map zapisano w planie.
10. Test ręczny właściciela — sekcja „Podgląd i test ręczny”.
11. Po akceptacji następny etap to poprawki Startu i map. Szacunek po rozszerzeniu zakresu **85,3% (82,75/97 pkt)**.
