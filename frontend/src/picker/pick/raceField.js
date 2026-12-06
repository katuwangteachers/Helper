// Race field (plan "skins", S3b): the cast of each habitat, how fast each animal really runs, and the whole race as numbers.
// Pure: no React, no DOM. The picked name is already decided by draw.js, so the animal that is fastest *on the day* is dealt to the
// picked name; every other animal keeps its own pace, so a snail never beats a horse. Layout is seeded by the caller's rnd.
import { COURSE, buildRoute, hasRoute, routeZones } from './raceRoute.js'
import { rideOf } from './raceRide.js'
export const FIELD = { L: 420, S0: 6, END: 3, VIEW: 64, N: 120, GMIN: 17.5, GMAX: 30.5, LEAD: 46, MAP: 54, RMIN: 2, RMAX: 12, RDEF: 5 }
// How many animals run (the Racers setting): 2 to 12. More than the habitat has animals: the same kinds come back in another coat.
export const cleanRacers = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(FIELD.RMIN, Math.min(FIELD.RMAX, n)) : FIELD.RDEF }
// Animals shrink a little when the field is crowded so 12 still fit the ground.
export const crowdOf = (n) => (n <= 5 ? 1 : Math.max(0.66, 1 - (n - 5) * 0.05))

// kmh = real top speed (squeezed with a root so the slow ones stay on screen), gait = how the speed changes over a long course,
// endure = tires on a long course (sprinters < 1), size = drawing scale, la = leg swing in degrees.
export const ANIMAL_DATA = {
  cheetah: { name: 'Cheetah', kmh: 100, gait: 'sprint', endure: 0.85, size: 1, la: 40 },
  zebra: { name: 'Zebra', kmh: 65, gait: 'steady', endure: 1, size: 1.1, la: 32 },
  lion: { name: 'Lion', kmh: 58, gait: 'sprint', endure: 0.85, size: 1.1, la: 30 },
  giraffe: { name: 'Giraffe', kmh: 52, gait: 'steady', endure: 1, size: 1.25, la: 24 },
  elephant: { name: 'Elephant', kmh: 40, gait: 'plod', endure: 1, size: 1.4, la: 14 },
  horse: { name: 'Horse', kmh: 70, gait: 'steady', endure: 1, size: 1.15, la: 32 },
  dog: { name: 'Dog', kmh: 48, gait: 'steady', endure: 1, size: 0.95, la: 34 },
  rabbit: { name: 'Rabbit', kmh: 55, gait: 'hop', endure: 0.9, size: 0.8, la: 36 },
  pig: { name: 'Pig', kmh: 17, gait: 'plod', endure: 1, size: 0.95, la: 30 },
  duck: { name: 'Duck', kmh: 11, gait: 'waddle', endure: 1, size: 0.75, la: 30 },
  frog: { name: 'Frog', kmh: 8, gait: 'hop', endure: 1, size: 0.7, la: 36 },
  turtle: { name: 'Turtle', kmh: 1, gait: 'crawl', endure: 1, size: 0.8, la: 18 },
  snail: { name: 'Snail', kmh: 0.05, gait: 'crawl', endure: 1, size: 0.6, la: 0 },
  fox: { name: 'Fox', kmh: 48, gait: 'steady', endure: 1, size: 0.9, la: 34 },
  bear: { name: 'Polar bear', kmh: 40, gait: 'plod', endure: 1, size: 1.35, la: 18 },
  penguin: { name: 'Penguin', kmh: 12, gait: 'slide', endure: 1, size: 0.85, la: 26 },
  seal: { name: 'Seal', kmh: 25, gait: 'slide', endure: 1, size: 1, la: 0 },
}
export const HABITATS = [
  { id: 'savanna', name: 'Savanna', cast: ['cheetah', 'zebra', 'lion', 'giraffe', 'elephant'] },
  { id: 'farm', name: 'Farm', cast: ['horse', 'dog', 'rabbit', 'pig', 'duck'] },
  { id: 'pond', name: 'Pond', cast: ['frog', 'duck', 'turtle', 'snail'] },
  { id: 'arctic', name: 'Arctic', cast: ['fox', 'bear', 'penguin', 'seal'] },
]
export const DEFAULT_PLACE = 'savanna'
// Old saved choices were single animals: they move to that animal's home habitat.
const LEGACY = { turtle: 'pond', rabbit: 'farm', dog: 'farm', horse: 'farm', cat: 'farm', duck: 'pond', frog: 'pond', pig: 'farm', mouse: 'farm', snail: 'pond' }
export const cleanPlace = (v) => (HABITATS.some((h) => h.id === v) ? v : LEGACY[v] || DEFAULT_PLACE)
export const placeCast = (v) => HABITATS.find((h) => h.id === cleanPlace(v)).cast
export const paceOf = (id) => ANIMAL_DATA[id].kmh ** 0.22 * ANIMAL_DATA[id].endure

// How an animal's speed changes from start (t=0) to finish (t=1). Only the shape matters: each is rescaled so the total distance is its own.
const SHAPES = {
  sprint: (t) => 1.6 - t,
  steady: (t, p) => 1 + 0.07 * Math.sin(6.283 * (2 * t + p)),
  plod: (t) => 0.7 + 0.6 * t,
  hop: (t, p) => 1 + 0.5 * Math.sin(6.283 * (6 * t + p)),
  waddle: (t, p) => 1 + 0.12 * Math.sin(6.283 * (3 * t + p)),
  slide: (t) => 0.6 + 0.96 * t * t,
  crawl: () => 1,
}
export function progress(gait, phase, n = FIELD.N) {          // cumulative share of the distance at each of n+1 samples, 0 .. 1
  const f = SHAPES[gait] || SHAPES.steady
  const out = [0]; let sum = 0
  for (let k = 0; k < n; k += 1) { for (let j = 0; j < 8; j += 1) sum += Math.max(0.05, f((k + (j + 0.5) / 8) / n, phase)) / 8; out.push(sum) }
  return out.map((v) => v / sum)
}


// ---- Plot twist (terrain boosts) ------------------------------------------------------------------------------------------------
// With Plot twist on, two stretches of the track are a different ground (river, mud, hill, ice, deep snow). Each animal runs faster or
// slower there (multiplier below, 1 when not listed); a boost of 1.3 or more shows a bolt over the animal. The race is simulated along
// the track and the animal that really arrives first is dealt to the picked name, so the slow swimmer can win at the river.
export const TERRAIN = {
  river: { name: 'River crossing', mult: { duck: 2.4, frog: 2.2, turtle: 3, penguin: 2.7, seal: 2.8, bear: 1.3, elephant: 1.15, dog: 1.2, pig: 1.1, snail: 1.2, horse: 0.8, cheetah: 0.6, lion: 0.65, zebra: 0.7, giraffe: 0.65, rabbit: 0.6, fox: 0.75 } },
  mud: { name: 'Mud pit', mult: { pig: 2.2, turtle: 2, snail: 2.6, elephant: 1, duck: 1.1, frog: 1.2, bear: 0.9, dog: 0.85, lion: 0.8, fox: 0.8, zebra: 0.75, horse: 0.7, rabbit: 0.7, giraffe: 0.7, penguin: 0.7, cheetah: 0.65, seal: 0.8 } },
  hill: { name: 'Rocky hill', mult: { rabbit: 2, fox: 1.7, horse: 1.5, frog: 1.6, giraffe: 1.4, dog: 1.35, lion: 1.1, zebra: 1.1, cheetah: 0.9, bear: 0.8, pig: 0.7, elephant: 0.6, duck: 0.6, turtle: 0.7, snail: 0.6, penguin: 0.6, seal: 0.5 } },
  plain: { name: 'Open plain', mult: { cheetah: 2, horse: 1.8, lion: 1.7, fox: 1.7, zebra: 1.6, dog: 1.5, rabbit: 1.4, giraffe: 1.3, bear: 1, pig: 0.9, elephant: 0.8, duck: 0.8, penguin: 0.7, seal: 0.7 } },
  pads: { name: 'Lily pads', mult: { frog: 2.8, snail: 2, turtle: 1.3, duck: 0.9 } },
  ice: { name: 'Slippery ice', mult: { penguin: 3.2, seal: 2.4, bear: 1, fox: 0.7 } },
  drift: { name: 'Deep snow', mult: { bear: 1.5, fox: 1.4, seal: 0.7, penguin: 0.6 } },
}
export const HAB_TERRAIN = { savanna: ['river', 'mud', 'hill', 'plain'], farm: ['river', 'mud', 'hill', 'plain'], pond: ['river', 'mud', 'pads'], arctic: ['river', 'ice', 'drift', 'plain'] }
export const BOOST_AT = 1.3
const zoneMult = (id, kind) => (TERRAIN[kind].mult[id] ?? 1)
const ramp = (x, a, b) => Math.max(0, Math.min(1, Math.min((x - a) / 3, (b - x) / 3)))
const multAt = (id, x, zones) => { let m = 1; for (const z of zones) { const k = ramp(x, z.x0, z.x1); if (k > 0) m *= 1 + (zoneMult(id, z.kind) - 1) * k } return m }
export const TWIST_MARGIN = 3
const STEPS = 400
const MAX_BOOST = 2.8          // ground and event boosts together never go beyond this, or the camera lurches after the leader

// ---- Fair odds (RC1) -------------------------------------------------------------------------------------------------------------
// The pick is already decided, so which animal carries it is free. The winning animal is drawn by chance (every racer 1 in n), then the
// race is written backwards: faster-on-paper rivals get mishaps, the winner gets a surge late on, and a layout is only accepted when the
// winner crosses first by a visible margin, the lead changes hands and the top two finish close (a photo finish).
// Real pace is squeezed (cheetah : snail about 1.6 : 1 instead of 4.5 : 1) so luck and events can settle it; `paceOf` stays the honest
// pace (used for the legs' cadence).
export const fairPace = (id) => paceOf(id) ** 0.35
// Events: a stretch where the speed is multiplied. `bad` ones go mostly to the favourites, `good` ones to the winner and the slow.
export const EVENTS = {
  nap: { good: false, mult: 0.12, len: [10, 16] }, snack: { good: false, mult: 0.2, len: [6, 10] }, selfie: { good: false, mult: 0.3, len: [5, 8] },
  peel: { good: false, mult: 0.35, len: [5, 8] }, dizzy: { good: false, mult: 0.45, len: [7, 11] }, wrong: { good: false, mult: 0.4, len: [8, 12] },
  turbo: { good: true, mult: 2, len: [9, 14] }, tail: { good: true, mult: 1.55, len: [14, 20] },
}
const BAD = ['nap', 'snack', 'selfie', 'peel', 'dizzy', 'wrong']; const GOOD = ['turbo', 'tail']
const evAt = (ev, x) => { let m = 1; for (const e of ev || []) { const k = ramp(x, e.x0, e.x1); if (k > 0) m *= 1 + (e.mult - 1) * k } return m }
const pickOf = (list, rnd) => list[Math.floor(rnd() * list.length)]

function pickZones(habitat, rnd) {
  const kinds = HAB_TERRAIN[habitat] || HAB_TERRAIN.savanna
  const i = Math.floor(rnd() * kinds.length); const j = (i + 1 + Math.floor(rnd() * (kinds.length - 1))) % kinds.length
  const la = 70 + rnd() * 24; const lb = 70 + rnd() * 24
  const a0 = 40 + rnd() * 60; const b0 = a0 + la + 30 + rnd() * 40
  return [{ kind: kinds[i], x0: a0, x1: a0 + la }, { kind: kinds[j], x0: b0, x1: b0 + lb }]
}
function mkEvent(kind, rnd, dist, lo, hi, strength = 1) {
  const e = EVENTS[kind]; const len = (e.len[0] + rnd() * (e.len[1] - e.len[0])) * 1.6 * (e.good ? 1 : Math.min(2.2, strength))
  const x0 = FIELD.S0 + dist * (lo + rnd() * Math.max(0.01, hi - lo)) - len / 2
  return { id: kind, good: e.good, x0, x1: x0 + len, mult: e.good ? Math.min(2.6, 1 + (e.mult - 1) * strength) : e.mult }       // a surge never goes beyond 2.6x, or the camera lurches
}
function storyEvents(pool, win, rnd, dist, strength) {
  const order = pool.map((_, i) => i).sort((a, b) => pool[b].T - pool[a].T)
  pool.forEach((a, i) => {
    a.ev = []
    const fav = order.indexOf(i) < Math.ceil(pool.length / 2)
    const nBad = i === win ? (rnd() < 0.3 ? 1 : 0) : (fav ? 1 + (rnd() < 0.5 ? 1 : 0) : (rnd() < 0.4 ? 1 : 0)) + Math.floor(strength - 1)
    for (let k = 0; k < nBad; k += 1) a.ev.push(mkEvent(pickOf(BAD, rnd), rnd, dist, 0.1, 0.78, strength))
    if (i === win) a.ev.push(mkEvent(pickOf(GOOD, rnd), rnd, dist, 0.55, 0.8, 1 + (strength - 1) * 2))
    else if (rnd() < (fav ? 0.25 : 0.5)) a.ev.push(mkEvent(pickOf(GOOD, rnd), rnd, dist, 0.1, 0.8))
  })
}
// Time to reach each step of the track for every racer; the shape of the gait is read along the distance.
function runTimes(list, zones, dist) {
  const dx = dist / STEPS
  return list.map((a) => {
    const f = SHAPES[ANIMAL_DATA[a.id].gait] || SHAPES.steady; const ts = [0]; let t = 0
    for (let j = 0; j < STEPS; j += 1) { const u = (j + 0.5) / STEPS; const x = FIELD.S0 + (j + 0.5) * dx; t += dx / (a.T * Math.max(0.35, f(u, a.ph)) * Math.min(MAX_BOOST, multAt(a.id, x, zones) * evAt(a.ev, x))); ts.push(t) }
    return ts
  })
}
const xAtTime = (ts, tau, dist) => {            // where on the track (em from the start) a racer is at time tau
  if (tau >= ts[STEPS]) return dist
  let lo = 0; let hi = STEPS
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= tau) lo = mid; else hi = mid }
  return ((lo + (tau - ts[lo]) / (ts[hi] - ts[lo])) / STEPS) * dist
}
function storyRun(pool, habitat, rnd, dist, twist, win, fixed = null) {
  pool.forEach((a) => { a.T = fairPace(a.id) * a.form })
  const paper = pool.reduce((b, a, i) => (a.T > pool[b].T ? i : b), 0)
  let fallback = null
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const zones = twist ? (fixed || pickZones(habitat, rnd)) : []
    storyEvents(pool, win, rnd, dist, 1 + attempt * 0.03)
    const ts = runTimes(pool, zones, dist)
    const fin = ts.map((t) => t[STEPS]); const wi = fin.indexOf(Math.min(...fin)); const tw = fin[wi]
    if (wi !== win) continue
    let gap = Infinity; fin.forEach((t, i) => { if (i !== wi) gap = Math.min(gap, dist - xAtTime(ts[i], tw, dist)) })
    const run = { zones, ts, wi, tw, evs: pool.map((a) => a.ev), twisted: win !== paper, gap }
    if (gap < TWIST_MARGIN) { if (!fallback) fallback = run; continue }
    let lc = 0; let prev = -1
    for (let k = 0; k <= FIELD.N; k += 1) { const tau = (k / FIELD.N) * tw; let lead = 0; let lx = -1; ts.forEach((t, i) => { const x = xAtTime(t, tau, dist); if (x > lx) { lx = x; lead = i } }); if (prev >= 0 && lead !== prev) lc += 1; prev = lead }
    const need = attempt < 150 ? 2 : attempt < 250 ? 1 : 0
    if (lc >= need && (gap <= 9 || attempt >= 250)) return { ...run, leadChanges: lc }
    if (!fallback) fallback = { ...run, leadChanges: lc }
  }
  if (fallback) return fallback
  for (let pass = 0; pass < 60; pass += 1) {           // last resort, practically never reached: give the winner more pace until it wins
    pool[win].T *= 1.12
    const zones = twist ? (fixed || pickZones(habitat, rnd)) : []; const ts = runTimes(pool, zones, dist)
    const fin = ts.map((t) => t[STEPS]); if (fin.indexOf(Math.min(...fin)) === win) return { zones, ts, wi: win, tw: fin[win], evs: pool.map((a) => a.ev), twisted: true, gap: 0, leadChanges: 0 }
  }
  return null
}

// ---- The scenery as a loop (no huge layers) --------------------------------------------------------------------------------------
// Far, middle and ground scenery are each three chunks of 46 em that leapfrog: a chunk that has left the window on the left jumps to
// the right of the others while it is out of sight. Only about 3 x 46 em of art exists per layer, all of it drawn before the race starts,
// so nothing is left half drawn while it scrolls (a 224 em wide layer was). `p` = how much of the camera the layer follows.
export const LOOP = { CW: 46, C: 3, P: [0.25, 0.55, 1] }
export function loopFrames(p, j, cam) {          // [[fraction of the race, translateX em]], the jump written as two frames in a row
  const { CW, C } = LOOP; const T = CW * C; const lo = -CW; const N = cam.length - 1
  const raw = cam.map((c) => j * CW - p * c); const idx = (v) => Math.floor((v - lo) / T)
  const out = []
  for (let k = 0; k <= N; k += 1) {
    if (k > 0) for (let q = idx(raw[k - 1]); q > idx(raw[k]); q -= 1) {      // crossed the left edge: out of sight, so it jumps right
      const edge = lo + q * T; const f = (raw[k - 1] - edge) / (raw[k - 1] - raw[k]); const at = Math.min((k - 1 + f) / N, (k - 1e-4) / N)
      out.push([at, lo], [at + 1e-6, lo + T])
    }
    out.push([k / N, lo + (((raw[k] - lo) % T) + T) % T])
  }
  return out
}

const smooth = (a, passes) => { let v = a.slice(); for (let p = 0; p < passes; p += 1) v = v.map((x, k) => (k === 0 || k === v.length - 1 ? x : 0.25 * v[k - 1] + 0.5 * x + 0.25 * v[k + 1])); return v }
const MIN_DY = 2.9; const GAP_X = 8.5

// count racers, `w` is the picked one's index. Returns each racer's animal, x (world em), y (ground em), depth scale per sample, the camera and the winner.
// More racers than the habitat has animals: the kinds come round again (v = which round, drawn in another coat). twist = terrain boosts.
export function buildField({ habitat, count, w, rnd, twist = false }) {
  const { L, S0, END, N, GMIN, GMAX, LEAD } = FIELD
  const cast = placeCast(habitat)
  const n = Math.max(1, Math.min(count, FIELD.RMAX))
  const order = []
  for (let round = 0; order.length < n; round += 1) {
    const c = cast.slice(); for (let i = c.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [c[i], c[j]] = [c[j], c[i]] }
    c.forEach((id) => { if (order.length < n) order.push({ id, v: round % 4 }) })
  }
  const pool = order.map((o) => ({ ...o, form: 0.94 + rnd() * 0.12, ph: rnd() }))
  const wi = Math.min(w, n - 1)
  const dist = L + END - S0
  const crowd = crowdOf(n)
  const win = Math.min(Math.floor(rnd() * n), n - 1)         // the animal that carries the pick: drawn by chance, every racer 1 in n
  const route = hasRoute(habitat) ? buildRoute(habitat, rnd, L + END) : null       // RC3: the stages of the course; with Plot twist their grounds are the stretches
  const run = n > 1 ? storyRun(pool, habitat, rnd, dist, !!twist, win, route ? routeZones(route) : null) : null
  let racers; let zones = []
  if (run) {
    zones = run.zones
    const rest = pool.filter((_, i) => i !== win); const animals = Array.from({ length: n }, (_, i) => (i === wi ? pool[win] : rest.shift()))
    racers = animals.map((a, i) => {
      const pi = pool.indexOf(a); const ts = run.ts[pi]
      const x = Array.from({ length: N + 1 }, (_, k) => S0 + (k === N && i === wi ? dist : xAtTime(ts, (k / N) * run.tw, dist)))
      const bo = x.map((v) => (multAt(a.id, v, zones) * evAt(a.ev, v) >= BOOST_AT ? 1 : 0))
      return { i, animal: a.id, v: a.v, x, y: [], s: [], bo: twist || bo.some(Boolean) ? bo : null, ev: run.evs[pi], win: i === wi }
    })
  } else {
    pool.forEach((a) => { a.R = paceOf(a.id) * a.form })
    racers = pool.map((a, i) => ({ i, animal: a.id, v: a.v, x: progress(ANIMAL_DATA[a.id].gait, a.ph).map((p) => S0 + dist * p), y: [], s: [], bo: null, ev: [], win: i === wi }))
  }
  // Side by side: each animal weaves across the ground on its own slow wave; where two get close the one behind is nudged out of the way.
  const minDy = MIN_DY * crowd; const gapX = GAP_X * (0.7 + 0.3 * crowd)
  const slots = Array.from({ length: n }, (_, j) => GMIN + ((GMAX - GMIN) * (j + 0.5)) / n)
  for (let j = slots.length - 1; j > 0; j -= 1) { const k = Math.floor(rnd() * (j + 1)); [slots[j], slots[k]] = [slots[k], slots[j]] }
  const wave = racers.map((_, i) => ({ a: (2.4 + rnd() * 1.6) * (n > 6 ? 0.6 : 1), f: (1.1 + rnd() * 1.3) * 1.6, p: rnd(), base: slots[i] }))
  const Y = Array.from({ length: N + 1 }, () => [])
  for (let k = 0; k <= N; k += 1) {
    const t = k / N; const rp = Math.min(1, t * 6)
    const y = racers.map((r, i) => wave[i].base + rp * wave[i].a * Math.sin(6.283 * (wave[i].f * t + wave[i].p)))
    for (let pass = 0; pass < 8; pass += 1) {
      for (let a = 0; a < n; a += 1) for (let b = a + 1; b < n; b += 1) {
        if (Math.abs(racers[a].x[k] - racers[b].x[k]) >= gapX) continue
        const dy = y[b] - y[a]; const need = minDy - Math.abs(dy)
        if (need <= 0) continue
        const dir = dy === 0 ? (a < b ? 1 : -1) : Math.sign(dy)
        y[a] -= (dir * need) / 2; y[b] += (dir * need) / 2
      }
      for (let a = 0; a < n; a += 1) y[a] = Math.min(GMAX, Math.max(GMIN, y[a]))
    }
    Y[k] = y
  }
  racers.forEach((r, i) => {
    r.y = smooth(Y.map((row) => row[i]), 2)
    r.s = r.y.map((v) => (0.86 + (0.14 * (v - GMIN)) / (GMAX - GMIN)) * crowd)
  })
  const lead = Array.from({ length: N + 1 }, (_, k) => Math.max(...racers.map((r) => r.x[k])))
  const camMax = L + END - LEAD
  let cam = smooth(lead.map((v) => Math.min(camMax, Math.max(0, v - LEAD))), 3)
  cam = cam.map((v, k) => (k === N ? camMax : Math.min(camMax, Math.max(0, v))))
  for (let k = 1; k <= N; k += 1) cam[k] = Math.max(cam[k], cam[k - 1])
  const ride = twist && run ? rideOf({ racers, wi, rnd }) : null          // RC6: the snail hitchhiker (last, so nothing else in the race changes)
  return { racers, cam, route, ride, winner: wi, camMax, zones, twist: !!(run && twist), twisted: !!(run && run.twisted), leadChanges: run ? run.leadChanges ?? 0 : 0, crowd }
}

// RC5: when the crowd stands up, as a share (0 to 1) of the run: the first sample where the winner is within `gap` em of the line.
export function standAt(f, gap = 30) {
  const w = f.racers[f.winner]; if (!w) return 0.85
  const k = w.x.findIndex((x) => x >= FIELD.L - gap)
  return k < 0 ? 0.85 : Math.round((k / FIELD.N) * 1000) / 1000
}

// The keyframes for one race: every racer, the camera and the scenery layers. transform only.
export function fieldCss(f) {
  const { N } = FIELD
  const kf = (name, vals) => `@keyframes ${name}{${vals.map((v, k) => `${((k * 100) / N).toFixed(2)}%{transform:${v}}`).join('')}}`
  const e = (v) => v.toFixed(2)
  const out = []
  f.racers.forEach((r) => {
    out.push(kf(`rcx${r.i}`, r.x.map((x, k) => `translate(${e(x)}em,${e(r.y[k])}em) scale(${r.s[k].toFixed(3)})`)))
    out.push(`.rc-x${r.i}{animation-name:rcx${r.i}}`)
    if (r.bo) out.push(`@keyframes rcb${r.i}{${r.bo.map((v, k) => `${((k * 100) / N).toFixed(2)}%{opacity:${v}}`).join('')}}.rc-b${r.i}{animation-name:rcb${r.i}}`)
  })
  ;[...COURSE.P, COURSE.SKY_P].forEach((p, li) => out.push(`${kf(`rcP${li}`, f.cam.map((c) => `translateX(${e(-p * c)}em)`))}.rc-p${li}{animation-name:rcP${li}}`))
  if (f.ride && f.ride.hh) { const h = f.ride.hh; out.push(kf('rch', h.x.map((x, k) => `translate(${e(x)}em,${e(h.y[k])}em) scale(${h.s[k].toFixed(3)})`))); out.push('.rc-hh{animation-name:rch}') }
  out.push(kf('rccam', f.cam.map((c) => `translateX(${e(-c)}em)`)))
  out.push('.rc-cam{animation-name:rccam}')
  LOOP.P.forEach((p, li) => { for (let j = 0; j < LOOP.C; j += 1) out.push(`@keyframes rcL${li}${j}{${loopFrames(p, j, f.cam).map(([t, v]) => `${(t * 100).toFixed(4)}%{transform:translateX(${v.toFixed(2)}em)}`).join('')}}.rc-l${li}${j}{animation-name:rcL${li}${j}}`) })
  return out.join('')
}
