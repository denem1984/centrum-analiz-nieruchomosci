# Diagnoza Otodom w module Oferty

**29 listopada 2026** · [Podgląd lokalny](http://127.0.0.1:8092/#/start)

Uzupełnienie obejmuje porównanie kodu sześciu portali, historyczny URL i próbę dla drugiego miasta. [Porównanie i historia](m10-otodom-historia.md)

[FAKT] W dwóch przebiegach lokalnego Edge publiczne API Ofert zwróciło HTTP 200 i 283 wyniki dla mieszkań w Olsztynie (62 m² ±20%, promień 0 km). W danych źródłowych Otodom pierwsza strona zwróciła **HTTP 403**, 919 bajtów odpowiedzi, 0 rozpoznanych ofert i `fetched: false`. Brak oznak przekierowania, przekroczenia czasu i błędu DNS w zwróconych metadanych. To odmowa na połączeniu backendu Ofert z portalem. Powód jej zastosowania przez portal pozostaje niepotwierdzony.

[FAKT z kodu] Backend uruchamia sprawdzenie Otodom jako jedno ze źródeł w wyszukiwaniu mieszkań i zwraca jego status obok wyników innych portali. Kod źródłowy odczytano przez GitHub. [Wywołanie źródła](https://github.com/denem1984/Analizator-cen-ofertowych/blob/main/combined-apartment-diagnostics.js#L278-L285) · [Status odpowiedzi](https://github.com/denem1984/Analizator-cen-ofertowych/blob/main/live-otodom.js#L34)

Centrum pokazuje teraz „Otodom (odmowa dostępu, HTTP 403)” oraz link „Sprawdź wyniki w Otodom”, jeśli odpowiedź zawiera rozpoznany publiczny adres wyszukiwania. Link otwiera oficjalny portal po kliknięciu. Zachowuje poprawne liczbowe filtry powierzchni i promienia z adresu. Pozostałe źródła nadal zasilają tabelę i statystyki.

Automatyczne włączenie Otodom do zestawienia wymaga sposobu pobierania uzgodnionego z dostawcą oraz zmiany po stronie backendu. Publiczna strona portalu pokazuje oferty dla Olsztyna. Strona partnerów opisuje integracje dotyczące publikacji ogłoszeń. Dostępu do wyszukiwania całej bazy w ramach tej integracji nie potwierdzono. [Oferty w Otodom dla Olsztyna](https://www.otodom.pl/pl/wyniki/sprzedaz/mieszkanie/warminsko--mazurskie/olsztyn/olsztyn/olsztyn) · [Partnerzy Otodom](https://partner.otodom.pl/)

## Stary front i Centrum

| Operacja | Stary front | Centrum i dowód |
|---|---|---|
| Wyszukiwanie mieszkań | `index.html:84–91` i `server.js:11–16`, GET `/api/live/combined`. Powierzchnia w m², promień w km, JSON bez przekazywania współrzędnych. [Macierz Ofert](../docs/parity-oferty.md) | Przed i po zmianie test dopuścił tylko dokładne `/api/live/combined?location=Olsztyn&teryt=2862011&simc=0964465&area=62&tolerance=20&radius=0&propertyType=mieszkanie` na originie Ofert. Obie próby HTTP 200 i identyczne liczniki. |
| Ręczne sprawdzenie Otodom | Backend przekazuje adres wyszukiwania użyty dla portalu. | Nowy odnośnik prowadzi do HTTPS na `www.otodom.pl` i znanej ścieżki wyszukiwania. W Edge potwierdzono obecność linku na rzeczywistej odpowiedzi. Test jednostkowy odrzuca adresy spoza tej ścieżki i usuwa dodatkowe parametry. |

## Próba ręczna właściciela

W [podglądzie lokalnym](http://127.0.0.1:8092/#/start) wybierz Olsztyn w powiecie miejskim. W Ofertach wyszukaj mieszkania 62 m² ±20% i promień 0 km. Jeśli odmowa się utrzyma, banner pokaże HTTP 403 i link do portalu. Liczniki pozostałych źródeł powinny być dostępne.

Scenariusz `node scripts/m10-owner-data.mjs --headed --browser "<ścieżka do Edge>" --otodom` przepuszcza jeden opisany GET. Przy statusie 403 sprawdza komunikat i link oraz zawiera zapis zrzutu samego komunikatu w ignorowanym profilu testowym.

## RAPORT dla kierownika

1. **Status — CZĘŚCIOWO.** Zdiagnozowano odmowę i poprawiono obsługę. Automatyczny import Otodom pozostaje niedostępny.
2. `denem1984/centrum-analiz-nieruchomosci`, `fix/m10-otodom`, baza `f85e030`. Końcowa rewizja w [porównaniu gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/m10-otodom).
3. Zmieniono obsługę błędów w module, scenariusz Edge, test i dokumentację. Statystyki w porównaniu gałęzi.
4. Przyczyna w łańcuchu wywołań ustalona — dwa potwierdzone HTTP 403 z Otodom. Komunikat i odnośnik — zweryfikowane na bieżących danych. Zasilanie wyników z Otodom — otwarte.
5. `node --test --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs` — 205/205. Dwa przebiegi scenariusza `--otodom` — dwa GET 200. Dwa przebiegi starszego smoke z atrapą zatrzymały się na ręcznym wpisywaniu miejscowości. W aktualnej wersji domyślnej miejscowość ustala Start. Nie zmieniano tego scenariusza. Zrzut bannera dodano po wykorzystaniu limitu czterech uruchomień. Wynik bieżącego przebiegu opiera się na asercjach stanu interfejsu.
6. [FAKT] Próba dotyczyła mieszkań w jednym mieście. Status 403 ustalono z publicznej odpowiedzi backendu. Nie ustalano powodu blokady po stronie portalu.
7. Zakazane obszary — NIE. Repozytorium źródłowe odczytano bez zmian. Bez wdrożenia i operacji administracyjnych.
8. Nie odczytano ani nie zapisano sekretów lub wartości zmiennych środowiskowych.
9. Czy właściciel ma dostęp do interfejsu lub pliku danych Otodom dopuszczonego do automatycznego agregowania ofert?
10. Próba ręczna opisana wyżej.
11. Zatrzymanie po diagnozie i korekcie w Centrum. Szacunek nadal **81,5/93, około 88%**, z uwzględnieniem wykonanego odbioru eksportów w otwartym PR #45.
