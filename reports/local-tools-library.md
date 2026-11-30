# Narzędzia

[Podgląd lokalny Narzędzi](http://127.0.0.1:8124/?start=demo#/narzedzia)

1. W zakładce **Narzędzia** wpisz wspólny kod ustalony przez właściciela. Ten sam kod jest wymagany także na nowym komputerze, po przeładowaniu strony i po kliknięciu **Zablokuj**.
2. Sekcja **Wspólne narzędzia** pokazuje pięć opublikowanych stron na każdym komputerze. Kliknięcie nazwy otwiera stronę w osobnym oknie, jeśli przeglądarka na to pozwala.
3. Aby zapisać własny adres, kliknij **Dodaj narzędzie**, wpisz nazwę i wklej link. Wcześniej zapisane pliki HTML nadal można otworzyć w osobnym, izolowanym oknie.

Wpisy z sekcji **Moje narzędzia** są przechowywane w IndexedDB w bieżącym profilu i pod bieżącym adresem Centrum. Kod jest jawnie zapisany w aplikacji i blokuje dostęp przez interfejs Centrum. Opublikowane strony działają samodzielnie pod własnymi adresami. Dane wpisywane w tych aplikacjach zależą od sposobu zapisu w danym narzędziu.

Scenariusz z atrapą DOM sprawdza start zakładki z aktywną blokadą i pola formularza. Test Edge sprawdza wspólne adresy, zachowanie lokalnych wpisów po przeładowaniu, dodawanie linku oraz otwieranie osobnych okien.

```powershell
node scripts/tools-browser-smoke.mjs --headed --browser "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```
