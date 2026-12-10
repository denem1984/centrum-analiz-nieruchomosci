# Zakres ceny i powierzchni w odpowiedzi RCN

Kontrakt do odbioru po wdrożeniu. Dotyczy rekordów z istniejącego zapytania analizy transakcji. Stara odpowiedź może pomijać wszystkie nowe pola. Kwoty w polach z końcówką `_pln` są cenami brutto w złotych. Jednostką pól powierzchni jest m². Zakres potwierdzenia to transakcja RCN rozpoznana w źródle.

| Pole | Znaczenie |
|---|---|
| `act_components_complete`, `transaction_scope_complete` | `true` potwierdza pełny wykaz składników danej transakcji. Dopuszczalność stawki sprawdza oddzielne pole `act_rate_status`. Brak lub `false` oznacza brak takiego potwierdzenia. |
| `act_parcels_count`, `act_buildings_count`, `act_premises_count` | Liczba unikalnych działek, budynków i lokali z pełnego wykazu. Zero oznacza potwierdzony brak składników danego typu. Brak pola oznacza nieznaną liczbę. |
| `act_parcels_area_total_m2`, `act_buildings_area_total_m2`, `act_premises_area_total_m2` | Pełna suma w danym typie. `null` oznacza brak wiarygodnej sumy. Zero jest używane dla nieobecnego typu. Suma budynków i lokali dotyczy powierzchni użytkowej. |
| `act_parcels_area_complete` | Dostępność pełnej sumy powierzchni działek. Dotychczasowe `parcel_area_complete` ma nadal znaczenie związane z prezentowanym zestawem działek. |
| `act_has_mixed_components` | Czy akt obejmuje różne grupy nieruchomości, różne funkcje lokali albo wyodrębniony składnik dodatkowy objęty ceną. Grunt z jego zabudową może stanowić jedną grupę. `null` oznacza, że rodzaju zakresu nie ustalono. |
| `act_price_scope` | `single_component`, `homogeneous`, `built_land`, `mixed` lub `unknown`. |
| `act_price_total_pln` | Potwierdzona kwota transakcji, także dla aktu mieszanego. |
| `act_component_price_pln` | Przypisana cena składnika danego wiersza, jeśli jest dostępna. Wiersz gruntu zabudowanego może reprezentować grupę działek i mieć tu `null`. |
| `unit_price_basis` | `component_price`, `act_price_over_parcels`, `act_price_over_buildings`, `act_price_over_premises` lub `unconfirmed`. |
| `act_rate_price_pln`, `act_rate_area_m2` | Dodatni licznik i mianownik stawki. Dla gruntu zabudowanego licznik obejmuje grunt z zabudową, a mianownik to suma powierzchni użytkowej budynków. Wskaźnik nie jest odrębną ceną budynków. |
| `act_rate_status`, `act_rate_reason` | `confirmed`, `unconfirmed` lub `excluded`. Przykładowe powody to `mixed_act`, `fractional_share`, `share_unknown`, `invalid_price`, `area_incomplete`, `premises_use_unknown`, `inconsistent_inventory`. Potwierdzenie ma powód `null`. |

Stawka potwierdzona to iloraz `act_rate_price_pln / act_rate_area_m2` przy `act_rate_status="confirmed"`. W istniejących danych bez potwierdzenia oba nowe pola mogą być nieobecne. Kilka lokali tego samego rodzaju może dzielić jedną stawkę i reprezentować jedną obserwację aktu. Akt mieszany zachowuje cenę transakcji, a pola stawki są puste. Dotychczasowe ceny i powierzchnie do wyświetlenia pozostają w odpowiedzi dla istniejących klientów.

Udział częściowy, nieznany udział oraz brak sumy nie dają potwierdzonej stawki. Brak dodatkowego pola w odpowiedzi jest podstawą do komunikatu „źródło nie podaje składu aktu” przy analizie wymagającej pełnego zakresu.
