# Odbiór raportu zbiorczego M9c

[Podgląd przykładowy](http://localhost:8089/?start=demo#/start) · [Tryb danych rzeczywistych](http://localhost:8089/#/start).

## Test ręczny

1. W **Start** wybierz **Działka** i wpisz `286201_1.0001.12/3`. Zaznacz **Uzupełnij miejscowość i ulicę**, wyszukaj **Olsztyn** i wybierz **SIMC 0964465**. Ulicę zostaw pustą. Kliknij **Ustal lokalizację**.
2. Otwórz **Raport**. Pięć sekcji ma status **Do wykonania**. Przyciskiem PDF można pobrać zestawienie aktualnego stanu również przed uzupełnieniem wszystkich sekcji.
3. Przejdź do **Działki** i poczekaj na przykładowy obrys. W **RCN** wyszukaj lokale, w **Ofertach** wyszukaj mieszkania, w **Podobnych** kliknij **Wczytaj przykład**, a w **Gminach** kliknij **Oblicz podobieństwo**.
4. Wróć do **Raportu**. Przykład obejmuje **12 transakcji**, **5 ofert**, **3 położenia porównawcze** oraz ranking **2478 gmin**. Działki w demo i Oferty z jednym niedostępnym portalem mają status **Dane niepełne**. Gminy używają publicznego pliku GUS BDL za 2025 r.
5. Kliknij **Pobierz PDF**. Sprawdź lokalizację, pięć sekcji, opisy źródeł i osobne statystyki ofert i transakcji. Użyj **Wyczyść** i potwierdź, że raport czeka na nową lokalizację.

## Zakres

Raport korzysta z ostatnich dostępnych wyników dla bieżącej lokalizacji w tej karcie. Zmiana lub wyczyszczenie lokalizacji, przeładowanie strony i osobna karta zaczynają nowe zestawienie. Moduły udostępniają podsumowania, identyfikatory i zastosowany zakres, a PDF zachowuje te same dane i statusy. Podobne prezentują liczebność i zakres odległości w linii prostej. Gminy pokazują wiodące trzy pozycje, profil i rok danych. Działki prezentują identyfikator i dostępne informacje ewidencyjne. Wskaźniki cen RCN i Ofert zachowują własne podstawy i próby.

| Operacja | Stary front i rewizja | Raport zbiorczy |
|---|---|---|
| RCN i Oferty | RCN `85cb2f9`, `static/app.js:945–1017,2239`, GET `/api/search`. Oferty `596451b`, `index.html:84–91`, GET `/api/live/combined`. JSON, filtry i CRS opisane w macierzach. | Podsumowuje wynik już uzyskany w dedykowanej zakładce. Otwarcie Raportu i pobranie PDF korzystają z pamięci tej karty. |
| Działki i Podobne | Działki `a1aa39d`, `index.html:560`, publiczne ULDK i KIEG. Podobne mają własne wyszukiwanie położenia opisane w macierzy. | Raport korzysta z obrysu, odczytu EGiB i odległości przygotowanych przez moduły. Brak nowego żądania i przeliczenia odległości podczas eksportu. |
| Gminy i PDF | Gminy używają pliku danych GUS BDL w Centrum. Inne raporty PDF korzystają z przypiętej biblioteki jsPDF i fontu Noto Sans. | Raport zbiorczy pobiera lokalną bibliotekę i font przy eksporcie. Dochodzi lokalna ścieżka widoku `#/raport`. |

[Dokładne adresy i formaty RCN](../docs/parity-rcn.md) · [Oferty](../docs/parity-oferty.md) · [Działki](../docs/parity-dzialki.md) · [Podobne](../docs/parity-podobne.md).

## RAPORT dla kierownika

1. **Status — WYKONANE.** Raport zbiorczy jest gotowy do odbioru lokalnego.
2. `centrum-analiz-nieruchomosci`, gałąź `feat/m9c-combined-report`, baza `463464b`, implementacja `3c6972e`. [Scalony PR #35](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/35) · [Scalony PR #36](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/36) · [PR #37 do odbioru](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/37)
3. Implementacja i dokumentacja objęły 24 pliki, `+726/−22` linii. Zmieniono router, rejestr i adaptery pięciu modułów, dodano widok Raportu, eksport PDF, testy i dokumentację.
4. Spełniono kryteria zebranych pięciu sekcji, zgodności kontekstu, dołączania częściowych wyników, odrębnych statystyk cen i resetu po zmianie lokalizacji. Test z atrapą DOM uruchamia nowy widok.
5. `node --test` — 200/200. Scenariusz `scripts/combined-report-smoke.mjs` uruchomiono trzy razy, ostatnie dwa zakończyły się PASS. Zero wysłanych żądań zewnętrznych. PDF odczytano i wyrenderowano PDFium. Obejrzano PDF oraz widok desktop i mobilny.
6. [FAKT] Pierwszy smoke ujawnił reset analizowanej działki przy ładowaniu przykładów w Podobnych. Poprawka zachowuje działkę ze Startu i używa innej działki jako przykładu porównawczego.
7. Zakazane obszary — NIE. Wykonano dwa scalenia zatwierdzone przez właściciela. Etap M9c pozostaje do odbioru.
8. Wartości sekretów i zmiennych środowiskowych pozostały poza zakresem pracy.
9. Odbiór z rzeczywistymi danymi pozostaje otwarty. Test końcowy korzystał z lokalnych danych demonstracyjnych i pliku GUS BDL.
10. Test ręczny znajduje się powyżej. Scenariusz przeglądarkowy można uruchomić z katalogu projektu.
11. Po odbiorze pozostają aktualniejszy podkład mapowy, raporty Gemini i końcowa regresja. Szacunek projektu to 79/102 punkty, około 77%.

```powershell
node scripts/combined-report-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```
