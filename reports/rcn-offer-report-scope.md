# Zakres Ofert w raporcie Word RCN

Opcja **Dołącz analizę ofert do raportu Word** pozwala wybrać **Wszystkie wyniki** lub **Tylko zaznaczone**. Liczby obok opcji pozwalają porównać zakresy. Gdy nie ma zaznaczeń, wybranie drugiego zakresu wymaga powrotu do tabeli Ofert. Sam Word RCN nadal można pobrać po wyłączeniu dołączania ofert.

Raport pokazuje zakres, liczbę ofert oraz statystyki cen obliczone dla tej próby. Zachowuje oddzielną stronę i stopkę Ofert. Aplikacja składa dodatek lokalnie z podsumowania. Żądanie eksportu RCN zachowuje dotychczasowe parametry i zawiera transakcje RCN. Raport zbiorczy nadal używa pełnego wyniku Ofert.

Dodatek zawiera tabelę filtrów i liczebności próby, tabelę średnich i median oraz wykresy słupkowe rozkładu cen całkowitych i cen za m². Wykresy wykorzystują tylko prawidłowe ceny. Tabela podaje oddzielną liczebność użytych cen dla każdej miary. Układ oparto na stylach głównego raportu RCN.

## Sprawdzenie ręczne

1. W [lokalnym podglądzie demonstracyjnym](http://127.0.0.1:8124/?start=demo#/start) wybierz Olsztyn i zatwierdź miejscowość.
2. W RCN wyszukaj lokale mieszkalne. W Ofertach wyszukaj mieszkania i zaznacz dowolne dwie z pięciu ofert.
3. Wróć do RCN. Włącz dołączanie Ofert, wybierz **Wszystkie wyniki** i pobierz Word. Następnie pobierz raport w wariancie **Tylko zaznaczone**.
4. Sprawdź zakres, liczebność i medianę ceny za m² na stronie „Analiza cen ofertowych”. Odznacz wszystkie oferty i sprawdź, czy przy eksporcie wybranego zakresu pojawia się prośba o zaznaczenie.

Test startowy z atrapą DOM wchodzi w skład `node --test --test-concurrency=1 scripts/*.test.mjs tests/*.test.mjs`. Test Edge pobiera trzy warianty DOCX, sprawdza statystyki, stopkę, odrzucenie pustego wyboru i wyzerowanie zaznaczeń po nowym wyszukiwaniu. Blokuje połączenia poza lokalnym serwerem.

```powershell
node scripts/rcn-offers-report-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --task rcn-offer-report-scope
```
