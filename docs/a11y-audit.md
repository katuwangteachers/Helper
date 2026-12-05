# Alt text, names and labels (plan "comply", C6, item 13)
Method: read all `.jsx` in src (brace-aware scan, not only grep), the phone page, and added `src/test/a11y.test.js` so a later change cannot silently undo this. Not run in a browser or with a screen reader.

## Result
| Part | Found | Verdict / change |
|---|---|---|
| `<img>` (11 in src, 2 on the phone page) | all have `alt`. Informative pictures (answer-sheet photo, imported sheet, school logo) have translated text | OK |
| `alt=""` on DepEd logo/seal (EcrPrint, AttendancePrint), school logo in report headers and the SchoolPage letterhead preview | each sits beside its own text (agency or school name), so empty alt is right | OK (decorative) |
| Checked-sheet print preview pictures (`CheckedPrintDialog`) | had `alt=""` but they are the content of the preview | FIXED: `alt` = "Checked answer sheet" (Filipino added) |
| Phone page photo preview (`#lookImg`) | `alt=""` | FIXED: text "The photo you just took" / Filipino, set with the language |
| Phone page thumbnails in the list | `alt=""`, the line next to each has its text | OK (decorative) |
| `<svg>` (22) | icons, rings, scenes are `aria-hidden`; QR code, brand mark, emblem, percent ring have `role="img"` + `aria-label`; the big circles in About/Home sit in an `aria-hidden` box | OK |
| Sheet and page previews (`SheetSvg`, `PageSvg`) | `aria-label` was fixed English ("Answer sheet page 1", "Printed page") | FIXED: they take a `label` from the Print page, translated (Filipino added); English stays the default |
| Icon-only buttons | `IconBtn` always sets `aria-label` and `title`; no unnamed `<button>` found (the few the scan flagged show a letter or a name as text) | OK, now tested |
| Form fields (171) | all inside a `<label>`, or have `htmlFor`/`aria-label`, except the paste box in the competency import | FIXED: `aria-label` on the textarea |
| Stray file inputs (Check drop zone, Backup) | focusable or readable next to the button that opens them | FIXED: `tabIndex -1` and `aria-hidden` (as `LicenseEntry` already did) |
| `<html lang>` | phone page sets `lang` when the language changes | OK. The app's `index.html` was not in the zips: please check it has `lang` |

## Not covered (needs you or a later session)
- Sales pages and the key tool: not in this src (C10).
- Colour contrast is C7; focus trap, tab order and the clickable `div`/`role="button"` zones (e.g. the Check drop zone: Enter/Space work) are C8.
- A screen reader (NVDA on Windows) was not used. A short spoken pass over Home, Check and Print is the real proof.
