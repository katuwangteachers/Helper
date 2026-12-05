# Keyboard audit (item 15, comply C8)

Read from the source (not run in a browser). `src/test/dialogFocus.test.js` keeps the rules.

## Fixed in C8
| Finding | Fix |
|---|---|
| Pop-ups (`Modal`, 24 dialogs) had Esc but Tab could leave the box and reach the page behind | `components/useDialogFocus.js`: focus goes in on open (a field with `autoFocus` keeps it), Tab and Shift+Tab wrap inside the top pop-up only |
| Focus was not given back when a pop-up closed | the hook returns focus to the button that opened it (not if that button is gone) |
| Legal gate ("Before you start") had no trap | same hook; it still has no Esc and no close button on purpose |
| No skip link: a keyboard user tabbed through the whole menu on every page | first Tab stop "Skip to main content" (Filipino: "Lumaktaw sa pangunahing nilalaman"), shown only while focused, moves focus to `<main id="main" tabIndex=-1>` |
| Two rules removed the focus line (`.att-who:focus-visible`, `.check-drop:focus-visible`) | removed `outline: none`; the global dark-gold line (C7) shows |

## Already fine (checked in the code)
- Every clickable thing is a real `button` or `a`; the scan finds no `div`, `span`, `li`, `td`, `img` or `svg` with `onClick` and no keyboard support (the menu scrim on phones is hidden from readers and Esc closes the drawer).
- Positive `tabIndex` values: none, so the tab order follows the page order.
- Combobox: arrows, Enter, Esc (Esc closes only the list, not the pop-up behind).
- Corner handles in the photo dialog (drag with a pointer) also move with the arrow keys.
- Sidebar groups use `aria-expanded`; the current page uses `aria-current`; Esc closes the phone drawer; Ctrl+B collapses the menu.
- Drag-and-drop zone on Check is a button (Enter or Space opens the file chooser).

## Not done (decide or check)
- Phone drawer (small screens): fixed in C8b. Focus goes in when it opens, Tab stays inside, focus returns to the menu button on close; closed, it is inert so Tab skips it.
- After you go to another page by keyboard, focus stays on the menu button (it is not moved to the page). Many users prefer that; say if you want it moved to the page heading.
- Spreadsheet-like grids (class record, results) were not walked cell by cell.
- The sales page was not in the zips.
