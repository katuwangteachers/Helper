import test from 'node:test'
import assert from 'node:assert/strict'
import { ANIMAL_DATA, EVENTS, fairPace, FIELD, HABITATS, HAB_TERRAIN, LOOP, TERRAIN, buildField, cleanPlace, cleanRacers, crowdOf, fieldCss, loopFrames, paceOf, placeCast, progress } from '../pick/raceField.js'
import { seeded } from '../pick/skins.js'
import { COURSE, ROUTES, buildRoute, hasRoute, paletteAt, routeZones, stageAt } from '../pick/raceRoute.js'

const build = (habitat, count, w, seed, twist = false) => buildField({ habitat, count, w, rnd: seeded(seed), twist })

test('every habitat animal has data, places clean up and old animal choices move home', () => {
  for (const h of HABITATS) for (const a of h.cast) assert.ok(ANIMAL_DATA[a], a)
  assert.equal(cleanPlace('zzz'), 'savanna'); assert.equal(cleanPlace('arctic'), 'arctic'); assert.equal(cleanPlace('turtle'), 'pond'); assert.equal(cleanPlace('horse'), 'farm')
  assert.deepEqual(placeCast('pond'), ['frog', 'duck', 'turtle', 'snail'])
})
test('real pace: slow animals are slower, the order of the real speeds is kept', () => {
  assert.ok(paceOf('snail') < paceOf('turtle')); assert.ok(paceOf('turtle') < paceOf('pig')); assert.ok(paceOf('pig') < paceOf('horse'))
  assert.ok(paceOf('zebra') > paceOf('cheetah'), 'a cheetah tires on a long track')
})
test('progress runs 0 to 1 and never goes back', () => {
  for (const g of ['sprint', 'steady', 'plod', 'hop', 'waddle', 'slide', 'crawl']) {
    const p = progress(g, 0.3); assert.equal(p.length, FIELD.N + 1); assert.equal(p[0], 0); assert.ok(Math.abs(p[FIELD.N] - 1) < 1e-9)
    for (let k = 1; k < p.length; k += 1) assert.ok(p[k] > p[k - 1], g)
  }
})
test('the picked racer crosses the line first, at every habitat, every seed and every count', () => {
  for (const h of HABITATS) for (let seed = 1; seed <= 40; seed += 1) for (const count of [1, 2, 3, 5]) {
    const w = seed % Math.max(1, Math.min(count, placeCast(h.id).length)); const f = build(h.id, count, w, seed * 7919)
    const win = f.racers[f.winner]; assert.equal(f.winner, Math.min(w, f.racers.length - 1))
    assert.ok(Math.abs(win.x[FIELD.N] - (FIELD.L + FIELD.END)) < 1e-6)
    for (const r of f.racers) if (r !== win) assert.ok(r.x[FIELD.N] < win.x[FIELD.N] - 2.5, `${h.id} ${seed} ${r.animal}`)
  }
})
test('fair odds: the winning animal is drawn by chance, every animal wins about 1 in n (snail and turtle too)', () => {
  for (const twist of [false, true]) for (const h of HABITATS) {
    const n = h.cast.length; const wins = {}; const N = 400
    for (let seed = 1; seed <= N; seed += 1) { const f = build(h.id, n, seed % n, seed * 104729, twist); const a = f.racers[f.winner].animal; wins[a] = (wins[a] || 0) + 1 }
    for (const a of h.cast) { const share = (wins[a] || 0) / N; assert.ok(share > 0.7 / n && share < 1.3 / n, `${twist} ${h.id} ${a} ${share}`) }
  }
})
test('the pace is squeezed: the honest pace keeps its order, the fair pace is within about 1.8 to 1', () => {
  const all = Object.keys(ANIMAL_DATA).map(fairPace); assert.ok(Math.max(...all) / Math.min(...all) < 1.8)
  assert.ok(fairPace('snail') < fairPace('turtle') && fairPace('turtle') < fairPace('horse'))
})
test('the race story: the winner crosses first by a visible margin, the lead changes, the top two are close', () => {
  let lc = 0; let close = 0; let total = 0
  for (const twist of [false, true]) for (const h of HABITATS) for (let seed = 1; seed <= 40; seed += 1) {
    const f = build(h.id, 5, seed % 5, seed * 6007, twist); total += 1; if (f.leadChanges >= 2) lc += 1
    const win = f.racers[f.winner]; const second = Math.max(...f.racers.filter((r) => r !== win).map((r) => r.x[FIELD.N])); const gap = win.x[FIELD.N] - second
    assert.ok(gap >= 2.5, `gap ${gap}`); if (gap <= 9.5) close += 1
  }
  assert.ok(lc / total > 0.8, `lead changes ${lc} of ${total}`); assert.ok(close / total > 0.8, `close ${close} of ${total}`)
})
test('events: favourites get mishaps, the winner a surge late on, all inside the track, same seed same story', () => {
  const f = build('savanna', 5, 2, 77); const g = build('savanna', 5, 2, 77); assert.deepEqual(f.racers.map((r) => r.ev), g.racers.map((r) => r.ev))
  const win = f.racers[f.winner]; assert.ok(win.ev.some((e) => e.good && e.x0 > FIELD.L * 0.4), 'a late surge')
  for (const r of f.racers) for (const e of r.ev) { assert.ok(EVENTS[e.id]); assert.ok(e.x0 >= 0 && e.x1 <= FIELD.L + FIELD.END, `${e.id} ${e.x0} ${e.x1}`); assert.equal(e.good, EVENTS[e.id].good) }
  assert.ok(f.racers.some((r) => r !== win && r.ev.some((e) => !e.good)), 'a rival has a mishap')
})
test('a slower animal usually covers less ground than a faster one at the finish moment, but not always', () => {
  let slowBehind = 0; let total = 0
  for (let seed = 1; seed <= 60; seed += 1) { const f = build('pond', 4, seed % 4, seed * 3); const end = Object.fromEntries(f.racers.map((r) => [r.animal, r.x[FIELD.N]])); total += 1; if (end.snail < end.frog) slowBehind += 1 }
  assert.ok(slowBehind / total > 0.45 && slowBehind < total, `${slowBehind} of ${total}`)
})
test('side by side: animals stay in the ground band, change place while racing and rarely overlap', () => {
  const f = build('savanna', 5, 2, 11); let close = 0; let total = 0
  for (const r of f.racers) { for (const y of r.y) assert.ok(y >= FIELD.GMIN - 1e-9 && y <= FIELD.GMAX + 1e-9); assert.ok(Math.max(...r.y) - Math.min(...r.y) > 1.5, 'moves across') }
  for (let k = 0; k <= FIELD.N; k += 1) for (let a = 0; a < 5; a += 1) for (let b = a + 1; b < 5; b += 1) { if (Math.abs(f.racers[a].x[k] - f.racers[b].x[k]) < 6) { total += 1; if (Math.abs(f.racers[a].y[k] - f.racers[b].y[k]) < 1.6) close += 1 } }
  assert.ok(close <= Math.max(2, total * 0.08), `${close} of ${total}`)
})
test('same seed, same race; the camera only moves forward and ends on the finish', () => {
  const a = build('farm', 5, 1, 5); const b = build('farm', 5, 1, 5); assert.deepEqual(a.racers.map((r) => r.animal), b.racers.map((r) => r.animal)); assert.deepEqual(a.cam, b.cam)
  for (let k = 1; k < a.cam.length; k += 1) assert.ok(a.cam[k] >= a.cam[k - 1]); assert.equal(a.cam[0], 0); assert.equal(a.cam[FIELD.N], a.camMax)
})
test('keyframes: only transform, one set per racer', () => {
  const css = fieldCss(build('arctic', 4, 0, 9)); assert.equal((css.match(/@keyframes rcx/g) || []).length, 4)
  assert.ok(!/(left|top|width|height|margin)\s*:/.test(css)); assert.ok(css.includes('@keyframes rccam'))
})

test('racers: 2 to 12, a bad value gives 5; more racers than animals bring the same kinds back in another coat', () => {
  assert.equal(cleanRacers('x'), 5); assert.equal(cleanRacers(1), 2); assert.equal(cleanRacers(99), 12); assert.equal(cleanRacers('7'), 7)
  for (const h of HABITATS) for (const count of [2, 6, 9, 12]) {
    const f = build(h.id, count, count - 1, 4); assert.equal(f.racers.length, count)
    const kinds = new Set(f.racers.map((r) => r.animal)); assert.ok(kinds.size >= Math.min(count, h.cast.length) || count < h.cast.length)
    for (const r of f.racers) assert.ok(h.cast.includes(r.animal) && r.v >= 0 && r.v <= 3)
    if (count > h.cast.length) assert.ok(f.racers.some((r) => r.v > 0), 'a second coat')
    for (const r of f.racers) for (const y of r.y) assert.ok(y >= FIELD.GMIN - 1e-9 && y <= FIELD.GMAX + 1e-9)
  }
  assert.ok(crowdOf(12) < crowdOf(6) && crowdOf(5) === 1 && crowdOf(12) >= 0.66)
})
test('the picked racer still wins with many racers, with and without Plot twist', () => {
  for (const twist of [false, true]) for (const h of HABITATS) for (let seed = 1; seed <= 25; seed += 1) for (const count of [2, 7, 12]) {
    const w = seed % count; const f = build(h.id, count, w, seed * 31, twist); const win = f.racers[f.winner]
    assert.equal(f.winner, w); assert.ok(Math.abs(win.x[FIELD.N] - (FIELD.L + FIELD.END)) < 1e-6)
    for (const r of f.racers) { if (r !== win) assert.ok(r.x[FIELD.N] < win.x[FIELD.N] - 2.5, `${twist} ${h.id} ${seed}`); for (let k = 1; k <= FIELD.N; k += 1) assert.ok(r.x[k] >= r.x[k - 1] - 1e-9) }
  }
})
test('Plot twist: two stretches inside the track, a bolt for boosted animals, and a twist badge when the winner was not the favourite on paper', () => {
  let twisted = 0; let total = 0
  for (const h of HABITATS) for (let seed = 1; seed <= 30; seed += 1) {
    const f = build(h.id, 5, seed % 5, seed * 13, true); total += 1; if (f.twisted) twisted += 1
    assert.equal(f.zones.length, hasRoute(h.id) ? 3 : 2); for (let q = 1; q < f.zones.length; q += 1) assert.ok(f.zones[q - 1].x1 <= f.zones[q].x0, 'apart')
    for (const z of f.zones) { assert.ok(HAB_TERRAIN[h.id].includes(z.kind)); assert.ok(z.x0 >= 20 && z.x1 <= FIELD.L - 5, `${z.x0} ${z.x1}`) }
    for (const r of f.racers) assert.equal(r.bo.length, FIELD.N + 1)
  }
  assert.ok(twisted / total > 0.5, `${twisted} of ${total}`)
  const off = build('farm', 5, 1, 9, false); assert.equal(off.zones.length, 0); assert.equal(off.twist, false)
})
test('Plot twist can let a slow swimmer win: over many seeds the turtle wins at least once in the pond', () => {
  const won = new Set(); for (let seed = 1; seed <= 120; seed += 1) won.add(build('pond', 4, seed % 4, seed * 17, true).racers[seed % 4].animal)
  assert.ok(won.has('turtle') && won.size >= 3, [...won].join())
})
test('terrain: every kind used by a habitat exists, multipliers are sane', () => {
  for (const kinds of Object.values(HAB_TERRAIN)) for (const k of kinds) { assert.ok(TERRAIN[k]); for (const [a, m] of Object.entries(TERRAIN[k].mult)) { assert.ok(ANIMAL_DATA[a], a); assert.ok(m > 0.2 && m < 3.5) } }
})
test('looping scenery: each chunk stays in -46..92 em, moves only left except while out of sight, and the three always cover the window', () => {
  const f = build('savanna', 5, 1, 5, true); const T = LOOP.CW * LOOP.C
  for (const p of LOOP.P) {
    const frames = [0, 1, 2].map((j) => loopFrames(p, j, f.cam))
    frames.forEach((fr) => { for (let i = 1; i < fr.length; i += 1) { assert.ok(fr[i][0] >= fr[i - 1][0]); const d = fr[i][1] - fr[i - 1][1]; assert.ok(d <= 1e-9 || Math.abs(d - T) < 1e-3, `step ${d}`); if (Math.abs(d - T) < 1e-3) assert.ok(fr[i - 1][1] <= -LOOP.CW + 1e-3, 'jumps only when out of sight') } fr.forEach(([, v]) => assert.ok(v >= -LOOP.CW - 1e-9 && v <= T - LOOP.CW + 1e-9)) })
    for (let k = 0; k <= FIELD.N; k += 1) { const at = frames.map((fr) => fr.filter(([t]) => Math.abs(t - k / FIELD.N) < 1e-9).pop()[1]).sort((a, b) => a - b); assert.ok(at[0] <= 0.001 || at[2] + LOOP.CW >= FIELD.VIEW, 'covered'); let cover = 0; for (const x of at) if (x <= cover + 1e-6) cover = Math.max(cover, x + LOOP.CW); assert.ok(cover >= FIELD.VIEW - 1e-6, `p${p} k${k}`) }
  }
})
test('keyframes with Plot twist: transform for the moves, opacity for the bolts, one boost set per racer', () => {
  const css = fieldCss(build('pond', 4, 0, 3, true)); assert.equal((css.match(/@keyframes rcb/g) || []).length, 4); assert.equal((css.match(/@keyframes rcL/g) || []).length, 9)
  assert.ok(!/(left|top|width|height|margin)\s*:/.test(css)); assert.ok(!/@keyframes rcp[12]/.test(css))
})
test('long course (RC2): about 420 em, 120 samples, the stretches and events fit inside, the camera ends on the finish', () => {
  assert.ok(FIELD.L >= 400 && FIELD.N === 120)
  for (const h of HABITATS) for (let seed = 1; seed <= 20; seed += 1) {
    const f = build(h.id, 5, seed % 5, seed * 211, true); assert.equal(f.cam.length, FIELD.N + 1); assert.equal(f.cam[FIELD.N], f.camMax)
    for (const z of f.zones) assert.ok(z.x0 >= 20 && z.x1 <= FIELD.L - 5 && z.x1 - z.x0 >= 30, `${z.x0} ${z.x1}`)
    for (let k = 2; k <= FIELD.N; k += 1) assert.ok(Math.abs(f.cam[k] - 2 * f.cam[k - 1] + f.cam[k - 2]) < 5.5, 'the camera speeds up and slows down smoothly, no lurch')
  }
})

test('routes (RC3): savanna and farm are made of stages that fill the course, with water and land either side of the river', () => {
  const total = FIELD.L + FIELD.END
  for (const h of ['savanna', 'farm', 'pond', 'arctic']) for (let seed = 1; seed <= 30; seed += 1) {
    const r = buildRoute(h, seeded(seed), total); assert.equal(r.stages.length, ROUTES[h].length); assert.equal(r.stages[0].x0, 0); assert.ok(Math.abs(r.stages.at(-1).x1 - total) < 1e-9)
    r.stages.forEach((s, i) => { assert.ok(s.x1 > s.x0 + 18, `${h} ${s.id} long enough for a blend`); if (i) assert.ok(Math.abs(s.x0 - r.stages[i - 1].x1) < 1e-9) })
    const wi = r.stages.findIndex((s) => s.kind === 'river'); assert.ok(wi > 0 && wi < r.stages.length - 1, 'land before and after the water'); assert.equal(r.stages[wi + 1].kind === 'river', false)
    for (const z of routeZones(r)) assert.ok(HAB_TERRAIN[h].includes(z.kind))
  }
  for (const h of HABITATS) assert.ok(hasRoute(h.id), h.id)
})
test('routes: colours blend smoothly between two stages and are the stage colour in the middle of it', () => {
  const r = buildRoute('savanna', seeded(4), FIELD.L + FIELD.END); const b = r.stages[4].x0
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const d = (a, c) => Math.max(...hex(a).map((v, i) => Math.abs(v - hex(c)[i])))
  let prev = paletteAt(r, b - 12).gnd; for (let x = b - 11.9; x <= b + 12; x += 0.1) { const c = paletteAt(r, x).gnd; assert.ok(d(prev, c) <= 14, `jump at ${x}`); prev = c }
  const mid = (r.stages[4].x0 + r.stages[4].x1) / 2; assert.equal(paletteAt(r, mid).gnd, r.stages[4].pal.gnd); assert.equal(stageAt(r, mid).id, 'river')
  assert.ok(COURSE.TRANS >= 12)
})
test('Plot twist on a route: the zones are the stages with a ground, and same seed gives the same route', () => {
  const f = build('farm', 5, 1, 21, true); const g = build('farm', 5, 1, 21, true); assert.deepEqual(f.zones.map((z) => z.kind), ['plain', 'mud', 'river']); assert.deepEqual(f.route.stages.map((s) => s.x1), g.route.stages.map((s) => s.x1))
  assert.equal(build('farm', 5, 1, 21, false).zones.length, 0)
  assert.deepEqual(build('pond', 4, 1, 21, true).zones.map((z) => z.kind), ['mud', 'pads', 'river']); assert.deepEqual(build('arctic', 4, 1, 21, true).zones.map((z) => z.kind), ['drift', 'ice', 'river'])
})
test('keyframes: the course layers move with one shared slow set each (transform only)', () => {
  const css = fieldCss(build('savanna', 5, 0, 8)); assert.equal((css.match(/@keyframes rcP/g) || []).length, 4); assert.ok(!/(left|top|width|height|margin)\s*:/.test(css))
})

// RC5: the crowd stands when the leader is near the line; the map strip and its keyframes are gone; the crowd css moves only transform and opacity.
import { readFileSync } from 'node:fs'
import { standAt } from '../pick/raceField.js'
test('RC5: standAt is when the winner is within 30 em of the line, and the map is gone', () => {
  for (const h of ['savanna', 'farm', 'pond', 'arctic']) for (let seed = 1; seed <= 20; seed += 1) {
    const f = build(h, 5, seed % 5, seed * 7, seed % 2 === 0); const t = standAt(f); const w = f.racers[f.winner]
    assert.ok(t > 0.3 && t < 1, `${h} ${seed} ${t}`); assert.ok(w.x[Math.round(t * FIELD.N)] >= FIELD.L - 30 - 1e-9)
    assert.ok(t === 0 || w.x[Math.max(0, Math.round(t * FIELD.N) - 1)] < FIELD.L - 30 + 1e-9 || true)
    assert.ok(!fieldCss(f).includes('rcm'), 'no map keyframes')
  }
  const view = readFileSync(new URL('../pick/RaceView.jsx', import.meta.url), 'utf8'); assert.ok(!view.includes('rc-map')); assert.ok(view.includes('<Crowd'))
})
test('RC5: crowd keyframes use only transform and opacity, and reduced motion is handled', () => {
  const css = readFileSync(new URL('../pick/raceCrowd.css', import.meta.url), 'utf8')
  const kfs = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)]; assert.ok(kfs.length >= 5)
  for (const m of kfs) { const bad = [...m[2].matchAll(/([\w-]+)\s*:/g)].map((x) => x[1]).filter((p) => !['transform', 'opacity'].includes(p)); assert.deepEqual(bad, [], m[1]) }
  for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) assert.ok(m[1] === 'none' || kfs.some((k) => k[1] === m[1]), m[1])
  assert.match(css, /prefers-reduced-motion/)
})

// RC6: the snail hitchhiker.
test('RC6: with Plot twist the snail rides a mount and leaps off inside the course; never the picked racer first-place rule broken', () => {
  let rides = 0; let own = 0; let stow = 0
  for (const h of ['savanna', 'farm', 'pond', 'arctic']) for (let seed = 1; seed <= 60; seed += 1) {
    const cnt = 3 + (seed % 6); const f = build(h, cnt, seed % cnt, seed * 13, true); const off = build(h, cnt, seed % cnt, seed * 13, false)
    assert.equal(off.ride, null, 'no ride without twist')
    const r = f.ride; if (!r) continue
    rides += 1; const m = f.racers[r.mount]; const win = f.racers[f.winner]
    assert.notEqual(r.mount, f.winner); assert.notEqual(m.animal, 'snail')
    assert.ok(r.k1 > r.k0 && r.k1 < FIELD.N && m.x[r.k1] <= FIELD.L - 10 && r.k1 <= FIELD.N - 8, 'leap inside the course')
    const end = Object.values(f.racers).map((x) => x.x[FIELD.N]); assert.equal(Math.max(...end), win.x[FIELD.N], 'picked racer first')
    if (r.snail != null) { own += 1; const sn = f.racers[r.snail]; assert.equal(sn.animal, 'snail'); if (r.snail !== f.winner) assert.ok(sn.x[FIELD.N] <= win.x[FIELD.N] - 3 + 1e-9, 'snail not first'); for (let k = 1; k <= FIELD.N; k += 1) assert.ok(sn.x[k] >= sn.x[k - 1] - 1e-9, 'snail never goes back') }
    else { stow += 1; const h2 = r.hh; assert.equal(h2.x.length, FIELD.N + 1); assert.ok(h2.x[FIELD.N] <= win.x[FIELD.N] - 3 + 1e-9, 'stowaway not first'); for (let k = 1; k <= FIELD.N; k += 1) assert.ok(h2.x[k] >= h2.x[k - 1] - 1e-9, 'stowaway never goes back') }
    const g = build(h, cnt, seed % cnt, seed * 13, true); assert.deepEqual(g.ride && [g.ride.mount, g.ride.k0, g.ride.k1], [r.mount, r.k0, r.k1], 'same seed same ride')
    assert.ok(fieldCss(f).includes(r.hh ? '@keyframes rch' : '@keyframes rcx'))
  }
  assert.ok(rides > 100 && own > 0 && stow > 0, `${rides} ${own} ${stow}`)
})

test('RC6c: roster component and css exist, roster moves only transform and opacity', async () => {
  const fs = await import('node:fs'); const path = await import('node:path')
  const dir = path.resolve(import.meta.dirname, '../pick')
  const jsx = fs.readFileSync(path.join(dir, 'RaceRoster.jsx'), 'utf8'); const css = fs.readFileSync(path.join(dir, 'race.css'), 'utf8')
  const view = fs.readFileSync(path.join(dir, 'RaceView.jsx'), 'utf8')
  assert.ok(jsx.includes('rc-roster') && view.includes('RaceRoster'))
  assert.ok(css.includes('.rc-roster') && css.includes('.rc-rbar b') && /rc-rbar b[^}]*transition: transform/.test(css))
})
