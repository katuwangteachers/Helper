# todo.md (depth)

## Done
- D5: tables and tabs (`depth.css` only). Tables: sunken head (`--sunk`), soft row lines (`--line-soft`), card-edge frame, hover row tint (`--row-hover`, new token, light and dark). Record sheet (ECR): soft column lines, sunken head, and the name column casts a short shadow (`--cast-x`) so it stays in front when scrolled sideways (it is always on, not only when scrolled: CSS cannot tell; say if you want it only when scrolled, that needs a small JS change). Tabs (`.seg` Term/Sheet switch and Reports tabs): inset track on `--sunk`; the active tab is a neutral raised key and the sliding pill lost its gold glow (S4 had a coloured shadow, against the look rules). Print: flat. Table head text on `--sunk` is 5.2:1 (light), higher in dark. Tests: 198 pass. NOT rendered by eye.
- D4 (part 2): Parts block (you said proceed, taken as yes). `TestPage.jsx`: every part now has a header with its number ("Part I", item range), also when there is only one part; Up / Down / Remove show only when there is more than one part. The three add buttons sit in one bar labelled "+ Add part" (dashed `--line-field` edge, same buttons and handlers). `depth.css`: header rule on `--line-soft`, add bar. `lang.js`: "Add part" in Filipino. No logic changed. Tests: 197 pass. NOT rendered by eye.
- D4 (part 1): section headings in long forms (`depth.css` only, no page change). On the School page (`.form h3`) and the Print page (`.print-h`) each heading after the first in a card gets a plain 1px rule above it (`--line-soft`), 16px space, weight 700. No chip, icon, fill or gradient (tested). The first heading in a card has no rule. Print dialogs, Backup and Settings cards are one heading per card, so unchanged. The Parts block was NOT changed (needs your yes, see below). Tests: 196 pass. NOT rendered by eye this session (no browser run); see the check list.
- D3: fields and buttons (all in `depth.css`). Inputs, dropdowns, text areas, the search box and the competency rows: warm fill, firm 3:1 edge (`--line-field`), faint inset shadow, radius 8px, edge darkens on hover, plain 3px gold ring and gold edge on focus (`--ring`, `--edge-gold`; no blurred glow), disabled = flat grey well. Dropdown arrow is drawn (`--chev`, light and dark) on every `.field select` (not multi-select); the searchable list opens with the e2 shadow and field edge. Keys: gold = top light edge + darker bottom edge + short neutral shadow, rises 1px on hover, goes DOWN 1px with an inset shadow when pressed (this replaces the S4 lift-2px, gold-glow and scale .98 behaviour on purpose: no coloured glow); white (secondary) = firm edge, e1, e2 on hover, pressed = inset; red = same with its own darker edge and a neutral shadow; ghost stays flat with the firm edge and a light hover fill. Reduced motion: keys do not move. Print: flat. Tests: 195 pass. By-eye mock rendered in Chromium (fields, focus, disabled, all key types).
- D2: side panel and page header (all in `depth.css`, no new look beyond tokens). Desktop side panel (861px and wider) casts a short shadow onto the page and has a 1px light edge (`--side-cast`, `--side-edge`; phones keep their drawer shadow); the current menu item is a raised key (`--side-raise`: faint top light, small shadow) with the gold bar unchanged; top bar has a firm edge (`--line-card`) and a short shadow (the scrolled state still adds the gold hairline); the EN / Dark mode buttons are raised like cards (e1, e2 on hover, edge darkens); the current step in the page header gets e1. No gradients (tested). Print: all flat. Tests: 194 pass. By-eye mock rendered in Chromium (panel, active item, bar, cards).
- D1: depth tokens and the first surfaces. New `depth.css` (loaded after `brand.css` in `main.jsx`): edge tones (`--line-soft`, `--line-card`, `--line-field`, `--line-field-hover`), wells (`--sunk`, `--inset`), shading levels `--e1 --e2 --e3`, faint top light edge `--hl`; `--line` now = card edge, `--shadow` = e1, `--radius` 10px. Dark theme has its own values. Applied: cards (crisp edge, e1, top light edge), clickable tool cards rise to e2 on hover, test parts (`.part`) are sunken wells, dialogs use e3, print drops shadows. `styles.css`: page background `--bg` `#F6F5F1` -> `#F0EEE8` so white cards stand off the page. No glow, no gradient page, no coloured shadow (tested). `test/contrast.test.js` +3 tests (field edges 3:1 on surface, surface-2 and sunk in both themes; levels exist; no gradients; print). Tests: 193 pass. By-eye mock rendered in Chromium (cards, a part well, fields, buttons, tool cards).

## Next session
- D6: dark-mode pass, print audit, contrast audit, by-eye run, todo cleanup.

## Still to check by eye
- D5: tables (Classes roster, Results, reports): head darker than rows, rows readable, hover tint; record sheet: name column stays in front with a faint shadow when scrolled sideways, hover tint matches in the name cell; Term tabs and Reports tabs sit in a groove, active one raised, sliding pill has no glow; dark mode; phone; print.
- D4 part 2: Test page with one part and with several: header shows Part I even for one; Up/Down/Remove only with 2+; the "+ Add part" bar wraps on phone; Filipino label; light and dark.
- D4: School page: the rules between School / Address / Logo / Teacher / This school year read as dividers, not heavy; Print page: Paper / On the sheet headings; light, dark, phone; first heading in each card has no rule.
- D3: every page's inputs, dropdowns (arrow on the right, text not under it), the Subject searchable list, search boxes, textareas; focus ring visible when tabbing; disabled fields; gold, white, red and outline buttons: rise on hover, press down, disabled looks off; light and dark; phone (44px fields, 16px text); tables with many small ghost buttons do not look busy; the edge on inputs inside the Parts well is still visible.
- D2: side panel visibly in front of the page (shadow on its right edge) without looking heavy; collapsed panel too; active item raised, gold bar still on its left; sub-items; dark mode (panel is darker than the page, so only the edge line shows); phone drawer unchanged; top bar edge and shadow, then the gold hairline after scrolling; EN and Dark mode buttons.
- Cards read as raised off the page on every page, light and dark; not too heavy.
- Parts block on Test looks like a sunken well; inputs inside it are still easy to see.
- Home tool cards: rise a step on hover; empty/placeholder cards stay flat.
- Dialogs (About, class, learner...) clearly sit above the page.
- Dividers and chips look right with the slightly darker `--line`; tables unchanged apart from that (D5).
- Print preview of Home, Print page, a report: no shadows.

## Decisions made in D5 (tell me if wrong)
- The sliding tab pill loses its gold glow for a short neutral shadow (same reason as the D3 keys).
- Name-column shadow is always on, not only when scrolled sideways.

## Decisions made in D3 (tell me if wrong)
- Gold keys no longer glow or lift 2px; they rise 1px and press down 1px (a real key). Tell me if you want the S4 glow back.
- Ghost buttons stay flat (no shadow) so rows of them do not look busy.
- New test / Duplicate / Delete is not grouped yet (needs `TestPage.jsx`).

## Decisions made in D1 (tell me if wrong)
- Page colour darkened a little instead of adding a gradient or glow (your note: not an AI template).
- Cards keep the gold top edge on hover from S4; only tool cards get the e2 lift (big form cards stay still).
- Field edge `#7F8B98` (3:1) chosen over the softer option; used from D3.
- Radius 10px for cards (was 12).
