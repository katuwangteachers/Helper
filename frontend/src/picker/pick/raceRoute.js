// The route of a race (plan "skins", RC3): one long course made of stages, each with its own look, and soft blends between them.
// Pure: no React, no DOM. Savanna and Farm have a route (Pond and Arctic follow in RC4). A stage with a `kind` is a real ground (see TERRAIN in
// raceField.js): with Plot twist on, those stages are the stretches that boost or slow the animals, so what you see explains the result.
export const COURSE = { CW: 46, P: [0.25, 0.55, 1], SKY_P: 0.08, TRANS: 16 }
const pal = (far, mid, gnd, gnd2, edge, tuft, sky) => ({ far, mid, gnd, gnd2, edge, tuft, sky })
export const ROUTES = {
  savanna: [
    { id: 'dry', w: 70, pal: pal('#b58a5a', '#a89050', '#b99a5c', '#c3a566', '#8c7240', '#8a8a46', '#f0d7a4') },
    { id: 'plain', w: 80, kind: 'plain', pal: pal('#c0985c', '#b3a158', '#cdb26a', '#d6bf7c', '#9a8148', '#a09a4c', '#f4dfa8') },
    { id: 'grove', w: 65, pal: pal('#7f8a52', '#6f8a4a', '#a9a058', '#b2aa64', '#807638', '#6f8a3e', '#e3e0a8') },
    { id: 'shore', w: 26, pal: pal('#6f9a8a', '#6a9a7c', '#cbb682', '#d4c08e', '#9a8a5a', '#6e9a5a', '#cfe6e0') },
    { id: 'river', w: 75, kind: 'river', pal: pal('#5f8fa8', '#5a8a9a', '#4c86aa', '#5a94b6', '#3f7090', '#6e9a5a', '#bfe0ee') },
    { id: 'rocks', w: 60, kind: 'hill', pal: pal('#9a8a7a', '#8d8a6c', '#8d8a6c', '#9a977a', '#6a6850', '#8a8a56', '#e6cfa0') },
    { id: 'arena', w: 47, pal: pal('#b8845a', '#a9824f', '#c3a566', '#ccb072', '#8c7240', '#a49a4c', '#f6c98a') },
  ],
  farm: [
    { id: 'orchard', w: 70, pal: pal('#86ab7a', '#7aa06c', '#7ea25a', '#8aae64', '#5f8545', '#5d8240', '#d6e6ef') },
    { id: 'meadow', w: 80, kind: 'plain', pal: pal('#8fb67e', '#86ae70', '#8bb064', '#97bb70', '#68904a', '#5d8240', '#e6efd6') },
    { id: 'pumpkin', w: 55, pal: pal('#9aae78', '#94a468', '#9aa85a', '#a6b266', '#74823f', '#6f7f3c', '#f0e6c6') },
    { id: 'mud', w: 65, kind: 'mud', pal: pal('#8d9a6e', '#85805a', '#7a5a3c', '#8a6a48', '#5a402a', '#6f6a3c', '#e0d4bc') },
    { id: 'stream', w: 70, kind: 'river', pal: pal('#6f9aa8', '#6a98a0', '#4c86aa', '#5a94b6', '#3f7090', '#6e9a5a', '#c4e2ee') },
    { id: 'yard', w: 43, pal: pal('#a8a078', '#a09468', '#b09a62', '#bba66e', '#86703e', '#8a8a46', '#f2dcae') },
    { id: 'arena', w: 40, pal: pal('#b89868', '#a98f58', '#c3a566', '#ccb072', '#8c7240', '#a49a4c', '#f6c98a') },
  ],
}
ROUTES.pond = [
  { id: 'reeds', w: 60, pal: pal('#6f9a72', '#6a9a6c', '#8aa468', '#94ae72', '#668048', '#4f7a3c', '#d6ecee') },
  { id: 'mud', w: 60, kind: 'mud', pal: pal('#7a9a72', '#7a8a60', '#7a5c40', '#8a6c4c', '#5a4430', '#5a7a3c', '#e0e0cc') },
  { id: 'lilies', w: 80, kind: 'pads', pal: pal('#5f9a9a', '#5a9a8a', '#3f8a8c', '#4c9a9a', '#2f6a70', '#6aa84a', '#bfe8ea') },
  { id: 'dock', w: 50, pal: pal('#6f9a8a', '#7a9a8a', '#8a6a48', '#9a7a54', '#5e4630', '#6aa84a', '#d0e8e4') },
  { id: 'creek', w: 70, kind: 'river', pal: pal('#5f90a8', '#5a8aa0', '#4a82a8', '#5a92b6', '#3a6a90', '#6e9a5a', '#bfe0ee') },
  { id: 'bank', w: 55, pal: pal('#7aa070', '#78a068', '#86a85e', '#92b268', '#5f8545', '#5a7f3c', '#e6f0d8') },
  { id: 'arena', w: 48, pal: pal('#b0a070', '#a89a62', '#b8a566', '#c2b072', '#8c7a46', '#a49a4c', '#f6dc9a') },
]
ROUTES.arctic = [
  { id: 'pines', w: 65, pal: pal('#8aa0b8', '#6f8aa0', '#dfe8f0', '#e8eff6', '#b8c8d8', '#9ab0c4', '#cfdcee') },
  { id: 'drift', w: 70, kind: 'drift', pal: pal('#9ab0c8', '#8aa4bc', '#e8eff8', '#f2f6fb', '#c4d2e2', '#a8bcd0', '#d8e4f4') },
  { id: 'cave', w: 55, pal: pal('#7a90b0', '#6a84a8', '#cfdcea', '#d8e4f0', '#a4b8cc', '#9ab0c4', '#b8cce6') },
  { id: 'ice', w: 80, kind: 'ice', pal: pal('#7aa0c8', '#6a98c8', '#a8d0ec', '#bcdcf2', '#7aa8cc', '#9cc4e0', '#a8d0f0') },
  { id: 'melt', w: 50, kind: 'river', pal: pal('#6a8cae', '#5a84a8', '#3f78a0', '#4c88b0', '#2f5a80', '#8aa8c0', '#b0d0ea') },
  { id: 'tundra', w: 55, pal: pal('#9aa8b8', '#8a9aaa', '#d4dde6', '#dde6ee', '#b0bccb', '#8a9a84', '#dcdcea') },
  { id: 'arena', w: 48, pal: pal('#b0b4c8', '#a8aec4', '#dfe3ee', '#e8ecf4', '#b8c0d4', '#9aa8c0', '#f2c8c0') },
]
export const hasRoute = (h) => !!ROUTES[h]
// Stage lengths vary a little from race to race (+-12%) and always add up to `total` em. seed = what the art is drawn from.
export function buildRoute(habitat, rnd, total) {
  const list = ROUTES[habitat]; const ws = list.map((s) => s.w * (0.88 + 0.24 * rnd())); const sum = ws.reduce((a, b) => a + b, 0)
  let x = 0
  const stages = list.map((s, i) => { const x0 = x; x += (ws[i] / sum) * total; return { ...s, x0, x1: i === list.length - 1 ? total : x } })
  return { habitat, total, stages, seed: Math.floor(rnd() * 1e9) }
}
// The two-or-three stretches that really change the speed (Plot twist): the stages that have a ground kind, trimmed a little so the blend sits outside.
export const routeZones = (route) => route.stages.filter((s) => s.kind).map((s) => ({ kind: s.kind, x0: s.x0 + 4, x1: s.x1 - 4 }))
export const stageAt = (route, x) => route.stages.find((s) => x < s.x1) || route.stages[route.stages.length - 1]
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
const mix = (a, b, t) => { const A = hex(a); const B = hex(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}` }
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
// Colours at world position x (em): the stage's own, blended with its neighbour within TRANS/2 of a border.
export function paletteAt(route, x) {
  const H = COURSE.TRANS / 2; const st = route.stages
  for (let k = 1; k < st.length; k += 1) {
    const d = x - st[k].x0
    if (Math.abs(d) < H) { const t = smooth((d + H) / (2 * H)); const a = st[k - 1].pal; const b = st[k].pal; return Object.fromEntries(Object.keys(a).map((n) => [n, mix(a[n], b[n], t)])) }
  }
  return stageAt(route, x).pal
}
