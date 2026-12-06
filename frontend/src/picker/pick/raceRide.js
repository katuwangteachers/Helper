// RC6 (plan "skins", Race v2): the snail hitchhiker. With Plot twist on, the snail hops on a racer that is passing, rides on its back, and about 14 em before
// the line (or shortly before its mount stops) leaps off and slides towards the tape. In the pond the snail racer itself does it (its samples are rewritten); in the other places a stowaway
// snail waits by the road and gets a ride (`hh` = its own samples). Pure and seeded; it runs last in `buildField`, so no other draw of the race changes.
// Rules (tested): the mount is never the snail and never the picked racer; the leap point is inside the course; a snail that is not the picked racer
// ends at least 3 em behind the picked racer; the picked racer is first.
import { ANIMAL_DATA, FIELD } from './raceField.js'

const REACH = 32; const HOP = 4; const LEAP = 6; const LEAP_AT = 14; const MIN_RIDE = 14
const lerp = (a, b, u) => a + (b - a) * u

export function rideOf({ racers, wi, rnd }) {
  const { N, L } = FIELD
  if (racers.length < 2) return null
  const sn = racers.findIndex((r) => r.animal === 'snail')
  const cand = racers.filter((r) => r.i !== wi && r.i !== sn && r.x[N] >= L - REACH)
  if (!cand.length) return null
  const m = cand[Math.floor(rnd() * cand.length)]
  const at = Math.min(L - LEAP_AT, m.x[N] - 10)                         // the leap point: 14 em before the line, or 10 em before the mount's own end if it stops short
  const k1 = Math.min(m.x.findIndex((x) => x >= at), N - LEAP - 2)         // runners speed up at the end, so the leap is kept clear of the last few samples
  if (k1 < 0) return null
  const own = sn >= 0 ? racers[sn] : null
  const win = racers[wi].x[N]; const mx1 = m.x[k1]
  const X0 = m.x[8] + 6                                                   // where the stowaway waits
  let k0 = own ? m.x.findIndex((x, k) => k >= 8 && x >= own.x[k]) : m.x.findIndex((x, k) => k >= 8 && x >= X0)
  if (k0 < 0) k0 = 8
  if (k1 - k0 < MIN_RIDE) return null
  const off = (k) => ANIMAL_DATA[m.animal].size * 3.2 * m.s[k]
  const E = own && sn === wi ? own.x[N] : Math.max(mx1, Math.min(own ? Math.max(own.x[N], mx1) : mx1 + 8, win - 3))
  const base = own ? { x: own.x[k0], y: own.y[k0], s: own.s[k0] } : { x: X0, y: m.y[k0], s: m.s[k0] }
  const gy = m.y[k1]; const gs = m.s[k1]; const xl = mx1 + Math.min(10, E - mx1)
  const X = []; const Y = []; const S = []
  for (let k = 0; k <= N; k += 1) {
    let x; let y; let s
    if (k < k0) ({ x, y, s } = own ? { x: own.x[k], y: own.y[k], s: own.s[k] } : base)
    else if (k < k0 + HOP) { const u = (k - k0) / HOP; x = lerp(base.x, m.x[k], u); y = lerp(base.y, m.y[k] - off(k), u) - Math.sin(Math.PI * u) * 2.5; s = lerp(base.s, m.s[k] * 0.9, u) }
    else if (k < k1) { x = m.x[k] - 0.6; y = m.y[k] - off(k); s = m.s[k] * 0.9 }
    else if (k < k1 + LEAP) { const u = (k - k1) / LEAP; x = lerp(mx1 - 0.6, xl, u); y = lerp(m.y[k1] - off(k1), gy, u) - Math.sin(Math.PI * u) * 5; s = lerp(m.s[k1] * 0.9, gs, u) }
    else { const u = (k - k1 - LEAP) / (N - k1 - LEAP); x = lerp(xl, E, u); y = gy; s = gs }
    X.push(x); Y.push(y); S.push(s)
  }
  if (own) { for (let k = k0; k <= N; k += 1) { own.x[k] = X[k]; own.y[k] = Y[k]; own.s[k] = S[k] }; own.x[N] = E }
  return { mount: m.i, snail: own ? own.i : null, k0, k1, hh: own ? null : { x: X, y: Y, s: S } }
}
