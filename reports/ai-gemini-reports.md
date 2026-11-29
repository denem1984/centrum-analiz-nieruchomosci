# Odbiór raportów Gemini

[Podgląd demonstracyjny](http://127.0.0.1:8091/?start=demo#/start)

## Przebieg ręczny

1. W Start wybierz tryb **Działka**, zaznacz dodatkowe dane miejscowości i wpisz ID `286201_1.0001.12/3`. Wyszukaj **Olsztyn** i wybierz miasto Olsztyn (SIMC `0964465`). Zatwierdź, a pod mapą kliknij **Zapisz widok dla raportu Gminy**.
2. W **Gminach** kliknij **Oblicz podobieństwo**, rozwiń **Raport Gemini** i przygotuj szkic. Popraw dowolne zdanie, zaznacz akceptację i pobierz PDF. Można też obliczyć ranking bez zapisywania mapy. Szkic pokazuje wtedy ograniczenie kadru.
3. W **Działkach** rozwiń **Raport Gemini** po pojawieniu się obrysu. Utwórz szkic, zatwierdź i pobierz PDF. Przesunięcie mapy lub podmiana danych działki unieważnia szkic. Na małym ekranie przewiń panel do przycisku pobierania.
4. W **RCN** kliknij **Szukaj**, potem przygotuj szkic w panelu **Raport Gemini**. Pobierz **Raport Word** ze szkicem niezaznaczonym, a następnie ze szkicem zaakceptowanym. Porównaj pierwszą część obu dokumentów. Możesz również wykonać wyszukiwanie Ofert dla mieszkań i dołączyć oba dodatki. Gemini pojawia się po analizie Ofert.
5. Sprawdź cztery części szkicu oraz brak linków i sekcji źródeł w treści Gemini. Dłuższy tekst można sprawdzić przez edycję przed eksportem. Przy dodaniu odsyłacza `[1]` akceptacja staje się niedostępna.

Podgląd oznacza raporty jako przykładowe. W trybie demonstracyjnym serwer zwraca gotowy tekst testowy. Ponowny start na tym samym porcie poleceniem `node scripts/serve-ai.mjs --port 8091`.

## Przepływ danych

Raport przekazuje jeden kadr Leaflet do 1200 pikseli, z opisem zasięgu oraz widoczności warstw, i wybrane już obliczone wyniki modułu. Zapis dla Gmin trwa w pamięci bieżącej karty i jest przypisany do pełnej lokalizacji ze Start. Działki wykorzystują mechanizm zapisu mapy z PDF i sprawdzają, czy wybrana działka pozostaje w kadrze. Brak czytelnego obrazu blokuje szkic w RCN i Działkach. Braki kafelków sygnalizowane są w danych wejściowych dla modelu.

W trybie dostawców jedno zapytanie Brave wyszukuje do sześciu polskojęzycznych wyników oznaczonych jako pochodzące z ostatniego roku. Gemini 3.5 Flash-Lite redaguje cztery części na podstawie fragmentów, obrazu i danych modułu. Gdy wyszukiwanie nic nie zwróci, aplikacja informuje o braku materiału i pomija wywołanie modelu. Wyniki stron i szkice pozostają w pamięci na czas obsługi żądania. [Brave Web Search](https://api-dashboard.search.brave.com/api-reference/web/search/get) · [Gemini](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite)

Tryb dostawców istnieje do ograniczonej próby na komputerze właściciela. Włącza go opcja `--live` z konfiguracją procesu pod nazwami `AI_BRAVE_SEARCH_KEY` i `AI_GEMINI_KEY` oraz z normalną lokalizacją spoza Start demo. Przed próbą należy ustalić uprawnienia wybranego planu i budżet. Lokalne limity obejmują jedną generację naraz, trzy sekundy przerwy i do dwunastu prób na dobę UTC w ramach procesu. Po restarcie licznik startuje od zera. [Warunki Brave](https://api-dashboard.search.brave.com/app/documentation/general/terms-of-service) · [Warunki Gemini](https://aistudio.google.com/docs/terms)

## Porównanie żądań

| Element | Stary front lub etap przed zmianą | Aktualna aplikacja i dowód |
|---|---|---|
| Word RCN | Dotychczasowy `POST /api/export_current.docx` na originie źródłowej aplikacji | Ten sam kontrakt żądania. Przeglądarka dokłada rozdział po odebraniu Worda. Test adresu i metody w `tests/rcn.test.mjs`, eksport i porównanie treści w smoke. |
| Funkcja AI w DENEM | Klient wywołuje `denem-ai` i wyświetla pola odpowiedzi. | Osobny `POST /api/ai-report`. Test dokładnej trasy w Edge i odpowiedzi lokalnego serwera. [Ustalenia o kliencie DENEM](../docs/ai-reports-feasibility.md) |
| Internet i Gemini | Pierwsza integracja raportów w Centrum. | Test atrapą sprawdza `GET /res/v1/web/search` i `POST /v1beta/models/gemini-3.5-flash-lite:generateContent`, dokładne hosty, parametry i kadr. Próba z rzeczywistymi dostawcami pozostaje otwarta. |
| Mapa | Zapis widoku w PDF Działek i istniejące warstwy Leaflet. | Smoke przechwytuje kadr dla wszystkich trzech modułów przy zablokowanych połączeniach zewnętrznych. Ponowny pomiar rzeczywistej dostępności kafelków GUGiK i Esri pozostaje poza tą próbą. |

## Weryfikacja i stan

- `node --test --test-reporter=dot scripts/*.test.mjs tests/*.test.mjs` · 210 testów, w tym start aplikacji z atrapą DOM, trasy dostawców, błędy wyszukiwania i akceptacja po edycji.
- `node scripts/ai-browser-smoke.mjs "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"` · Start i kadr Gmin, raport Działek, dwa PDF-y, trzy warianty Word RCN, eksport bez odsyłaczy i unieważnienie po zmianie kadru. Brak żądań zewnętrznych w teście.
- `render_docx.py` nie znalazł właściwości sekcji w przykładowym pakiecie ani instalacji LibreOffice. Lokalny Word otworzył dokumenty tylko do odczytu i wyrenderował odpowiednio 1, 2 i 3 strony. PDFium i pdfplumber sprawdziły oba PDF-y Gemini oraz wyrenderowany Word. Strony przykładowego RCN i Ofert były identyczne pikselowo przed dołączeniem Gemini i po nim. Obejrzano PNG stron.
- [FAKT] PR #38 scalony do `main` jako `4111b7f5aa348e0359b48499dd863d301f8fcff8`. Etap Gemini czeka na odbiór. Szacunek to 88/102, około **86%** projektu.
- [HIP] Gemini 3.5 Flash-Lite sprawdzi się w krótkich opisach mapy. Pomiar jakości i kosztów na rzeczywistych przypadkach pozostaje do wykonania po akceptacji.
- Brak zmian DENEM, repozytoriów źródłowych, paneli i API Render, Supabase i R2. Nie odczytywano ani nie zapisywano wartości sekretów lub konfiguracji. Brak wdrożenia.
