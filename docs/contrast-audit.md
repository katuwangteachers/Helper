# Contrast audit (item 14, comply C7)

Measured from `src/styles.css` and `src/depth.css` with the WCAG formula. Needs: 4.5 for normal text, 3 for large text, focus lines and control edges. `src/test/contrast.test.js` repeats the key pairs so they cannot drift.

## Changed in C7
| What | Before | After | Why |
|---|---|---|---|
| `--red` light (error text, warnings) | #C8553D: 3.75 on page, 4.35 on white | #B5422B: 4.79 on page, 5.56 on white | red is used as text in about 30 rules |
| text on danger buttons, dark theme | white on #E0735B: 3.10 | `--red-ink` #12171B: 5.82 (light theme keeps white: 5.56) | new token `--red-ink` |
| keyboard focus line, light theme | pale gold `--pencil`: 1.81 on page, 2.10 on white | `--edge-gold` #9C7C1F: 3.40 on page, 3.95 on white (dark theme #C9A53A: 6.8+) | one rule at the end of depth.css; six page rules that used a 70% pale gold now use the same colour |
| field edge `--line-field` light | #7F8B98: 2.99 on page | #75818C: 3.43 on page, 3.98 on white | 3:1 on every surface |
| "coming soon" tool cards | whole card at 75% opacity (text about 3.7) | no opacity; the dashed border still marks it | |
| preview wait label in the checked-print dialog | #777 on white: 4.48 | #666: 5.74 | |

## Measured pairs after the changes
| Theme | Text / line | On | Ratio | Result |
|---|---|---|---|---|
| light | --ink | --bg | 13.22 | ok |
| light | --ink | --surface | 15.34 | ok |
| light | --ink | --surface-2 | 14.57 | ok |
| light | --ink-soft | --surface | 5.88 | ok |
| light | --ink-soft | --bg | 5.07 | ok |
| light | --ink-soft | --surface-2 | 5.59 | ok |
| light | --accent-ink | --accent | 7.30 | ok |
| light | --accent-text | --surface | 6.06 | ok |
| light | --accent-text | --bg | 5.22 | ok |
| light | --accent-text | --surface-2 | 5.76 | ok |
| light | --good-ink | --good | 6.23 | ok |
| light | --good | --surface | 6.23 | ok |
| light | --good | --bg | 5.37 | ok |
| light | --red | --surface | 5.56 | ok |
| light | --red | --bg | 4.79 | ok |
| light | --red | --surface-2 | 5.28 | ok |
| light | --side-strong | --side | 15.34 | ok |
| light | --side-ink | --side | 8.69 | ok |
| light | --pencil | --side | 7.30 | ok |
| light | --gold | --side | 7.30 | ok |
| light | --pencil | --bg | 1.81 | FAIL needs 3 |
| light | --pencil | --surface | 2.10 | FAIL needs 3 |
| light | --accent | --bg | 1.81 | FAIL needs 3 |
| light | --accent | --surface | 2.10 | FAIL needs 3 |
| light | --line-field | --surface | 3.98 | ok |
| light | --line-field | --bg | 3.43 | ok |
| light | --edge-gold | --surface | 3.95 | ok |
| dark | --ink | --bg | 14.99 | ok |
| dark | --ink | --surface | 13.23 | ok |
| dark | --ink | --surface-2 | 14.00 | ok |
| dark | --ink-soft | --surface | 6.69 | ok |
| dark | --ink-soft | --bg | 7.58 | ok |
| dark | --ink-soft | --surface-2 | 7.08 | ok |
| dark | --accent-ink | --accent | 7.30 | ok |
| dark | --accent-text | --surface | 9.33 | ok |
| dark | --accent-text | --bg | 10.57 | ok |
| dark | --accent-text | --surface-2 | 9.88 | ok |
| dark | --good-ink | --good | 6.16 | ok |
| dark | --good | --surface | 5.51 | ok |
| dark | --good | --bg | 6.24 | ok |
| dark | --red | --surface | 5.13 | ok |
| dark | --red | --bg | 5.82 | ok |
| dark | --red | --surface-2 | 5.43 | ok |
| dark | --side-strong | --side | 18.69 | ok |
| dark | --side-ink | --side | 10.59 | ok |
| dark | --pencil | --side | 8.89 | ok |
| dark | --gold | --side | 8.89 | ok |
| dark | --pencil | --bg | 8.58 | ok |
| dark | --pencil | --surface | 7.57 | ok |
| dark | --accent | --bg | 8.58 | ok |
| dark | --accent | --surface | 7.57 | ok |
| dark | --line-field | --surface | 3.32 | ok |
| dark | --line-field | --bg | 3.76 | ok |
| dark | --edge-gold | --surface | 6.77 | ok |

The four "FAIL" rows (gold fill `--accent`/`--pencil` against the light page, 1.8 to 2.1) are accepted: the gold is a fill, never text; button text on gold is 7.3:1 and every gold button has a `--edge-gold` border (3.4:1), so the control is still found by its edge and its words.

## Not changed (your decision or out of scope)
- Printed forms (class record, test results page, attendance marks in `ecrPrint.css`, `trPage.css`, `resultsPage.css`) follow the DepEd paper layout on white. One band uses white on #999 (2.8:1) and the template navy header is fine; these are the official look, so I left them. Tell me if you want them darker.
- Disabled controls (opacity .45 to .55) are exempt in WCAG.
- Not measured: the sign-in scene (sky, sun, flag; text on top of drawings), images, and anything built in the browser at run time. See "Still to check by eye".
- The sales page was not in the zips.
