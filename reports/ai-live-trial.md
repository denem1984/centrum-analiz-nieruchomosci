# Ograniczona próba raportów Gemini

## Budżet do uzgodnienia

Propozycja to sześć prób, po jednej dla RCN, Działek i Gmin oraz do trzech powtórek, gdy wstępny wynik tego wymaga. Wariant minimalny ma trzy próby. Jedna próba może wysłać maksymalnie jeden GET Brave i jeden POST Gemini. Nie ma automatycznych ponowień. Brak podkładu w zapisanym kadrze i dane demonstracyjne nie uruchamiają dostawców. Przerwany lub nieudany przebieg po rezerwacji zużywa próbę.

Przy rozliczeniu Standard Gemini 3.5 Flash-Lite stawki wynoszą 0,30 USD / 1 mln tokenów wejścia i 2,50 USD / 1 mln tokenów wyjścia wraz z tokenami myślenia. Brave Search kosztuje 0,005 USD za żądanie przed kredytami. Wariant rachunkowy 8000 tokenów wejścia i 2400 tokenów wyjścia wraz z myśleniem kosztuje 0,0134 USD na pełną próbę, około 0,04 USD dla trzech prób i 0,08 USD dla sześciu. Szacunek dotyczy opłat za użycie, bez podatków i ewentualnego doładowania konta. Twardy limit dotyczy liczby prób. [Gemini](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) · [Brave](https://brave.com/search/api/)

## Scenariusz przez lokalny podgląd

1. Po zatwierdzeniu limitu właściciel udostępnia procesowi lokalnemu aktywną konfigurację pod nazwami `AI_BRAVE_SEARCH_KEY` oraz `AI_GEMINI_KEY`. Do przebiegu należy użyć planów pozwalających na tę formę raportu. Wartości pozostają po stronie właściciela i dostawców. [Warunki Gemini](https://aistudio.google.com/docs/terms) · [Warunki Brave](https://api-dashboard.search.brave.com/app/documentation/general/terms-of-service)
2. Uruchom `node scripts/serve-ai.mjs --port 8093 --live --trial-limit=6` albo wariant `--trial-limit=3` zgodnie z zatwierdzoną liczbą. Otwórz [podgląd do próby](http://127.0.0.1:8093/#/start). [Podgląd demonstracyjny](http://127.0.0.1:8091/?start=demo#/start) działa niezależnie.
3. Dla każdej próby przed kliknięciem sprawdź, czy mapa i wymagane dane modułu są widoczne. Poczekaj na kafelki. Jeśli podkład jest niedostępny przy zapisie, spróbuj innego podkładu. Zapisuj zrzuty i pobrane raporty lokalnie w ignorowanym katalogu `.local-results/ai-live-trial/`. Nie umieszczaj w nim danych osobowych zwracanych przez usługi.
4. Przed powtórką porównaj szkic z faktycznym kadrem, liczbami modułu i aktualnymi komunikatami oficjalnymi dotyczącymi miejsca. Zanotuj konkretne rozbieżności. Przy błędzie konfiguracji lub limitu dostawcy zatrzymaj próby do wyjaśnienia przyczyny.
5. Po zakończeniu odczytaj liczniki przez `node scripts/ai-trial.mjs`. Narzędzie podaje liczbę rezerwacji, wysłanych żądań, wyniki Brave, czas, tokeny i koszt według stawek katalogowych. Niepełne metadane oznaczają niepełną estymację kosztu. Plik `.local-results/ai-live-trial/usage.json` utrzymuje wykorzystany limit po restarcie i nie przechowuje kadrów, lokalizacji, kluczy, odpowiedzi ani tekstu.

| Próba | Rzeczywisty przypadek | Kryteria |
|---|---|---|
| Działki | Działka `281603_4.0001.1849` z wcześniejszego odbioru. Kadr GUGiK HD z obrysem, ewentualnie jeden widoczny MPZP. | Zgodny z kadrem opis zabudowy lub układu terenu. Poprawne odniesienie do wybranej działki. Żadnych pewnych wniosków o przeznaczeniu, dojeździe lub uzbrojeniu przy brakach danych. PDF bez sekcji źródeł. |
| RCN | Miejski Olsztyn, SIMC `0964465`. Właściciel uruchamia istniejące wyszukiwanie transakcji i wybiera zakres zawierający widoczne punkty. | Liczebność, mediana i jednostka zgadzają się z panelem. Opis rozkładu dotyczy jedynie widocznego kadru. Właściciel porównuje bazowy Word i wersję z dodatkiem. W próbie automatycznej żądania do usług RCN nie są wysyłane. |
| Gminy | Olsztyn miejski, TERC `2862011`. Start zapisuje kadr w skali gminy, Gminy uruchamiają profil „Działki budowlane”. | Wskaźniki zachowują rok BDL i wagi. Informacje z internetu dotyczą właściwego miasta, a nie gminy o podobnej nazwie. Opis nie rozciąga obserwacji poza zapisany widok. |

We wszystkich trzech przypadkach sprawdź, czy sekcja „Bieżące informacje” odnosi się do właściwej lokalizacji i rzeczywistych wydarzeń z podanym okresem. Jeśli wyniki są ogólne lub dotyczą innego miejsca, poprawny szkic sygnalizuje brak adekwatnej informacji. Brak sekcji źródeł dotyczy eksportu Gemini. Dowody i uwagi z weryfikacji zostają w raporcie z testu.

## Żądania i pomiar

Licznik obejmuje istniejące trasy opisane w [porównaniu raportów Gemini](ai-gemini-reports.md). Zmiana nie dodaje zewnętrznego URL-a i nie zmienia tras mapowych ani filtrów RCN. Browser-smoke z atrapami sprawdza uruchomienie aplikacji, przesłanie kadru i eksport. W pomiarze rzeczywistym powołanie się na dostępność mapy wymaga faktycznie odczytanego obrazu. [Wcześniejszy pomiar tras ortofotomapy](m4b4-ortofotomapa.md)

## RAPORT dla kierownika

1. **Status — CZĘŚCIOWO.** Przygotowanie próby. Część z dostawcami oczekuje na wybór budżetu.
2. `centrum-analiz-nieruchomosci`, gałąź `feat/ai-live-trial`, baza `eaf2669`. [Scalony PR #39](https://github.com/denem1984/centrum-analiz-nieruchomosci/pull/39) · [Zmiany w przygotowaniu próby](https://github.com/denem1984/centrum-analiz-nieruchomosci/compare/main...feat/ai-live-trial)
3. Dziewięć plików, +226/−19 linii. Zmiany obejmują licznik prób, pomiar wykorzystania, metadane kadru, testy oraz ten scenariusz.
4. Przygotowano limit 3 albo 6 prób, zachowanie limitu po restarcie, kontrolę kadru i koszt na podstawie metadanych. Przebieg na rzeczywistych dostawcach otwarty.
5. `node --test` — 211 testów. `node scripts/ai-trial.mjs` pokazał zero zarezerwowanych prób. `node scripts/ai-browser-smoke.mjs "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --task m-ai-live-trial` sprawdził trzy kadry, eksport i unieważnienie szkicu bez ruchu zewnętrznego. W pierwszym starcie kliknięcie wyprzedziło inicjalizację RCN. Po uzależnieniu kliknięcia od statusu modułu przebieg przeszedł. Zrzuty obejrzano.
6. [FAKT] Repozytorium i aplikacja pozostają bez logowania. [HIP] Kwota 0,04 lub 0,08 USD jest szacunkiem według założonego zużycia.
7. Zakazane obszary — NIE.
8. Wartości sekretów i zmiennych środowiskowych pozostają poza zakresem.
9. Do uzgodnienia liczba prób. Dostęp do pomiaru może wymagać uruchomienia lokalnego procesu przez właściciela z jego uprawnieniami.
10. Ręczny test jest opisany w powyższym scenariuszu.
11. Po potwierdzeniu budżetu przeprowadzić pomiar i udostępnić podgląd do odbioru. Szacunek projektu na obecnym etapie pozostaje 88/102, około 86%.
