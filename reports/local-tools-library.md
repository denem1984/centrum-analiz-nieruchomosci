# Narzędzia

[Podgląd lokalny Narzędzi](http://127.0.0.1:8124/?start=demo#/narzedzia)

1. W zakładce **Narzędzia** wpisz wspólny kod ustalony przez właściciela. Ten sam kod jest wymagany także na nowym komputerze, po przeładowaniu strony i po kliknięciu **Zablokuj**.
2. Kliknij **Dodaj narzędzie**, wpisz nazwę i wybierz **Plik HTML** lub **Link do aplikacji**. Pole pliku otwiera systemowe okno wyboru pliku. Nazwę można uzupełnić też po wybraniu pliku.
3. Zapisz pozycję. Kliknięcie nazwy uruchamia plik w odizolowanej ramce. Zapisany link otwiera się w nowej karcie. Przycisk **Pobierz HTML** pozwala otworzyć kopię samodzielnie, gdy potrzebna jest funkcja niedostępna w ramce.

Biblioteka jest przechowywana w IndexedDB w bieżącym profilu i pod bieżącym adresem aplikacji. Na innym komputerze lub po przejściu z lokalnego podglądu na adres Render dodaj pliki i linki ponownie. Kod jest jawnie zapisany w aplikacji i blokuje dostęp przez interfejs. Pliki w pamięci przeglądarki nie są szyfrowane. Nie ma potrzeby publikacji importowanych plików HTML.

Scenariusz z atrapą DOM sprawdza start zakładki z aktywną blokadą. Test Edge sprawdza poprawny i błędny kod, ponowne otwieranie po przeładowaniu, zgodność z biblioteką z poprzedniej wersji, wybór pliku, nazwę, walidację linku i izolację HTML.

```powershell
node scripts/tools-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```
