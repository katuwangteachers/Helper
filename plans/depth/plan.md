# Plan: Depth (plan id "depth")

## Goal
The app looks flat: white cards on a near-white page, one border weight on everything, inputs, nested boxes and tables all on one level. Give it a back, a middle and a front, with one scale of edges and shading, **without looking like an AI template**.

## Exception to RULES.md line 7 ("no new look")
Same as brandtheme: this plan defines the new look through tokens in `depth.css`; no page picks its own edge or shadow.

## Look rules (what keeps it from looking like a template)
- Depth comes from **value steps** (page darker than card, wells darker than card), crisp edges and short tight shadows, like paper on a desk.
- NO glowing gold orb or gradient page background, no coloured shadows, no gradient bands, no frosted glass, no icon chip on every card header, no big soft blurs, no bounce.
- Radius 10px for cards (was 12), 8px for fields later. Gold stays the one accent: buttons, active marks, focus.
- Gold gradient only where it already is (primary buttons, active tab, badges).

## Tokens (`depth.css`, light and dark)
- Edges: `--line-soft` dividers and table rows; `--line-card` cards and dialogs (`--line` now equals it); `--line-field` inputs and secondary buttons, 3:1 against surface, surface-2 and sunk (tested); `--line-field-hover`.
- Shading: `--sunk` (wells), `--inset`, `--hl` (faint top light edge), `--e1` cards, `--e2` hovered tool cards and popovers, `--e3` dialogs. `--shadow` = `--e1`.
- Page `--bg` is now `#F0EEE8` (was `#F6F5F1`) so white cards stand off it; text pairs re-tested.
- Dark: depth from lighter surfaces going up, a 5% top light edge and black shadows; no glow.
- Print: no shadows.

## Sessions (each small)
- **D1** done: `depth.css` tokens, page value, cards, tool-card hover, test-part wells, dialog shadow, tests.
- **D2** done: side panel stands in front of the page (short cast shadow, edge line), raised active menu item, firm top bar edge and short shadow, raised language/theme buttons.
- **D3** done: fields as wells (firm `--line-field` edge, inset shadow, plain gold focus ring), drawn dropdown arrow, gold / white / red keys that go down when pressed. Grouping New test / Duplicate / Delete was NOT done (needs a page change; say if you want it).
- **D4** part 1 done: section headings inside long forms (a plain rule and weight, not chips). Part 2 done: the Parts block (numbered header on every part, "+ Add part" bar).
- **D5** done: tables and tabs: head on `--sunk`, soft row lines, hover row tint, lifted name column when scrolled sideways, inset track for Term tabs.
- **D6** dark-mode pass, print audit, contrast audit, by-eye run, todo cleanup.

## Decisions (defaults, tell me if wrong)
1. Strength: Medium (but with the look rules above).
2. Warm alabaster kept (a little darker), not cool silver-blue.
3. Field edge is the 3:1 compliant `#7F8B98` (heavier than the soft option; one token to change).
4. Parts block may change shape in D4 only if you say yes.
