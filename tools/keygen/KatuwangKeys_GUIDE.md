# Katuwang Keys - guide

The same steps are inside the window: press **? How to use** (top right of every page, or the side panel).

## Build it
`python build_release.py --keys-only` -> `dist/KatuwangKeys/KatuwangKeys.exe`, beside the `dist/Katuwang/` folder. Never copy it into `dist/Katuwang/` (the build stops if it finds it there).

## Use it
1. **Make your key (once).** Side panel: Step 1 Your key -> Make my key -> Back up private key (flash drive + a second place).
2. **Client pays.** Step 2 Make a code: client name, then the plan. The price, school year and end date fill themselves.
   - **School year**: 365 days from the start. Price 299; tick **Promo price** for one of the first 10 buyers (200). The window counts the promo codes left and stops at 10. A promo is for the first purchase only, so a renewal never has it.
   - **Terms**: choose the first and last term. 91 days per term, 80 pesos each (placeholder price; the full school year is never dearer than 299).
   - **Trial**: 7 days, free. (Every Free copy of Katuwang also has its own 7-day Premium trial button, so you rarely need this one.)
3. **Send it.** Step 3 opens by itself: Copy message for the client, paste it in Messenger / Viber / GCash chat. Or Save .lic file and send the file.
4. **Client activates.** In Katuwang: License (bottom of the left menu) -> paste the code (or Load .lic file) -> Activate.
5. **Renew.** My clients -> click the client -> Renew selected. The new term starts at the later of today and their current end.
6. **Check a code.** Check a code -> paste it: name, plan, end date, still working or not.

## Keep safe
- Never send or share `private.key`; never put it in the folder you give to clients.
- Two backups of the private key. Lost key = every client needs a new build.
- One code per client.

Your files are in `KatuwangKeys_data/` beside the exe: `private/private.key`, `private/clients.csv`, `licenses/*.lic`.
The public key (Step 1 -> Copy public key) goes into `backend/app/license_check.py` `PUBLIC_KEY_HEX` in the next session.

## What a code now holds (T7)
Name, plan ("Premium - School year" / "Terms" / "Trial"), start, end, and for school-year and term codes the **school year** and the **terms** bought, plus a promo flag. Codes made before T7 still work. `clients.csv` has four new columns at the end: `school_year`, `periods`, `promo` (Y/N) and `price`.
The client message now says what Premium unlocks and which school year and terms were bought.

## Consent and erasure (comply C13)
`clients.csv` has five more columns at the end: `promo_ok_date`, `testimonial_ok`, `erase_requested`, `erased_on`, `keep_until`.
My clients -> click a client -> **Promo OK: yes / no**, **Testimonial OK: yes / no**, **Erase this client**. Tick **Promo OK only** before sending any promo. When a client asks you to erase their record (or their keep date has passed: red chip), press **Erase this client**: name, contact, note and the saved code file are deleted, your sales figures stay. Then delete their chat messages and any copy elsewhere. The code they already have keeps working.


## Receipts (plan "comply" C2d)
- Every paid sale (terms or school year) saves a receipt copy in `KatuwangKeys_data/receipts/` (file `KT-k001_Name.txt`). A free trial has none.
- In **Step 2** fill "Paid by and reference" (for example `GCash ref 1234 567 890`). It is printed on the receipt.
- In **Step 3** press **Copy receipt**, then paste it into the chat. In **My clients** select a client and press **Copy receipt** (also works for sales made before this feature).
- The receipt shows: seller, number (KT + key ID), date, buyer name, what was bought (school year and terms), valid dates, amount, how paid, key ID, the refund note and a footer. The buyer's phone or Messenger is **never** printed.
- To change the seller name, contact line or footer, edit `KatuwangKeys_data/private/receipt.json` (made on first use) and press Copy receipt again. Default footer: "not a BIR-registered official receipt". Ask an accountant if you need an official receipt.
- "Erase this client" also deletes that client's receipt copy.
- Prices come from the app: 1 term 130, 2 terms 230, full year 299, promo 200. The trial is 7 days.


## Moving a client to a new computer (plan "devlock" S5)
- A code works on ONE computer. When a client changes computer they send you their request (name, email, the NEW Machine ID) and say they want to move.
- **My clients -> click the client -> Move to a new computer.** Paste the NEW Machine ID. The window shows how many free moves are left this term.
- The new code has the same name, plan, features and **end date**. It is not a sale: no price, no receipt, no promo slot used. Press **Make the code**, then copy the message (it tells them to use Backup on the old computer and Restore on the new one).
- **One free move for each term.** The school year (June to May) is three even terms: Term 1 June-September, Term 2 October-January, Term 3 February-May. A second move in the same term is refused with the date of the first; whether to charge for it is your decision. Renewing does not reset the count, and moves made on an older line of the same name are counted too.
- Optional: ask the client to press **Save release file** on the OLD computer (License page, "Moving to another computer?") and load it in the window. The window then checks that it is the same license and the same old computer. It proves and carries their usage only; it grants nothing.
- The old line in My clients turns **Moved**; its code still works on the old computer (a signed code cannot be taken back; the revocation list, later, is for that). `clients.csv` gets one more column at the end, `moved_to`; `transfers` is the running total and `transfer_log` has one line per move, starting with the date.
- The client then presses **Load release file** on the NEW computer (same card) so the 7-day trial and the Free sheet count of the old one are not given back.

## Revocation list (plan "devlock" S7)
After a move the OLD computer still holds a code that checks out. The revocation list is how it learns that it was moved (the app reads it in S8).
- My clients -> pick any client -> **Make revoked.json**. It writes `KatuwangKeys_data/revocation/revoked.json` (the path is copied), signed with your private key.
- The list holds every moved code with the old Machine ID: `{"id": "k001", "dev": "KTM-..."}`. The new code and the new computer are never in it.
- Entries that were published stay in the file, even if you later erase the client line. Making it again never repeats an entry.
- Upload the file to the GitHub repo (same place and pattern as `features.json`). Make it again after every move, then upload again.
- The app ignores a list with a wrong signature, so a wrong or edited file does no harm.
