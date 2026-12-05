# Katuwang license key tool (seller only)

Never include `tools/` in the client build or in any zip you send out. Your signing key lives in `tools/keygen/private/` (git-ignored).

## One time
1. `python tools/keygen/keygen.py keys`
2. Back up `tools/keygen/private/signing.key` in TWO places outside the project. If it is lost, every client needs a new build.
3. Paste the printed `PUBLIC_KEY_HEX = "..."` line into `backend/app/license_check.py` (session S8 also checks this before a release).

## Each sale
```
python tools/keygen/keygen.py issue --name "Juan Dela Cruz" --plan yearly --contact "0917..." --paid "GCash 12/05" --promo n
```
It prints the code and saves `private/issued/k001-Juan_Dela_Cruz.lic`. Send the code (or the .lic file) to the client. The sale is added to `private/clients.csv` (opens in Excel).

Defaults: trial 7 days, monthly 1 month, yearly and school 12 months from today. Use `--expires 2027-06-30` to set a date yourself. For a renewal, issue a new code for the same name; the app keeps the later expiry (S3 and S7).

## Check and follow up
- `python tools/keygen/keygen.py verify private/issued/k001-Juan_Dela_Cruz.lic`
- `python tools/keygen/keygen.py list --due 30`  (who expires within 30 days, expired ones included)
- `--today 2027-11-20` on any command pretends it is that day.

Tests: `python tools/keygen/test_keygen.py`
