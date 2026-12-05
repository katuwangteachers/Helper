# KatuwangKeys - your license tool (window)

Build: `python build_release.py --keys-only` (or a normal build; `--no-keys` skips it).
Result: `dist/KatuwangKeys/KatuwangKeys.exe`, beside the `dist/Katuwang/` folder. Never copy it into `dist/Katuwang/` (the build stops if it finds it there).

First use: tab 4 "My key" -> "Make my key". Then "Back up private key..." to a flash drive. Already have a key from keygen.py? Use "I already have a key" and paste the 64 characters.
Selling: tab 1 -> fill the name, plan, press "Make the code" -> "Copy message for the client" -> paste in chat.
Renewing: tab 2 -> click the client -> "Renew selected" (starts from the later of today and their current end).
Your files are in `KatuwangKeys_data/` beside the exe: `private/private.key`, `private/clients.csv`, `licenses/*.lic`.
Public key (tab 4, "Copy public key") goes into `backend/app/license_check.py` `PUBLIC_KEY_HEX` in the next session.

## Prices and receipts (comply, 2026-12-06)
Prices follow the app (backend/app/tiers.py): 1 term PHP 130, 2 terms 230, full school year 299, promo 200 (first 10 buyers). The trial is 7 days. Each paid sale saves a receipt copy; see KatuwangKeys_GUIDE.md "Receipts".
