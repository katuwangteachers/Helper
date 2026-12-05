// lively L5: speed check of the PURE parts behind the sign-in page (not a unit test: no .test.js in the name).
// Run: node test/benchLogin.mjs     It does NOT time painting; for that paste test/frameBench.js into the browser console.
import { flagUp, moodOf, msToNextMinute } from '../lib/clockText.js'
import { welcomeLine } from '../lib/welcome.js'
import { birdPlan, minuteSeed } from '../lib/calm.js'
const N = 200000, base = new Date(2026, 11, 2, 15, 42).getTime()
const T = (label, f) => { const t0 = performance.now(); let x = 0; for (let i = 0; i < N; i++) x += f(new Date(base + i * 60000)) ? 1 : 0; const ms = performance.now() - t0; console.log(label.padEnd(28), ms.toFixed(0).padStart(5), 'ms for', N, 'calls =', ((ms * 1e6) / N).toFixed(0), 'ns each') }
T('flagUp', flagUp); T('moodOf', moodOf); T('welcomeLine', welcomeLine); T('msToNextMinute', msToNextMinute)
T('birdPlan', (d) => birdPlan(minuteSeed(d.getTime())).lane >= 0)
console.log('The stage wakes once a minute, so even the slowest line above costs nothing next to one repaint.')
