# Komunikaty o ograniczeniach w aplikacji

1. **Status:** etap do odbioru lokalnego.
2. **Kod:** baza `c215e95`. [Zmiany względem main](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...fix/komunikaty-poza-raportami).
3. **Zakres:** panel eksportu i PDF Analizy działki, raport zbiorczy, eksporty RCN i PDF Gmin.
4. **[FAKT]** Analiza działki pokazuje przy dodaniu widoku komunikat na środku mapy. Szczegóły są dostępne po rozwinięciu pozycji w roboczej liście. Raport zbiorczy pokazuje ograniczenia przy wynikach modułów. Eksporty zachowują dane, statystyki, rzeczywisty zakres, legendy i obrysy. Brak wartości w polu danych pozostaje widoczny jako element tabeli.
5. **Kontrole:** `node --test scripts/*.test.mjs tests/*.test.mjs`, `node scripts/browser-smoke.mjs --headed --report-pdf --task raporty-komunikaty` oraz `node scripts/combined-report-smoke.mjs --headed --browser "<Edge>" --task raporty-komunikaty --csp-report-only`. Obejrzano komunikat na mapie i wszystkie strony kontrolnych PDF. Test zbiorczy objął także Word RCN z Ofertami i XLSX Ofert. Osobny scenariusz realistycznego RCN przerwał błąd CDP w obsłudze atrapy żądania, a test skoroszytu RCN działa w zestawie jednostkowym.
6. **[FAKT]** Popup z danymi planistycznymi nadal jest widoczny na obrazie w PDF. Statusy odczytu i kontrolki interfejsu nie przechodzą do obrazu. Przy pominięciu rastra WroSIP w PDF nie ma jego legendy ani nazwy w wykazie warstw obrazu.
7. **Zakres operacyjny:** zmiana w Centrum, bez wdrażania i bez zmian usług źródłowych.
8. **Dane:** scenariusze przeglądarkowe i jednostkowe używają fikstur. Skany sekretów plików i historii są częścią odbioru.
9. **Zależności:** etap bazuje na scalonym PR #109. Bez nowych żądań sieciowych.
10. **Odbiór ręczny:** w Analizie działki włącz mapę własności WroSIP dla obszaru powiatu wrocławskiego i kliknij „Dodaj widok mapy”. Sprawdź komunikat na mapie oraz rozwijaną pozycję „Ograniczenia zapisu”. Pobierz PDF i sprawdź, czy dokument zachował dostępny obraz z obrysami. W zakładce Raport sprawdź „Ograniczenia danych” przy wyniku częściowym.
11. **Następny krok:** zatwierdzenie podglądu przez właściciela.
