# Client sheet: columns for consent and erasure (items 6, 18, 20)
The key tool already writes `clients.csv`. These columns are wanted at the END (after `pay_ref`, `receipt`) so old rows still read:
| Column | Values | Why |
|---|---|---|
| `promo_ok` | yes / no (empty = no) | Promo messages only when yes (item 18) |
| `promo_ok_date` | YYYY-MM-DD | Proof of when they said yes |
| `testimonial_ok` | yes / no | Item 11; keep their reply as proof |
| `erase_requested` | YYYY-MM-DD or empty | Item 20 |
| `erased_on` | YYYY-MM-DD or empty | After you clear name/contact/receipt; keep only what the law requires |
| `keep_until` | YYYY-MM-DD | The date the subscription ends (privacy text: records kept until then) |
**Built in session C13** in `tools/keygen/keys_core.py` and `keys_app.py` (`promo_ok` already existed as Y/N; the other five were added at the END).
- `promo_ok_date` and `keep_until` fill themselves when a code is made (`keep_until` = the end date). `testimonial_ok` starts as N.
- My clients: **Promo OK: yes / no** and **Testimonial OK: yes / no** (select a client, press), a **Promo OK only** filter (use it before sending any promo), a red chip "N past their keep date: erase", and **Erase this client**.
- Erase clears name, contact and note, deletes the saved .lic file (the name is written inside the code), sets `erased_on` (and `erase_requested` if it was empty). Plan, dates, school year, terms, price and paid stay as your sales figures. The code already sent keeps working on their computer; a signed code cannot be taken back.
- Columns the tool does not know (for example `pay_ref`, `receipt` from a newer sheet) are kept when it saves; on erase they are emptied.
- Old `clients.csv` files open as they are.


## Added columns (C2d), at the end of clients.csv
- `pay_ref`: how it was paid and the reference, printed on the receipt. Cleared when you erase the client.
- `receipt`: the file name of the saved receipt copy in `receipts/`. The file is deleted when you erase the client.
