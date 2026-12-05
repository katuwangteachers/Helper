# Claims and DepEd wording audit (plan "comply", C5, items 11 and 12)
Read from the code on 2026-12-05. Not legal advice. "You decide" = I cannot know the fact or the permission.

## Done in C5
- One line everywhere the app talks about itself: "Katuwang is an independent tool. It is not made, approved or endorsed by the Department of Education (DepEd). Check every output before you submit or print it officially." Shown on **About** and at the bottom of **Home**; the same sentence is already in the Terms (section 1) and is read at the first-run question. Text lives in `src/brand.js` (`DISCLAIMER`), Filipino in `lang.js`.
- Checked: no "official", "approved", "certified", "guaranteed", "accurate", "error-free", "100% compliant", numbers of users, ratings or testimonials anywhere in the app texts.

## Claims found
| # | Text | Where | Verdict | Action |
|---|---|---|---|---|
| 1 | "An all-in-one digital companion that simplifies..." | `brand.js` positioning (Home), About, Filipino line | Marketing wording, vague. "All-in-one" is a claim of completeness; the app does not cover every teacher task (no lesson plans, no SF10, for example) | You decide: keep, or soften to "A digital companion that helps with..." (one string in `brand.js` plus its two Filipino lines) |
| 2 | "TEACHERS, YOU DON'T HAVE TO DO EVERYTHING THE HARD WAY!" | About | Opinion/slogan, no fact claim | Keep |
| 3 | "Less time struggling with paperwork" | About | Benefit claim without measure | Keep without numbers; never add "saves X hours" unless you can show it |
| 4 | "Pursuant to DepEd Order 15 series of 2026" | printed class record header (`EcrPrint.jsx`) | Copies the heading of the DepEd form. It says the record follows that order, which is a statement that **you** must be able to stand behind | You decide: keep only if the layout and formulas really follow that order; the disclaimer says outputs must be checked |
| 5 | "DepEd adjusted table (DepEd Order 15, s. 2026)", "DepEd table", "DepEd mastery scale", "DepEd TR sheet", "SF2" | Settings, MPS, Results, Attendance | Descriptive use of public DepEd tables and form names ("works from"), not a claim of endorsement | Keep; the disclaimer covers it. Re-check the table values against the order text when DepEd issues a new one |
| 6 | DepEd **logo** and **seal** images printed on the class record and attendance (SF2) | `EcrPrint.jsx`, `AttendancePrint.jsx`, `src/images/deped_*.png` | Government marks. Printing them on forms a private product makes can look like an official product. I cannot tell whether you may ship them | **You decide (F6/F8 in todo.md):** (A) get written permission and keep; (B) do not ship the images, print a blank box or the school's own logo; (C) keep only on a form the teacher imports from DepEd themselves |
| 7 | Excel templates (SF2, e-class record) filled by the app | `src/templates/` (not in the zip I have) | Same question as 6: who made them, may they be shipped | You decide; list them in `docs/assets.md` |
| 8 | "Free", "Free trial", "Try Premium free for {n} days" | License page | True only if the trial really needs no code or payment and ends back at Free (as the app does); trial length must match the sales page (7 vs 14 days, F4) | Keep; make the sales page and the keygen tool say the same number |
| 9 | "Nothing is deleted" when a license ends | License page, Terms | True in the code (tested) | Keep |
| 10 | "Everything stays on this computer" | Terms, Privacy | True except the optional phone link on the same Wi-Fi, which the texts already mention | Keep |

## For the sales page (C10), same rules
- No invented reviews, user counts or "trusted by" lines. Use a testimonial only with the person's written OK and their real name or initials as they agreed.
- No claim of being "DepEd approved", "DepEd compliant" or "official". Say "follows public DepEd forms; check before submitting".
- Show the price, the term and the renewal price next to every "Premium" mention (item 10).


Update S10 (2026-12-05): row 1 fixed. "All-in-one" is gone from brand.js, About and the Filipino lines (now "A digital companion ..."); src/test/purpose.test.js keeps it out.
