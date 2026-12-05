# Final 20-point table (plan "comply" C11, polished 2026-12-06)
Status: **Done** = built and tested here; **Draft** = text exists, needs your decision or a lawyer; **You** = only you can confirm. "Tests" are source/unit tests, not a browser run.
| # | Item | Status | Evidence | What is left (by you) |
|---|---|---|---|---|
| 1 | Privacy policy | Draft | docs/legal/privacy-policy.md v0.2: no blanks; ethnicity, phone link and website paragraphs pasted in; buyer records kept until the subscription ends | Lawyer/NPC read |
| 2 | Terms of service | Draft | terms-of-service.md v0.2: one computer, 7-day trial, updates, "proper courts of the Philippines"; Legal gate stores version and date | Lawyer read |
| 3 | Refund policy | Draft | refund-policy.md v0.2: full refund in the first 7 days if it cannot be made to work, then pro-rated, worked example (PHP 239 of 299 after 73 days) | Check the example is how you want to refund; reply times (3 working days, refund in 7) are my suggestion; lawyer read |
| 4 | Cookie policy | Done | local-storage-notice.md (session cookie, local storage, cache); site sets none (tested) | none |
| 5 | Cookie banner | Done (not needed) | App: strictly-necessary only. Site: no cookies, no scripts, no outside loads (`test_build_site.py`) | If you add analytics or a video: banner + consent first |
| 6 | Check form consents | Done (app) | Legal gate: Terms + Privacy + 18+ boxes, empty by default (C3). Site order mail has a purpose line (C10) | Purpose line under the learner form added (S10). The License entry takes only a code, no personal data |
| 7 | Collect only needed data | Done | compliance-audit.md field audit; no telemetry; Ethnicity is now named in the privacy policy and has a purpose line on the learner form (S10) | Ask the lawyer/NPC about sensitive data; the roster import (ImportDialog) may also take ethnicity and has no purpose line |
| 8 | Third-party SDKs | Done / You | third-party.md; open-source notices built into the release (C12) and linked from About; CSP built, still OFF | Run the CSP in `report` mode; run a real `--release` build |
| 9 | Dark patterns | Done | fees-audit.md; `fees.test.js` (6) | Decide the daily reminder (open point in the audit) |
| 10 | Hidden fees | Done | License page price list + "Before you pay"; prices 130 / 230 / 299 now come from `tiers.PRICE_BY_COUNT` (app, key tool and site agree; `build_site.py` checks the site against it); price-and-fees.md v0.2 | none |
| 11 | Fake reviews | Done | No reviews, counts or ratings in app or site (tested); templates.md #7 for real testimonials | Use #7 before showing any |
| 12 | Unsupported claims | Done / You | claims-audit.md; disclaimer on About, Home, site footer | "All-in-one" removed (S10); DepEd logo/seal kept by your decision |
| 13 | Alt text | Done | a11y-audit.md; a11y.test.js (8); the site has no images | Screen-reader pass (NVDA/Narrator) |
| 14 | Color contrast | Done | contrast-audit.md (54 pairs, app). Site pairs measured: text 5.07 to 15.34, buttons 7.3, banner 5.56; one found and fixed (Facebook button edge 1.33 -> 5.07) | Look at the printed DepEd forms by eye |
| 15 | Keyboard | Done | keyboard-audit.md; dialogFocus tests (7); site: skip link is the first Tab stop (checked in Chromium), visible focus, no horizontal scroll at 380 px | Tab through the real app, also in a narrow window (phone drawer trap added in C8b) |
| 16 | Business details | Done by decision | Name and contact (email, Facebook) in About, legal texts, site, receipts. No DTI/BIR number or address by your decision | Re-think if you sell widely: buyers may expect a business name/address |
| 17 | Age consent for kids | Done | 18+/authorized-staff box in the gate; Terms: the teacher must have the right to process learner data; site is not aimed at children | Lawyer read |
| 18 | Unsubscribe | Done | templates.md #3/#4; key tool has Promo OK (with the day), "Promo OK only" filter (C13) | Keep the buyer's yes as proof; use the STOP line in every promo |
| 19 | Stock images | Done | assets.md; site has no images or fonts | DepEd logo/seal/templates left by your decision |
| 20 | Data deletion | Done | In-app delete learner/class/year and "Erase all data" (C4); key tool "Erase this client" also deletes the receipt copy; templates.md #6 | Test Erase on a COPY (Windows file locks untested) |
Not legal advice. Items marked Draft or "lawyer read" must be reviewed before you rely on them.
