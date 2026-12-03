# Wstawianie HTML w Centrum

Zakres to kod aplikacji, w tym HTML przekazywany do Leaflet. Biblioteki dostarczone jako vendor oraz oddzielne aplikacje narzędziowe mają własny cykl przeglądu.

| Moduł i funkcja | Źródło i zabezpieczenie |
|---|---|
| RCN index.js, szablon view.html | Lokalny zasób o stałym adresie, przekierowanie odrzucane. |
| RCN frontend.js, reset statystyk, legendy i podpowiedzi | Pusty ciąg lub gotowa lokalna treść „Brak podpowiedzi”. |
| RCN renderAudit, tabela etapów | Każde pole etapu i licznik przez escapeHtml. |
| RCN renderAudit, auditSamples | Etykiety wewnętrzne, próbki, surowe pola, wartości i źródła escapowane przed sklejeniem. |
| RCN renderStats | Etykiety i fragmenty HTML z kodu. Wartości z obliczeń liczbowych i formatterów. Obiekt rynku powstaje z lokalnych liczników. |
| RCN renderTableHeader i renderRows | Klucze, etykiety, indeksy i klasy określa aplikacja. tableCellValue escapuje tekst i atrybuty, a liczby formatuje. |
| RCN renderRows, focusRecordOnMap | HTML popupów transakcji. Adres, datę, rodzaj, źródło, uwagi i szczegóły tekstowe escapowano. Liczby z formatterów. |
| RCN renderStreets | Nazwy ulic i liczebności escapowane. Ceny z formattera liczb. |
| RCN renderLegend | Tekst cen z formatera. Kolor z palety w kodzie lub ze wzoru RGB, bez danych tekstowych z API. |
| RCN renderMap, showTooltip | HTML z tego samego zestawu escapowanych pól i liczbowych formatterów. |
| RCN podpowiedzi miejscowości | Indeks z mapowania tablicy, miasto i metadane API escapowane. |
| RCN loadVoivodeships, loadCounties, loadCommunes, loadLocalities | Nazwy, wartości i atrybuty data-* API escapowane w podwójnych cudzysłowach. |
| RCN resetSelect | Etykieta ustawiana przez textContent. |
| RCN marker punktu analizy, ikonki wielokąta | Tekst lub HTML stały, numer punktu z indeksu. |
| Podobne root.innerHTML i card.innerHTML | Stały szablon, identyfikator karty tworzy licznik aplikacji. Adres, cena i opisy trafiają osobno do właściwości wejścia lub textContent. |
| Podobne popup i ikony | Leaflet dostaje węzły utworzone przez labelNode z textContent. |
| Oferty i Gminy root.innerHTML | Stałe szablony. Późniejsze wartości z odpowiedzi zapisują właściwości DOM. Adres URL Ofert przechodzi filtr HTTP/HTTPS. |
| Działki popupy EGiB, planowania i ikony | Elementy DOM z textContent. Adres dokumentu planu przechodzi safePlanningHref. |
| Narzędzia window.js, frame.srcdoc | Starsze lokalne pliki HTML otwierane w ramce z sandbox bez allow-same-origin i bez opener. Formularz nowych narzędzi przyjmuje linki. Link przed renderem i nawigacją przechodzi ponowny filtr HTTP/HTTPS. |

[FAKT] Fikcyjna etykieta z nawiasami HTML, polskimi znakami i ampersandem przechodzi przez rzeczywisty render adresu oraz ulicy, tabelę RCN i popup. W Edge na bazie `eb3c2e4` sprawdzono dosłowną treść i brak wstawionego elementu znacznika. Test DOM sprawdza analogiczny przypadek dla informacji MPZP. Test Narzędzi sprawdza odrzucanie nawigacji z nieobsługiwanym schematem. Oddzielny test rzeczywistego ruchu kursora nad tooltipem wykresu nie został wykonany.
