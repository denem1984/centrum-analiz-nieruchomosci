# Oczekiwanie na wczytanie warstw przed zapisem mapy w PDF

## RAPORT dla kierownika

1. **Status — WYKONANE lokalnie.** Podgląd na porcie 8130.
2. **Rewizja.** Centrum, `fix/pdf-czekaj-na-warstwy`, baza `d5327f4`. Rewizja końcowa, zmienione pliki i liczba linii są w PR.
3. **Zmiany.** Panel raportu korzysta z osobnych stanów podkładu, EGiB, planowania i warstw tematycznych dla bieżącego widoku. Obie strony porównania archiwalnego rozliczają się oddzielnie. Pusty render przy nieobsługiwanej skali dostaje informację o wymaganym przybliżeniu dla numerów EGiB i archiwum HD w porównaniu.
4. **Kryteria.** W Edge na danych rzeczywistych zapis zaczekał na kontury działek i MPZP, zakończył się po wczytaniu ich kafelków i zachował popup. W lokalnym PDF wskazano uzupełniający WMS gminy 143404 jako niedostępny. Test z fiksturą zatrzymał zapis w stanie ładowania, potem wznowił go i pobrał prawidłowy PDF.
5. **Komendy.** `node --test --test-concurrency=2 --test-reporter=spec scripts/*.test.mjs tests/*.test.mjs` — 229/229, w tym start aplikacji z atrapą DOM. `node scripts/browser-smoke.mjs --headed --browser <Edge> --planning-presentation --task pdf-warstwy` — 19/19. `node .local/diag-marki.mjs` odtworzył zachowanie opublikowanej wersji. `node .local/test-pdf-wait.mjs` pobrał PDF w Edge z lokalnej wersji na danych rzeczywistych. Sprawdzono pobrany plik za pomocą `pdfinfo` oraz obejrzano stronę wyrenderowaną przez `pdftoppm`.
6. **[FAKT] Diagnoza.** Poprzedni eksport pobierał stan raz, zaraz po kliknięciu, i robił zrzut bez oczekiwania. Na Renderze bezpośrednio przed zapisem było 20/20 kafli OpenStreetMap, 5/20 konturów i 0/4 kafli MPZP. Po około 5 sekundach kontury i cztery kafle MPZP były wczytane. MPZP nadal zgłaszał brak uzupełnienia. W osobnej próbie katalog zgłoszonego WMS dla TERYT 143404 odmówił połączenia. W próbie Edge ten host znajdował się poza listą żądań testu. KIMPZP i WMS Marek zwróciły obrazy. Stan z pierwotnego PDF można odtworzyć jako mechanizm, ponieważ jego ogólny komunikat nie zawierał danych diagnostycznych. Nowy zapis nie dodaje adresów ani parametrów HTTP.
7. **Zakazane obszary — NIE.** Zmiany tylko w Centrum. Próby na danych rzeczywistych użyły publicznych GET.
8. **Sekrety.** Żadnych nie odczytano ani nie zapisano. Dane testowe właściciela pozostają w katalogach ignorowanych przez Git.
9. **Ograniczenia.** Oczekiwanie kończy się najpóźniej po 42 sekundach. Jeśli źródło jest nadal niedostępne, raport zachowuje dostępny obraz i wymienia problem. Licznik wczytanych obrazów opisuje transport kafli. Kafel może być przezroczysty w miejscu bez rysunku planu.
10. **Test właściciela.** W Analizie działki włącz MPZP i kontury działek. Otwórz popup i od razu wybierz „Dodaj widok mapy do raportu”. Sprawdź, czy status wymienia oczekujące warstwy, a licznik zapisanych widoków wzrasta dopiero po ich wczytaniu lub po limicie. Pobierz PDF i obejrzyj popup oraz ewentualny opis braków.
11. **Następny krok.** Lokalny odbiór właściciela.
