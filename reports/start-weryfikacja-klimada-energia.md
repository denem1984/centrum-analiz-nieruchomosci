# Weryfikacja nieruchomości w Starcie

[Podgląd lokalny](http://127.0.0.1:8124/#/start) · [Podgląd z danymi przykładowymi](http://127.0.0.1:8124/?start=demo#/start)

## Sprawdzenie ręczne

1. W Starcie wybierz miasto **Olsztyn**, gmina miejska w województwie warmińsko-mazurskim (TERYT 2862011). Ustal lokalizację. Pod formularzem pojawi się „Weryfikacja nieruchomości” z wartościami Powodzie 1/5, Podtopienia 2/5 oraz wynikiem „Spełnia warunek”.
2. Rozwiń „Świadectwo energetyczne” i otwórz wykaz MRiT. Po odnalezieniu właściwego dokumentu podaj jego zakres, adres, numer, daty i dostępne wskaźniki. Wybierz „Zapisz w raporcie”. Można też zapisać „Brak potwierdzonego świadectwa” albo „Nie dotyczy – grunt niezabudowany”.
3. Otwórz zakładkę Raport i pobierz PDF. Obie kontrole są w sekcji „Weryfikacja nieruchomości”, z datami i oznaczeniem braków. Powrót do Startu w tej samej karcie zachowuje zapis. Zmiana lokalizacji lub odświeżenie czyści wpis świadectwa. Dane ze świadectwa pozostają w pamięci karty i pobranym PDF.
4. Wybierz gminę bez wyniku, np. Szczawę. Oczekiwany status to „Do sprawdzenia”. Dla gminy z potwierdzoną zmianą rodzaju, np. Olsztyna w powiecie częstochowskim, wynik pokazuje również historyczny kod TERYT Klimady.

## Dane i reguły

| Funkcja | Dotychczasowy front Centrum | Centrum po zmianie |
|---|---|---|
| Ryzyko powodzi | Brak odczytu Klimada | [GET JSON](https://ryzyko.ios.gov.pl/v1/point/water/flood/risk/rcp85/2041). Sektor `water`, zagrożenie `flood`, wskaźnik `risk`, RCP 8.5, 2041–2050. |
| Ryzyko podtopień | Brak odczytu Klimada | [GET JSON](https://ryzyko.ios.gov.pl/v1/point/water/flooding/risk/rcp85/2041). Te same ustawienia, zagrożenie `flooding`. |
| Świadectwo | Brak weryfikacji | [Publiczny wykaz MRiT](https://rejestrcheb.mrit.gov.pl/wykaz-swiadectw-charakterystyki-energetycznej-budynkow) otwierany przez użytkownika. Formularz przyjmuje ręcznie potwierdzone wartości. |

Odczyt Klimada dotyczy klasy ryzyka **gminy**. Obie klasy 1–3 oznaczają spełnienie warunku. Dowolna klasa 4 lub 5 daje wynik negatywny. Brak danych przy niższej drugiej klasie wymaga sprawdzenia. Używany jest kod kanoniczny dla gmin miejsko-wiejskich, a obok oceny pod starszym kodem widnieje kod użyty w źródle. [Przewodnik Klimada](https://klimada2.ios.gov.pl/wp-content/uploads/2022/12/Ryzyko-zmian-klimatu-przewodnik-uzytkownika-2022.pdf)

Porównano 2479 gmin katalogu ze źródłem. Dla 2391 działa kod aktualny, dla 86 zweryfikowano zmianę typu 2→3. Porównanie sprawdzało zgodność sześciu pierwszych cyfr, nazwy gminy w obu seriach oraz zapis o nadaniu statusu miasta. Szczawa i Grabówka wymagają odrębnego sprawdzenia. [Zasady TERC GUS](https://eteryt.stat.gov.pl/eTeryt/rejestr_teryt/ogolna_charakterystyka_systemow_rejestru/ogolna_charakterystyka_systemow_rejestru.aspx) · [2019](https://eli.gov.pl/eli/DU/2019/1416/ogl) · [2020](https://eli.gov.pl/eli/DU/2020/1332/ogl) · [2021](https://eli.gov.pl/eli/DU/2021/1395/ogl) · [2022](https://eli.gov.pl/eli/DU/2022/1597/ogl) · [2023](https://eli.gov.pl/eli/DU/2023/1472/ogl) · [2024](https://eli.gov.pl/eli/DU/2024/1152/ogl) · [2025](https://eli.gov.pl/eli/DU/2025/1046/ogl)

```powershell
node scripts/start-browser-smoke.mjs --headed --browser "<ścieżka Edge>" --verification
node scripts/combined-report-smoke.mjs --headed --browser "<ścieżka Edge>" --task weryfikacja-klimada-energia
```

Wariant `--verification-live` pozwala na dwa GET-y do wymienionych adresów Klimada. Pozostałe źródła nadal korzystają z atrap. Test eksportu PDF używa fikcyjnego świadectwa, sprawdza zapis w bieżącej lokalizacji i usuwa go po zmianie kontekstu.
