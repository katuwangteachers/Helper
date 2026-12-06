# Legal drafts (plan "comply", C2; devlock S9 raised privacy, terms and refund to v0.4/v0.3/v0.3 of 2026-12-08)
DRAFTS in plain words, written from what the code really does (docs/compliance-audit.md). I am not a lawyer: have a lawyer or the National Privacy Commission (NPC) check them, especially because learner data belongs to minors (Data Privacy Act, RA 10173).
- No `[FILL]` or `[DECIDE]` marks are left: every choice is made in `seller-details.md` and todo.md. The app and `tools/site/build_site.py` stop or warn if a mark ever comes back.
- Files: seller-details (private notes), privacy-policy, terms-of-service, refund-policy, local-storage-notice, price-and-fees.
- The five public texts are copied to `src/data/legal/` (a test fails if the two copies differ). When you change a text, change both, then set `LEGAL_VERSION` in `src/lib/legal.js` and `legal_version` in `tools/site/site.json` to the new date so the app asks everyone again.
- Prices in price-and-fees must equal `backend/app/tiers.py` PRICE_BY_COUNT and `tools/site/site.json` (build_site.py checks the site against tiers.py).
- Filipino versions should come after a lawyer has checked the English.
