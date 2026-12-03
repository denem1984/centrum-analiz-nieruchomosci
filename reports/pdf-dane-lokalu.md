# RAPORT dla kierownika

1. **Status — WYKONANE.** Lokalny odbiór funkcji.
2. **Rewizje.** Centrum, `feat/pdf-dane-lokalu` od `e074585`. [Gałąź i rewizja końcowa](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/pdf-dane-lokalu).
3. **Zmiany.** Aplikacja +144/−25 w weryfikacji Startu, danych, interfejsie i generatorze PDF Działek oraz ich CSS. Testy +187/−5 w trzech plikach. Dokumentacja w D61, kolejce i tym raporcie.
4. **Kryteria.** Test DOM potwierdził zmianę numeru lokalu bez zmiany kontekstu i adresu URL. Edge z fiksturami potwierdził punkt adresowy, dodanie działki przez menu mapy, domyślne zaznaczenie i oba eksporty. Odczyt tekstu oraz render obu PDF potwierdziły adres, Klimadę, wskaźnik EP, jawne braki i kolejność sekcji przed mapą.
5. **Komendy.** `node --test --test-concurrency=2 scripts/*.test.mjs tests/*.test.mjs` → 231/231, 3,06 s. `node scripts/combined-report-smoke.mjs --headed --browser "<Edge>" --task pdf-dane-lokalu` → PASS końcowy, brak żądań do zewnętrznych usług. `pdftoppm -r 115 -png` dla obu plików. Podgląd i sprawdzone zasoby HTTP 200.
6. **Założenia.** [FAKT] Numer lokalu pozostaje w pamięci bieżącej karty do zmiany adresu. Gdy świadectwo zapisano dla innego numeru lokalu, PDF podaje komunikat bez jego wskaźników. Wynik dotyczy danych testowych.
7. **Zakazane obszary.** NIE.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano. Skan plików i historii zakończony kodem 0.
9. **Otwarte kwestie.** Weryfikacja rzeczywistej nieruchomości przez właściciela.
10. **Odbiór ręczny.** [Podgląd](http://127.0.0.1:8135/#/start). Ustal adres budynku w Starcie. Wpisz numer lokalu w „Weryfikacja nieruchomości” i zapisz wskaźniki. W Analizie działki wskaż działkę, dodaj ją do raportu przez menu mapy i znajdź „Dołącz dane lokalu ze Startu”. Porównaj PDF po zaznaczeniu i odznaczeniu opcji.
11. **Następny krok.** Decyzja właściciela po odbiorze lokalnym.
