# Odbiór stawek lokali w Analizie RCN

W opublikowanej wersji można pobrać transakcje i otrzymać zerową próbę statystyczną. Audyt filtrów przypisuje różnicę jednemu etapowi przeglądarkowemu. W przypadku zgłoszenia dotyczącego lokali przyczyną jest domyślna kwalifikacja stawek w interfejsie.

Stary Analizator oblicza statystyki lokali z dodatnich stawek zwracanych przez API. Centrum przywraca ten domyślny zakres dla lokali, podając liczbę i źródło stawek bez potwierdzonego przypisania ceny do lokalu. Przełącznik pozwala ograniczyć wynik do stawek potwierdzonych. Dla aktu z potwierdzoną podstawą stawki lokalu obecność powiązanych działek lub budynków nie jest warunkiem kwalifikacji. Źródłowa informacja o akcie mieszanym oraz jawne udziały nadal są uwzględniane.

Adres i parametry wyszukiwania pozostają takie same. Diagnostyka pokazuje oddzielnie lokalne filtry, ręczne pominięcia i kwalifikację ceny do statystyk. Gdy w analizie nie ma stawek, mapa może pokazać transakcje z lokalizacją bez skali ceny. Zakres statystyk zasila też wykresy i eksport.

## Sprawdzenie ręczne

1. W Starcie wybierz miejscowość bez ulicy. Przejdź do Analizy RCN, wybierz Lokale i wyszukaj transakcje.
2. Sprawdź liczbę w tabeli, liczbę stawek i informację o podstawie ceny. Audyt pokazuje wynik filtrów lokalnych oddzielnie od stawek w statystykach.
3. W „Kwalifikacji stawek” wyłącz stawki bez potwierdzenia przypisania ceny. Sprawdź zmianę statystyk i wykresów. Tabela nadal pokazuje znalezione rekordy.
4. Przełącz się na moduł gruntów i sprawdź jego filtry oraz domyślny zakres kwalifikacji. Wróć do Lokali i sprawdź zachowanie wcześniej ustawionego przełącznika.

## Testy

- Testy klasyfikacji używają fikcyjnych danych i obejmują działkę i budynek powiązane z lokalem, cenę aktu bez potwierdzonej podstawy, deduplikację i osobne zasady dla gruntów.
- Test startowy DOM obejmuje domyślną kwalifikację lokali.
- Scenariusze Edge `scripts/rcn-browser-smoke.mjs` i `scripts/rcn-realistic-exports.mjs` sprawdzają oba zakresy statystyk, mapę i eksporty na fiksturach.
- Dwa odczyty publicznej trasy wyszukiwania i porównanie wyniku obliczeń z dotychczasowym Analizatorem zapisano w lokalnym katalogu dowodów. Odczyty wykonano bez operacji zapisu w usługach.
