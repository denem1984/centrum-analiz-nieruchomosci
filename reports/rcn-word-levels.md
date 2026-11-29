# Raporty bez AI i kondygnacje w Wordzie RCN

[Podgląd lokalny](http://127.0.0.1:8092/?start=demo#/start)

Przywrócono raporty sprzed integracji Gemini. Raport RCN nadal powstaje w dotychczasowym generatorze Worda i może zawierać opcjonalną analizę Ofert. W aktualnej aplikacji przeglądarka poprawia wyłącznie stosowane w generatorze określenia kondygnacji. Nie przelicza rekordów ani przedziałów. Działki i Gminy używają wcześniejszych PDF-ów, a raport zbiorczy jest w formie z PR #37. Próba dostawców jest zamknięta i miała zero wywołań.

## Stary front i obecna aplikacja

| Cel | Stary front lub generator | Centrum i dowód |
|---|---|---|
| Raport Word RCN | `static/app.js:2555–2559`: POST `/api/export_current.docx`, JSON `{ records, params }`, odpowiedź DOCX. `main.py:10423–10445`: etykiety przedziałów. `main.py:11387–11396`: nagłówek „Piętro” w tabeli. [Front](https://github.com/denem1984/rcn-web-app/blob/85cb2f91348e10fc1fa3491c5e4e0c07b4a952bb/static/app.js#L2555) · [Generator](https://github.com/denem1984/rcn-web-app/blob/85cb2f91348e10fc1fa3491c5e4e0c07b4a952bb/main.py#L10423) | Jak dotąd POST z tymi samymi polami i formatem, sprawdzonymi w `tests/rcn.test.mjs` i na przechwyconym eksporcie w Edge. Lokalna poprawka zmienia tekst wewnątrz `word/document.xml`. „Kondygnacje 1–2”, „Kondygnacje 3–4” i „Kondygnacja 5 lub wyższa” występują w opisie i tabelach. Liczby, zakresy, style i pozostałe części pakietu pozostają. |
| Dodatek ofertowy | Opcja z PR #36, dodawana do gotowego DOCX w przeglądarce. | Test Edge wygenerował standardowy Word i Word z Ofertami. Dodatek nadal zaczyna się na osobnej stronie. |

## Test ręczny właściciela

1. W podglądzie wyszukaj **Olsztyn** w Start i wybierz miejski SIMC `0964465`.
2. Przejdź do **RCN → Lokale**, kliknij **Szukaj**, a następnie **Raport Word**. Przykładowy plik zawiera tekst „Kondygnacja przykładowego lokalu · 1”.
3. Opcjonalnie wyszukaj mieszkania w **Ofertach**, wróć do RCN i zaznacz dołączenie analizy Ofert. Ponownie pobierz Word.
4. Przy odbiorze na własnych danych wybierz lokale ze znanymi kondygnacjami i sprawdź grupy w opisie oraz nagłówek w tabeli transakcji najbardziej zbliżonych. Porównaj zapisane wartości z tabelą programu i uważaj na różnicę między kondygnacją a numerem piętra.

## RAPORT dla kierownika

1. **Status — WYKONANE do odbioru lokalnego.** Wycofano integrację raportów z Gemini i poprawiono terminologię Worda RCN.
2. `centrum-analiz-nieruchomosci`, `fix/rcn-word-condygnacje`, baza `eaf2669`. [Porównanie](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/rcn-word-condygnacje)
3. 28 plików, +174/−1107 linii. Zmiany obejmują odwrócenie PR #39, moduł Word RCN, dane demonstracyjne, testy przeglądarkowe i dokumentację zakresu.
4. Przekazanie formularza, lokalny eksport, poprawka etykiet i zachowanie wartości przeszły kontrolę na atrapach. Pakiet z poprawioną etykietą zachował zawartość arkusza stylów. Trasa i plik stylów dawnego Gemini zwracają HTTP 404. Podgląd jest dostępny.
5. `node --test` — 204 testy. `rcn-offers-report-smoke` — PASS. `rcn-browser-smoke` — eksport Word i asercje DOCX przeszły. Starszy scenariusz szerokiej regresji zakończył się później na asercji domyślnego promienia w module gruntu. W teście ustawiono wymagany promień jawnie. Nie ponawiano całego scenariusza po wyczerpaniu czterech uruchomień Edge. `render_docx.py` nie znalazł LibreOffice. Użyto Worda w trybie odczytu i PDFium do kontroli wizualnej próbek.
6. [FAKT] Porównanie dotyczy kodu źródłowego i atrap eksportu. Nie wywoływano wdrożonego API RCN. Termin poprawiono w głównej treści Worda po jego odebraniu.
7. Zakazane obszary — NIE. Nie zmieniano repozytoriów źródłowych ani wdrożeń.
8. Nie odczytywano ani nie zapisywano wartości sekretów i konfiguracji.
9. Otwarty pozostaje odbiór rzeczywistego Worda z danymi właściciela.
10. Test ręczny jest opisany powyżej.
11. Kontynuacja po odbiorze. Nowy zakres daje szacunek 80/93, około 86% projektu.
