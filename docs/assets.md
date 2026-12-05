# Images, icons, fonts, data files (plan "comply", C1, item 19)
Status: OK = own work or no license issue; ? = you must tell me the source; RISK = may need permission.

| Asset | Where | Source / license | Status |
|---|---|---|---|
| `src/images/deped_logo.png` (47 KB) | printed on ECR and attendance sheet (`EcrPrint`, `AttendancePrint`, alt="") | DepEd's own mark; owner: it is the official DepEd template, keep as is (decision 2026-12-05) | kept by decision; the "independent tool, not endorsed by DepEd" line is in the app |
| `src/images/deped_seal.png` (173 KB) | same | DepEd's own seal; kept by the same decision | kept by decision |
| Katuwang emblem and wordmark | `BrandLogo.jsx`, `BrandLockup.jsx`, `icon.svg` (not in zip) | drawn in code (K2 clock, gold/silver) | OK if you drew it; "Katuwang" trademark/DTI check is yours |
| UI icons | `Icons.jsx` (`PATHS`, 24px line style) | SVG drawings made with Claude AI (owner's answer, 2026-12-05) | OK as stated. Some shapes look like common set shapes (Lucide ISC, Feather MIT); if you ever learn one was copied from a set, add that set's notice |
| Fonts | none bundled; `--sans: system-ui, 'Segoe UI', Roboto, Arial` | the user's own system fonts | OK |
| Excel templates `templates/ECR.xlsx`, `FINAL.xlsx`, `gmrcECR.xlsx`, `sshsECR.xlsx`, `sshsFINAL.xlsx`, `ECRALL.xlsx`, `SF2.xlsx` | `ecrTemplateFiles.js`, `sf2Template.js` | folder NOT in the zips; owner: they are the official DepEd templates, keep as is (2026-12-05) | kept by decision; `gmrc`/`sshs` names still look school-specific: confirm they are DepEd forms too |
| `src/data/psgc.json` ("PSGC 30 September 2026") | school address pickers | Philippine Statistics Authority PSGC (public data) | OK; add "Source: PSA PSGC" to About |
| School logo uploaded by the teacher | app.db `school.logo` (<=1 MB PNG/JPEG) | the teacher's own | OK; terms: the user confirms the right to use it |
| Audio, video, stock photos, web images | none found | - | OK |
| Facebook banner and profile (`Katuwang-FB-*.png`) | made in chat, 2026-12-05 | original drawing using your emblem; no photos | OK |

## To do
- Decided 2026-12-05: DepEd logo, seal and templates stay; icons are SVG drawings made with Claude AI.
- C6: keep "alt" empty only for purely decorative use.
- C2/C11: "Open-source notices" and "Credits" lines in About.
