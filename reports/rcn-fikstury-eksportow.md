# Odbiór eksportów RCN na fikcyjnych danych

**Status** — zakończony. Gałąź `test/rcn-fikstury-eksportow` opiera się na `490ee6c`, ponieważ testy wymagają klas stawek oraz progów liczebności. Po akceptacji najpierw [PR #95](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/95), potem PR z tymi testami.

## Próba

Fikstura zawiera 48 lokali z 12 miesięcy, czterech ulic, dwóch segmentów rynku i sześciu kondygnacji. Klasy to 8 stawek potwierdzonych, 32 niepotwierdzone i 8 wykluczonych aktów mieszanych. Próbę Ofert stanowi 12 fikcyjnych ogłoszeń z pięciu portali. W wariancie zaznaczonym użyto czterech ogłoszeń. Wszystkie dane, schemat mapy i odpowiedzi usług są fikcyjne. Wykres dynamiki pochodzi z bieżącego wykresu RCN w przeglądarce.

| Próba | Liczba | Mediana zł/m² | Średnia zł/m² |
| --- | ---: | ---: | ---: |
| Potwierdzone RCN | 8 | 7 875 | 7 875 |
| RCN z niepotwierdzonymi | 40 | 10 437,50 | 10 325 |
| Wszystkie Oferty | 12 | 10 190 | 10 190 |
| Zaznaczone Oferty | 4 | 10 010 | 10 055 |

[FAKT] Stan RCN w tabeli, na mapie, na wykresie, w żądaniach Word i w XLSX odpowiadał wybranej próbie. W Word i XLSX z ośmioma stawkami widoczne jest ostrzeżenie o małej próbie. Każdy Word zawiera jedną legendę pod mapą. Skrajne wartości wynoszą odpowiednio 7 000–8 750 i 7 000–12 875 zł/m². Dodatek Word osobno liczy cenę całkowitą i cenę za m², ma cztery tabele, w tym dwa wykresy słupkowe, i własną stopkę.

[FAKT] Oba XLSX RCN mają po sześć arkuszy oraz zamrożony nagłówek w każdym arkuszu. Liczby i formaty zachowały typ. Arkusz `AUDYT_RCN` zawiera 48 wierszy danych. Wykluczone akty mają pustą stawkę i powód. W XLSX Ofert zgodne są cztery zaznaczone wiersze, typy komórek, formaty liczb i szerokości. Arkusz Ofert ma filtr i **brak zamrożonego nagłówka**. Wszystkie trzy skoroszyty zawierają wartości, bez formuł i bez komórek błędów.

## Oględziny 12 stron

Trzy pliki DOCX otwarto w Microsoft Word i zapisano jako PDF do renderu. Pliki PDF zamieniono na PNG. Na wszystkich stronach odczytano polskie znaki i naliczono zero znaków poza obrębem strony. Każdą stronę poniżej obejrzano osobno.

| Plik i strona | Oczekiwane | Zaobserwowane |
| --- | --- | --- |
| Word bez Ofert, 1 | Klasy, próba 8, wykres | Widać ostrzeżenie, średnią i medianę 7 875 oraz trend z dwóch miesięcy. Długie etykiety tabeli kwalifikacji są ciasne przy linii kolumny. |
| Word bez Ofert, 2 | Mapa, legenda, osiem wierszy | Mapa i legenda pozostały razem. W tabeli widać „Kondygnacja” oraz wszystkie 8 lokali. Stopka kończy się 2 / 2. |
| Word ze wszystkimi Ofertami, 1 | Klasy, 40 stawek i porównanie prób | 40 stawek, mediana 10 437,5 i średnia 10 325. Wykres ma 10 miesięcy. Najdłuższe etykiety dochodzą do linii kolumny. |
| Word ze wszystkimi Ofertami, 2 | Mapa, legenda większej próby, początek tabeli | Widać punkty, skalę od 7 000 do 12 875 oraz pełny nagłówek. Wiersze kończą się przed stopką. |
| Word ze wszystkimi Ofertami, 3 | Ciąg dalszy i powtórzenie nagłówka | Nagłówek powtórzony. Ostatni lokal ma stawkę 12 875. Wolne miejsce przed wymuszoną nową stroną dodatku. |
| Word ze wszystkimi Ofertami, 4 | Tabele i wykresy dla 12 ofert | Średnia i mediana 10 190. Dwa kompletne wykresy. Stopka portali i numer 4 z 4. |
| Word z zaznaczonymi Ofertami, 1 | Te same dane RCN dla próby 40 | W części transakcyjnej nadal widać 40 stawek i medianę 10 437,5. Wykres i stopka RCN są widoczne. |
| Word z zaznaczonymi Ofertami, 2 | Mapa i legenda RCN | Mapa i skala cen pozostały razem, a tabela ma pełny nagłówek i margines pod ostatnim wierszem. |
| Word z zaznaczonymi Ofertami, 3 | Kontynuacja tabeli | Nagłówek „Kondygnacja” powtórzony. Jest wiersz końcowy i stopka 3 / 4. |
| Word z zaznaczonymi Ofertami, 4 | Tabele i wykresy dla 4 z 12 ofert | Mediana 10 010 i średnia 10 055. Dwa wykresy zmieściły się na stronie ze stopką portali. |
| PDF zbiorczy, 1 | Weryfikacja miejscowości i RCN | Weryfikacja poprawnie sygnalizuje niedostępność w fiksturze. Tabela pokazuje 40 stawek i trzy klasy. |
| PDF zbiorczy, 2 | Ciąg dalszy RCN i Oferty | Nagłówek tabeli został powtórzony. Statystyki i wykres dla wszystkich 12 Ofert zmieściły się na stronie. Inne analizy są pominięte. |

## Odtworzenie i ograniczenia

```powershell
node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs
node scripts/rcn-realistic-exports.mjs --headed --browser "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

[FAKT] 259 testów automatycznych. Końcowy test w Edge z oknem przeszedł dla trzech Wordów, dwóch XLSX RCN, XLSX Ofert i PDF zbiorczego. Pliki, zrzuty i licznik są w ignorowanym `.local-results`. Scenariusz przechwytuje wszystkie żądania spoza lokalnego podglądu. Budżet czterech uruchomień przeglądarki wykorzystano bez wysłania żądań do zewnętrznych usług aplikacji. Żadne ścieżki ani parametry używane przez frontend się nie zmieniły. [Macierz RCN](../docs/parity-rcn.md) · [Macierz Ofert](../docs/parity-oferty.md).

[NIEZWERYFIKOWANE] Rzeczywisty produkcyjny generator Worda i rzeczywiste akty. Bazowy Word zbudowano jako fiksturę z rzeczywistym formatem OOXML, tabelami, rastrem oraz stopką. Po odebraniu pliku pracuje ten sam kod frontendu, który obsługuje odpowiedź API. Panele usług, dane właściciela, konfiguracja produkcyjna i sekrety pozostawały poza zakresem. Na Renderze obowiązuje decyzja o trybie Report-Only.
