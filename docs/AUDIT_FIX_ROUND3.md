# Naprawy po audycie f5f7bcc

Stan etapu A–B. Punktem odniesienia audytu jest `f5f7bcc`, a bazą zmian Centrum `1ffcf70`. Odbiór rzeczywistych danych jest zaplanowany po wdrożeniu. [Materiały audytu](AUDIT_PACKAGE.md).

| Ustalenie | Plan i zależności | Dowód i status |
|---|---|---|
| P1-1 — statystyki gruntu zabudowanego z 3/237 | C2: wspólne progi liczebności 2/3/9/10, wspólne dane w UI i eksportach | Oczekuje na PR Centrum po odbiorze A–B. |
| P1-2 — nieznany pełny skład transakcji | B i C: najpierw dostępność potwierdzonego zakresu w istniejącej odpowiedzi, potem kwalifikacja stawek w Centrum | [FAKT] Osobny PR i powtarzalne próby lokalne fikcyjnych danych. [NIEZWERYFIKOWANE] Rzeczywiste pokrycie potwierdzonymi danymi. [Kontrakt](api-rcn-fields.md). |
| P2-1 — lokale | C1: kwalifikacja jednego lokalu i aktów wielolokalowych, osobne klasy i porównanie po włączeniu niepotwierdzonych | Historyczne 782 odrzucone z braku potwierdzenia ceny i 2 konflikty z 2 570 rekordów. Oczekuje na nowe dane. |
| P2-2 — przyjęte Oferty | D: sumowanie właściwych etapów i kontrola zgodności per portal | Oczekuje na odrębny PR i cztery próby na żywo. |
| P2-3 — nagłówki i CSP | E: instrukcja ustawień nagłówków i lokalna próba egzekwowania, produkcja nadal Report-Only | Oczekuje na odrębny PR i próbę po zmianie nagłówków przez właściciela. |
| P2-4 — pliki RCN | F1 po C: realistyczne fikstury Word, XLSX i PDF z oceną stron oraz porównaniem liczebności | Oczekuje na odrębny PR i zestaw plików. |
| P3 — teren, Gminy i wersja | F2: wysokość 0 m, odstęp próbek, percentyle bez braków i źródło etykiety wydania | Oczekuje na odrębny PR. |

### Macierz zakresu ceny

| Przypadek | Oczekiwanie przy potwierdzonym wykazie | Stan |
|---|---|---|
| Jedna działka 500 m², 300 tys. zł | 600 zł/m² | Dowód fikcyjny |
| Działki 500 + 700 m², 300 tys. zł | 250 zł/m², także po wybraniu jednej działki | Dowód fikcyjny |
| Grunt z budynkiem 100 m², 600 tys. zł | 6 000 zł/m² użytkowej, cena obejmuje grunt | Dowód fikcyjny w istniejącej odpowiedzi |
| Dwa budynki 100 + 150 m², 1 mln zł | 4 000 zł/m² użytkowej | Dowód fikcyjny |
| Jeden lokal 50 m², 300 tys. zł | 6 000 zł/m² przy potwierdzonej jednej sprzedaży | Dowód fikcyjny |
| Dwa lokale 50 + 70 m², 480 tys. zł | 4 000 zł/m² w jednej obserwacji aktu, także przy filtrze wybierającym jeden lokal | Dowód fikcyjny w istniejącej odpowiedzi |
| Lokal z garażem lub komórką, akt mieszany grunt + lokal, zabudowany + niezabudowany | Sama cena aktu, poza stawkami | Dowód fikcyjny |
| Udział 1/2, 3/4 albo inny ułamek | Wykluczenie z porównania pełnych praw. Nieznany udział pozostaje niepotwierdzony. | Dowód fikcyjny |
| Brak powierzchni, niepoprawna cena albo sprzeczne powtórzenie | Oznaczenie powodu i brak potwierdzonej stawki. Identyczny duplikat jest liczony raz. | Dowód fikcyjny |

### Kolejność

1. Odebrać źródło potwierdzenia pełnego składu aktu oraz uzyskać przykład referencyjny. Nowe pola są opcjonalne i nie wymagają zmiany żądań Centrum.
2. Przygotować PR zastępujący #77. Scalenie i wdrożenie dostawcy danych wykonuje właściciel przed wdrożeniem Centrum.
3. Po wdrożeniu porównać dane dla trzech typów nieruchomości przez istniejące zapytania Centrum. Dopiero wtedy uzupełnić wyniki przed i po, mediany i rozbieżności dla żywych prób.
4. Odnotować oddzielne PR Ofert, nagłówków, eksportów i drobnych poprawek. Dowody właściciela pozostają w katalogach lokalnych, do paczki trafiają fikstury i zbiorcze liczby.

[Stan projektu](PROJECT_STATE.md) · [Przewodnik odbioru](REVIEW_GUIDE.md).
