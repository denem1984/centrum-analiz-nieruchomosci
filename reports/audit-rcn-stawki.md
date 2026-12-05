# Kwalifikacja stawek RCN po audycie

## Macierz przypadków

| Przypadek | Oczekiwanie i przykład z fikstury |
|---|---|
| Akt z jedną działką | Cena przypisana działce 20 000 zł ÷ 100 m² = 200 zł/m². Cena o zakresie aktu wymaga udowodnienia zakresu. |
| Akt wielodziałkowy | Dwie odrębne ceny 20 000 zł ÷ 100 m² i 135 000 zł ÷ 900 m² dają dwa wyniki. Kwota 155 000 zł ÷ 100 m² nie daje porównywalnej stawki. |
| Akt z kilkoma nieruchomościami | Kwota aktu nie jest przypisywana poszczególnym lokalom lub działkom. Brak potwierdzenia pełnego składu transakcji grunt–budynki oznacza wykluczenie. |
| Kilka budynków | Przy potwierdzeniu zakresu 900 000 zł ÷ (100 + 80) m² = 5000 zł/m². Gdy brakuje powierzchni budynku, stawka jest wykluczona. |
| Udział | 1/2, 3/4 i inne udziały częściowe są wykluczane. |
| Brak powierzchni, cena 0 lub ujemna | Wykluczenie z przyczyną. |
| Powtórzenie | Jeden wynik dla tej samej sprzedaży tego samego obiektu; przy sprzecznych podstawach wykluczenie całej grupy. |
| Lokal | 370 000 zł ÷ 50 m² = 7400 zł/m² przy cenie przypisanej lokalowi. Cena nieruchomości lub aktu wymaga potwierdzenia zakresu. |
| Grunt niezabudowany | Cena działki i powierzchnia konturu w m². |
| Grunt zabudowany | Stawka pomocnicza wymaga pełnego zakresu aktu oraz pełnej podstawy powierzchniowej. Dotychczasowa odpowiedź może potwierdzać kompletność wyłącznie w obrębie wyniku wyszukiwania. |

[FAKT] Przyjęto tolerancję pół grosza na 1 m² oraz względną składową błędu arytmetyki zmiennoprzecinkowej. Dotychczasowa tolerancja 0,51 zł/m² dopuszczała błąd 50% przy stawce 1 zł/m². Zaokrąglenie 100 ÷ 3 do 33,33 zł/m² nadal przechodzi test.

[FAKT] Na fiksturze test Edge potwierdza 11 kwalifikowanych pozycji w tabeli, statystykach, liczniku mapy i żądaniu XLSX zamiast 12 pozycji z jedną mylącą stawką. Ręczne „Pomiń” pozostaje odwracalne w tabeli i natychmiast zmienia listę analizowaną. W testach plików odpowiedzi serwera eksportu zostały zastąpione atrapami. Publiczny pomiar produkcji i szczegóły źródła są w lokalnej paczce audytowej.

## Odbiór

Uruchom aplikację lokalnie w trybie demo RCN. Wyszukaj grunty niezabudowane Olsztyna. Sprawdź licznik wykluczeń, medianę oraz liczebność na mapie. Zaznacz „Pomiń” i porównaj liczebność wykresu i eksportu. Produkcyjny backend RCN pozostaje w gestii właściciela.
