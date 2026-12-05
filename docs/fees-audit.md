# Fees and dark patterns audit (plan "comply" C9, items 9 and 10), 2026-12-05
Read: LicenseNotice, LicenseChip, LicenseScreen, LicensePage, LicensePlans, LockedFeature, LicenseEntry, lib/license.js, backend tiers.py / license_state.py.
| Pattern | Found | Action |
|---|---|---|
| Auto-renew, stored card, recurring charge | None. No payment code anywhere; a renewal is a new code | Test `fees.test.js` fails if such words appear on the license screens; text says it on the License page and site |
| Fake countdown / scarcity | None. The chip shows real days left from the license date and refreshes at midnight; the trial is 7 real days | Test bans pressure words ("hurry", "last chance", "only N left", "limited time" ...) |
| Hard-to-dismiss reminder | The Home notice could be closed only by a small X icon next to a big "Renew" button | Now two real buttons of the same size, "Renew" and "Not now" (hides it for the day). It shows only from 14 days before the end and in the grace days, and never when licenses are off |
| Locked feature as a trap | `LockedFeature` is a card with one "Get Premium" button; the side menu still works, nothing blocks leaving | Kept |
| Free vs paid choice at first run | "Continue with Free" is a full button next to "Try Premium free"; Free never deletes anything | Kept, now tested |
| Hidden fees / price only at the end | The License page showed only a calculator | New price list (1, 2, 3 terms, days each runs, total) taken from the server, plus "Before you pay": no auto-renew, all features included, no VAT added, payment-method fees are the buyer's, a paid term keeps its price. Shown before any payment (there is no payment in the app) |
| Prices typed into two places | Risk: screen and server could differ | The table calls the same `/api/license/price` as the calculator; test forbids "PHP 123" in the table code. Site prices are in `tools/site/site.json`; `build_site.py` compares them with `tiers.py` when it has `PRICE_BY_COUNT` |
| Pre-ticked boxes, guilt wording, confirm-shaming | None found in license screens or the Legal gate (both boxes start empty) | none |
Open: the Home notice comes back once a day for up to 14 days after "Not now". That is a reminder, not a block; if you prefer one reminder per license, say so (one line in `noticeKey`).
