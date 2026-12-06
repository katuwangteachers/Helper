# Random Picker phone remote: what the phone can see and do (picker S22)

**Files:** `backend/app/phone_remote.py` (new), a few lines in `backend/app/phone.py`, `backend/tests/test_phone_remote.py`.
Same phone link as the photos: same ticket or 6-digit code, same token, same "link on only while a code is waiting or a phone is connected", same 2-hour idle rule. Memory only, nothing is written to disk.

## Routes
| Who | Route | What |
|---|---|---|
| This PC, signed in | `POST /api/phone/remote/publish` | The picker page posts its state about every 1.5 s. No phone connected: answers `{connected:false}` and keeps nothing. |
| This PC, signed in | `GET /api/phone/remote/commands` | The page reads **and clears** the taps. Answers `{connected, commands:[{id, cmd, value}]}`. Taps older than 10 s are dropped. |
| Phone (token) | `GET /api/phone/remote/state` | `{fresh, state, lang}`. `fresh` is false when the page has not published for 5 s (page closed or hidden). |
| Phone (token) | `POST /api/phone/remote/command` | One tap `{cmd, value}`. 409 when the picker page is not open, 429 when 20 taps wait, 400 for a bad command or value. |

## State the page publishes (anything else is dropped)
`screen` (`pick` or `groups`); counts `total`, `active`, `left`, `groupN`, `groupCount` (0 to 500); true/false `canPick`, `canPutBack`, `canStartOver`, `canPreview`, `canDeal`, `canClear`, `playing`, `repeats`, `hasGroups`, `showResult`; `speed` (`slow` `normal` `fast`); `gmode` (`size` `number`); `skins` and `gskins` (up to 20 `{id, name}`, name 30 characters); `skin`, `gskin` (must be in those lists); `groupWord` (20); `summary` (60, counts only, like "4 groups of 5"); `result` (60) **only kept when `showResult` is exactly `true`**.

## Commands (the only ones)
No value: `pick`, `putBack`, `startOver`, `preview`, `deal`, `clearGroups`, `toggleRepeats`. With value: `setScreen` (`pick`/`groups`), `setSpeed`, `setSkin` (id from `skins`), `setGroupSkin` (id from `gskins`), `setGroupMode`, `setGroupN` (whole number, clamped to 1..500). A tap never carries item text.

## Rules for S23 (PC side)
- Poll `commands` and publish on the same 1.5 s timer, only while the picker page is open and the phone link is connected.
- Run each command with the **same handler as the button or key** (so "nothing when the button is off" still holds). Skip a tap while a skin plays.
- Send `showResult: true` and `result` only for a saved or quick list whose "Show the result on my phone" is on; never for a class list, never item text in any other field.
- Stop publishing when the page closes; the phone then sees `fresh:false` after 5 s.

## Idle timer
A remote tap counts like a photo (keeps the phone connected). Reading the state does not, so a phone that only watches is let go after 2 hours.

## Privacy text (for S25, in-app and privacy-policy.md "Phone link")
Add: "With the Random Picker open, the phone can also act as a remote: it sees counts and style names (not the items) and can press Pick, Deal and similar buttons. The result is shown on the phone only if you switch that on for a saved or quick list. Nothing is saved."
