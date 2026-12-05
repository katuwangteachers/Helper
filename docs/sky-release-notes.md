# Release notes: the living sign-in sky (plan "sky")

## For teachers
- **Effects and animation** (Settings): Automatic, Always on, or Off. Automatic looks at this computer (reduced motion, Data Saver, memory, processor cores, a quick screen-speed test) and says what it chose and why. Off stops the moving scenery, cards sliding in and numbers rolling up everywhere in the app. The sign-in Calm button is the same setting.
- **A sun that travels.** The sign-in picture follows the real sun for Manila: it rises in the east, crosses the sky and sets in the west, and the sky colours follow its height (dawn, day, golden hour, night).
- **The real moon.** The moon shows today's real shape (crescent, quarter, full), rises and sets at the right times, and can be seen by day. It is calculated on the computer, so it is right without internet.
- **Optional moon check** (Settings > Effects and animation, on by default): once a day Katuwang asks a public almanac (US Naval Observatory) for the nearest new, quarter or full moon so the drawing is exact. Only the date and a fixed approximate place are sent. Nothing about you, your school or your learners. Off, or no internet: the moon is calculated here. Schools that must stay fully offline can also set `KATUWANG_SKY=off` on the computer.

## For the seller and the lawyer
- Privacy policy (`privacy-policy.md`, section 3) has a new "Moon check (optional)" bullet and one changed sentence. The copy in `kat/docs/legal/` must be identical. `compliance-audit.md` and `third-party.md` need one line each. `LEGAL_VERSION` is not changed; the lawyer decides whether teachers must accept again.
- The only outside call is made by the backend (`/api/sky/moon`, public like `/api/health`), cached for the day in the `sky-cache` folder beside the database, 4 second timeout, never an error on screen. The page's content-security policy stays `connect-src 'self'`.

## Known limits
- Place is Manila. Day length near the equator barely changes, so the sun's arc looks the same all year.
- The moon is drawn without its tilt. The internet check can move the phase by at most about one day.
- Where the almanac's answer shape is not as documented, the moon simply stays calculated.
