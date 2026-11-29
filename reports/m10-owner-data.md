# Odbiór lokalny RCN i Ofert

**29 listopada 2026** · [Podgląd lokalny](http://127.0.0.1:8092/#/start)

Właściciel zatwierdził odbiór publicznych źródeł. [PR #43](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/43) scalono jako `038a2ac8be628aba7c8d018187acc5466e3c7859` po pomyślnym CI. Interfejs w Edge przejął ten sam kontekst ze Startu dla miasta Olsztyn (TERC 2862011, SIMC 0964465). Test przepuszczał publiczne GET do istniejących tras obu modułów. Pozostały ruch z testowanej strony blokował przed wysłaniem. Odpowiedzi analizowano w pamięci i zapisano wyłącznie zbiorcze wyniki.

## RCN

Zakres próby to **29.11.2025–29.11.2026**, miasto Olsztyn, bez ograniczenia mapą. Dla lokali użyto domyślnych filtrów funkcji mieszkalnej i odrzucania skrajnych wartości. Trzy odpowiedzi HTTP 200 wskazały źródło `r2_parquet` w publicznym polu diagnostycznym. API nie zgłosiło rozszerzenia wyszukiwania na gminę ani ucięcia wyniku limitem.

| Tryb | Pozycje w tabeli | Pozycje ze stawką | Średnia i zakres stawki | Czas GET |
|---|---:|---:|---|---:|
| Lokale | 1 565 | 1 565 | 9 417 zł/m² (4 493–14 305) | 44,9 s |
| Grunt niezabudowany | 41 | 25 | 338 zł/m² (68–961) | 5,3 s |
| Grunt zabudowany | 87 | 8 | 5 448 zł/m² (2 582–11 842), stawka pomocnicza | 5,0 s |

Liczba wierszy i stawek była zgodna z danymi po zastosowaniu reguł kwalifikacji aplikacji. Średnie obliczono ponownie z zakwalifikowanych rekordów i porównano z kartami. W trybie gruntu niezabudowanego **16 pozycji** pozostało bez stawki. Reguły dopuszczają cenę przypisaną do działki, sprawdzoną względem powierzchni konturu. W trybie zabudowanym API wykazało powiązane budynki dla **87 transakcji**. Do stawki weszło **8** z kompletną powierzchnią użytkową RCN. W tej próbie żadna stawka nie wykorzystała szacowanej powierzchni kondygnacji. Stawka dla gruntu zabudowanego odnosi cenę całej transakcji do powierzchni budynków.

## Oferty

Wyszukiwanie mieszkań o powierzchni **62 m² ±20%** w samym Olsztynie zwróciło HTTP 200 po 44,5 s. W zakresie **49,6–74,4 m²** usługa naliczyła **498 ofert** przed deduplikacją. Usunęła **215 duplikatów**. Interfejs pokazał **283 pozycje**, zgodnie z odpowiedzią API. Żadna z wykazanych powierzchni nie wychodziła poza zadany przedział. Stawki zgadzały się z ilorazem ceny i powierzchni z tolerancją 1 zł/m². Zaznaczenie wiersza zasiliło panel porównania i udostępniło przycisk eksportu.

Pięć z sześciu źródeł zwróciło wyniki po filtrze. Otodom uzyskał status błędu od backendu, a interfejs pokazał ostrzeżenie o niepełnym pokryciu. To wyniki otrzymane z bieżącego wyszukiwania. Wiek poszczególnych ogłoszeń pozostaje niezweryfikowany.

## Zgodność wywołań

| Moduł | Stary front | Aplikacja i test URL |
|---|---|---|
| RCN | `static/app.js` wysyła GET `/api/search` z warstwą, trybem gruntu, miastem, TERYT, zakresem dat i filtrami. [Parytet RCN](../docs/parity-rcn.md) | Test przepuszcza GET tylko na skonfigurowaną trasę dla Olsztyna i oczekiwanego trybu gruntu. Kod TERYT w zapytaniu ma sześć cyfr (`286201`). |
| Oferty | `index.html` wywołuje GET `/api/live/combined` z miejscowością, TERYT, SIMC, powierzchnią, tolerancją, promieniem i typem. [Parytet Ofert](../docs/parity-oferty.md) | Test dopuścił dokładnie `/api/live/combined?location=Olsztyn&teryt=2862011&simc=0964465&area=62&tolerance=20&radius=0&propertyType=mieszkanie` na skonfigurowanym originie. Potwierdzono HTTP 200 i zgodność tabeli z odpowiedzią. |

## Próba ręczna właściciela

W [podglądzie lokalnym](http://127.0.0.1:8092/#/start) wyszukaj Olsztyn w powiecie miejskim i zatwierdź lokalizację. W RCN wybierz kolejno Lokale, Grunt niezabudowany i Grunt zabudowany. Ustaw „ostatnie 12 miesięcy”, bez ograniczenia mapą, i naciśnij „Szukaj”. Porównaj liczebność tabeli i próbę stawek. W Ofertach wyszukaj mieszkania dla 62 m² ±20% w promieniu 0 km. Porównaj liczniki i stan źródeł, a następnie dodaj ofertę do porównania.

Scenariusz przeglądarkowy `node scripts/m10-owner-data.mjs --headed --browser "<ścieżka do Edge>"` przyjmuje opcjonalne `rcn` lub `oferty`. Każdy przebieg dopuszcza najwyżej cztery GET do opisanych tras i korzysta ze wspólnego licznika przeglądarki. Serwer podglądu można wznowić przez `node scripts/serve.mjs --port 8092`.

## RAPORT dla kierownika

1. **Status — WYKONANE.** Lokalny odbiór obu modułów przez GET. Otodom zwrócił częściowy brak w wynikach Ofert.
2. `denem1984/centrum-analiz-nieruchomosci`, `docs/m10-owner-data`, baza `038a2ac`. Końcowa rewizja w [porównaniu gałęzi](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...docs/m10-owner-data).
3. Dodano scenariusz i raport. Uaktualniono stan projektu i plan. Statystyki zmian są w porównaniu gałęzi.
4. PR #43 scalony po CI. Wyszukiwanie na danych z R2 potwierdzone przez publiczne API RCN dla trzech kategorii. Bieżące Oferty potwierdzone z pięciu dostępnych źródeł. Wyniki, czasy i ostrzeżenie opisano powyżej.
5. `node --test --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 204/204. `node --check scripts/m10-owner-data.mjs` — PASS. Scenariusz Edge — cztery HTTP 200, jedno uruchomienie. Podgląd `/`, `/js/main.js` i `/data/gminy/bdl.json` — HTTP 200.
6. [FAKT] Odbiór dotyczy próby w jednej miejscowości i jednej konfiguracji na kategorię. RCN Word i XLSX wymagają POST, więc nie wywołano ich podczas próby GET. W Ofertach sprawdzono odblokowanie przycisku XLSX po dodaniu pozycji.
7. Zakazane obszary — NIE. Wykonano autoryzowane scalenie #43 i autoryzowane publiczne GET. Bez operacji administracyjnych i wdrożenia.
8. Nie odczytano ani nie zapisano sekretów lub wartości zmiennych środowiskowych.
9. Do odbioru pozostają eksporty na rzeczywistych danych, dostępność Otodom oraz połączenia z docelowego adresu.
10. Kroki dla właściciela podano w sekcji próby ręcznej.
11. Zatrzymanie po lokalnym odbiorze. Szacunek **81/93, około 87%**.
