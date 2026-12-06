// The unique course art (plan "skins", RC3): every chunk is drawn once, from the stage it lies in (see raceRoute.js), so nothing repeats.
// Three layers (far 25%, middle 55%, ground 100% of the camera) of 46 em chunks, each its own small layer with the same slow keyframes (rcP0..2),
// plus a sky strip (8%) whose tint and clouds change along the course, and the new finish arch. 10 units = 1 em. Colours blend between stages.
import { COURSE, paletteAt, stageAt } from './raceRoute.js'
import { FIELD } from './raceField.js'
import { Svg, U, hills } from './raceScenery.jsx'
import { seeded } from './skins.js'

const CW = COURSE.CW
const CAM_MAX = FIELD.L + FIELD.END - FIELD.LEAD
export const chunkCount = (li) => Math.ceil((FIELD.VIEW + COURSE.P[li] * CAM_MAX) / CW)

// ---- props: (x, y, r) -> svg, drawn where a stage wants them -------------------------------------------------------------------------
const sc = (r, a, b) => a + r() * (b - a)
const acacia = (c = '#6b6a38') => (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.8, 1.3)})`}><path d="M-3 0 L-1 -34 L-9 -52 M-1 -34 L8 -50" stroke="#5b432b" strokeWidth="4" fill="none" /><ellipse cy="-54" rx="34" ry="9" fill={c} /></g>)
const bigAcacia = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1.6, 2.2)})`}><ellipse cy="2" rx="30" ry="4" fill="#000" opacity="0.14" /><path d="M-3 0 L-1 -34 L-12 -54 M-1 -34 L12 -52" stroke="#5b432b" strokeWidth="5" fill="none" /><ellipse cy="-58" rx="40" ry="11" fill="#5f6a34" /><ellipse cy="-62" rx="26" ry="7" fill="#74803f" /></g>)
const baobab = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1, 1.4)})`}><path d="M-12 0 C-9 -30 -14 -50 -8 -66 L8 -66 C14 -50 9 -30 12 0Z" fill="#6a4f36" /><g fill="#5f6a34"><circle cx="-12" cy="-72" r="12" /><circle cy="-80" r="14" /><circle cx="13" cy="-72" r="12" /></g></g>)
const mound = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.5)})`}><path d="M-16 0 C-14 -22 -6 -34 -2 -40 C2 -34 12 -20 16 0Z" fill="#a0724a" /><path d="M-8 -10 H6 M-10 -20 H8" stroke="#7a5236" strokeWidth="2" /></g>)
const roundTree = (c, fruit) => (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.3)})`}><rect x="-3" y="-24" width="6" height="24" fill="#6a4a30" /><circle cy="-38" r="19" fill={c} /><circle cx="-9" cy="-34" r="11" fill={c} />{fruit && [[-8, -42], [6, -34], [-2, -50], [10, -46]].map(([a, b], i) => <circle key={i} cx={a} cy={b} r="3" fill={fruit} />)}</g>)
const reeds = (x, y, r) => (<g transform={`translate(${x} ${y})`}>{[-8, -2, 5, 11].map((d, i) => (<g key={i}><path d={`M${d} 0 L${d + sc(r, -3, 3)} ${-sc(r, 36, 62)}`} stroke="#4a7a4a" strokeWidth="3" fill="none" /><rect x={d - 2.6} y={-sc(r, 48, 66)} width="5.2" height="15" rx="2.6" fill="#6a4a2c" /></g>))}</g>)
const flamingo = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.2)})`}><path d="M0 0 V-26 M6 0 V-26" stroke="#e58aa0" strokeWidth="2" /><ellipse cx="3" cy="-34" rx="11" ry="8" fill="#f0a0b4" /><path d="M10 -36 q8 -12 2 -22" stroke="#f0a0b4" strokeWidth="3" fill="none" /><circle cx="12" cy="-58" r="3" fill="#f0a0b4" /></g>)
const rockPoly = (c) => (x, y, r) => { const w = sc(r, 12, 30); const h = sc(r, 10, 26); return <path d={`M${x - w} ${y} L${x - w * 0.7} ${y - h} L${x - 4} ${y - h * 1.2} L${x + w * 0.6} ${y - h * 0.8} L${x + w} ${y}Z`} fill={c} /> }
const kopje = (x, y, r) => { const h = sc(r, 50, 100); const w = h * 0.9; return (<g transform={`translate(${x} ${y})`}><path d={`M${-w} 0 L${-w * 0.6} ${-h * 0.7} L${-w * 0.2} ${-h} L${w * 0.3} ${-h * 0.85} L${w * 0.7} ${-h * 0.4} L${w} 0Z`} fill="#8a7e70" /><path d={`M${-w * 0.2} ${-h} L${w * 0.3} ${-h * 0.85} L${w * 0.1} ${-h * 0.3} L${-w * 0.3} ${-h * 0.5}Z`} fill="#a09484" opacity="0.7" /></g>) }
const pennants = (x, y, r) => (<g transform={`translate(${x} ${y})`}><rect x="-1.5" y="-64" width="3" height="64" fill="#e8e0d0" />{[0, 1, 2].map((i) => <path key={i} d={`M1.5 ${-62 + i * 11} l22 5 l-22 6Z`} fill={['#e04a4a', '#f3dfb5', '#4682dc'][(i + Math.floor(r() * 3)) % 3]} />)}</g>)
const willow = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.3)})`}><rect x="-3" y="-34" width="6" height="34" fill="#5a4a32" /><ellipse cy="-46" rx="26" ry="14" fill="#6f9a6a" />{[-18, -9, 0, 9, 18].map((d, i) => <path key={i} d={`M${d} -44 q${d / 4} 22 ${d / 8} 40`} stroke="#6f9a6a" strokeWidth="3" fill="none" />)}</g>)
const barn = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1, 1.4)})`}><rect x="-26" y="-34" width="52" height="34" fill="#a8554a" /><path d="M-30 -34 L0 -56 L30 -34Z" fill="#6e3a34" /><rect x="-8" y="-20" width="16" height="20" fill="#4a2a24" /><rect x="30" y="-48" width="12" height="48" fill="#cfc6b4" /><path d="M29 -48 q7 -10 14 0Z" fill="#8a8272" /></g>)
const windmill = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1, 1.3)})`}><path d="M-8 0 L-5 -50 L5 -50 L8 0Z" fill="#d8d0c0" /><path d="M0 -50 L-30 -62 M0 -50 L30 -38 M0 -50 L-12 -80 M0 -50 L12 -22" stroke="#e8e0d0" strokeWidth="3" /></g>)
const hay = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.3)})`}><path d="M-18 0 C-16 -22 16 -22 18 0Z" fill="#d4b862" /><path d="M-10 -8 H10" stroke="#a08a3c" strokeWidth="2" fill="none" /></g>)
const fence = (x, y) => (<g transform={`translate(${x} ${y})`} fill="#e3d6b8" stroke="#e3d6b8"><path d="M-30 -22 H30 M-30 -10 H30" strokeWidth="3" /><rect x="-30" y="-30" width="6" height="30" /><rect x="-3" y="-30" width="6" height="30" /><rect x="24" y="-30" width="6" height="30" /></g>)
const pumpkinProp = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.8, 1.4)})`}><ellipse cy="-6" rx="10" ry="8" fill="#e08a2c" /><path d="M-4 -6 q4 -8 0 -14 M4 -6 q-4 -8 0 -14" stroke="#c4701c" strokeWidth="1.5" fill="none" /><rect x="-1.5" y="-18" width="3" height="5" fill="#5e7a2c" /></g>)
const scarecrow = (x, y) => (<g transform={`translate(${x} ${y})`}><path d="M0 0 V-40 M-18 -30 H18" stroke="#6a4a30" strokeWidth="3" /><circle cy="-46" r="7" fill="#e8c98a" /><path d="M-9 -52 H9 L0 -62Z" fill="#6a4a30" /><path d="M-8 -34 L8 -34 L6 -16 L-6 -16Z" fill="#4682dc" /></g>)
const bridgePost = (x, y) => (<g transform={`translate(${x} ${y})`}><rect x="-3" y="-26" width="6" height="26" fill="#6e5036" /></g>)
// ground decor: scattered on the ground band, (x, y, r)
const tuftG = (c) => (x, y, r) => { const s = sc(r, 1, 1.9); return <path d={`M${x} ${y} q${-2 * s} ${-9 * s} ${-5 * s} ${-12 * s} M${x} ${y} q0 ${-10 * s} ${s} ${-15 * s} M${x} ${y} q${2 * s} ${-9 * s} ${6 * s} ${-11 * s}`} stroke={c} strokeWidth="2.4" fill="none" strokeLinecap="round" /> }
const stone = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 3, 7)} ry={sc(r, 1.6, 3.2)} fill="#000" opacity="0.16" />
const ripple = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 9, 24)} ry="2.2" fill="#fff" opacity="0.3" />
const flow = (x, y, r) => <path d={`M${x} ${y} h${sc(r, 24, 46)}`} stroke="#fff" strokeWidth="2" opacity="0.28" strokeLinecap="round" />
const mudBlob = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 8, 20)} ry={sc(r, 2.4, 4.4)} fill="#5a402a" opacity="0.55" />
const flower = (x, y, r) => <circle cx={x} cy={y} r="2.6" fill={['#fff', '#f4d36a', '#e79bb0'][Math.floor(r() * 3)]} />
const pebble = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 2, 4)} ry={sc(r, 1.4, 2.4)} fill="#e8dcc0" opacity="0.85" />
const puddleG = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 12, 26)} ry={sc(r, 3, 5)} fill="#7fb4cf" opacity="0.7" />
const shade = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 16, 34)} ry={sc(r, 3, 6)} fill="#2a3a16" opacity="0.18" />
const straw = (x, y, r) => <path d={`M${x} ${y} l${sc(r, 8, 16)} ${sc(r, -2, 2)}`} stroke="#d8bc62" strokeWidth="2.4" strokeLinecap="round" />
const confetti = (x, y, r) => <rect x={x} y={y} width="3.4" height="2.2" fill={['#e04a4a', '#f3dfb5', '#4682dc', '#2ea05a'][Math.floor(r() * 4)]} opacity="0.85" />
const rubble = (x, y, r) => <path d={`M${x} ${y} l7 -9 l10 2 l5 8 l-6 5 l-14 0z`} fill="#5f6258" opacity="0.8" />
const speed = (x, y, r) => <path d={`M${x} ${y} h${sc(r, 14, 38)}`} stroke="#fff" strokeWidth="3" opacity="0.4" strokeLinecap="round" />
const fruit = (x, y) => <circle cx={x} cy={y} r="3" fill="#d94a3a" opacity="0.9" />


// pond and arctic props
const heron = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.2)})`}><path d="M0 0 V-30 M6 0 V-30" stroke="#8a9aa8" strokeWidth="2" /><ellipse cx="3" cy="-38" rx="12" ry="8" fill="#9fb0c0" /><path d="M11 -40 q9 -12 3 -24" stroke="#9fb0c0" strokeWidth="3" fill="none" /><circle cx="14" cy="-64" r="3" fill="#9fb0c0" /><path d="M16 -64 l9 2" stroke="#e0a030" strokeWidth="2" /></g>)
const logProp = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.5)})`}><rect x="-26" y="-12" width="52" height="12" rx="6" fill="#6a4a30" /><ellipse cx="26" cy="-6" rx="4" ry="6" fill="#a47a52" /><path d="M-18 -6 h28" stroke="#4a3220" strokeWidth="1.5" /></g>)
const pier = (x, y) => (<g transform={`translate(${x} ${y})`}>{[-20, 0, 20].map((d) => <rect key={d} x={d - 3} y="-30" width="6" height="30" fill="#6e5036" />)}<rect x="-26" y="-34" width="52" height="5" fill="#8a6a48" /></g>)
const pine = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.5)})`}><rect x="-2.5" y="-10" width="5" height="10" fill="#5a4030" /><path d="M0 -62 L-18 -28 H18Z" fill="#3f6a58" /><path d="M0 -44 L-24 -8 H24Z" fill="#35604e" /><path d="M0 -62 L-8 -48 H8Z" fill="#fff" opacity="0.85" /><path d="M0 -44 L-11 -30 H11Z" fill="#fff" opacity="0.7" /></g>)
const snowMound = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1, 2)})`}><path d="M-30 0 C-24 -18 -8 -22 0 -22 C12 -22 26 -14 32 0Z" fill="#f2f6fb" /><path d="M-6 -4 C0 -12 14 -12 22 -4Z" fill="#dce6f2" opacity="0.8" /></g>)
const iceBlock = (x, y, r) => { const w = sc(r, 14, 30); const h = sc(r, 18, 40); return <path d={`M${x - w} ${y} L${x - w * 0.8} ${y - h * 0.6} L${x - w * 0.2} ${y - h} L${x + w * 0.5} ${y - h * 0.7} L${x + w} ${y}Z`} fill="#bfe0f4" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.5" /> }
const iceBig = (x, y, r) => { const h = sc(r, 50, 96); const w = h * 0.7; return (<g transform={`translate(${x} ${y})`}><path d={`M${-w} 0 L${-w * 0.55} ${-h * 0.6} L${-w * 0.1} ${-h} L${w * 0.4} ${-h * 0.8} L${w * 0.8} ${-h * 0.35} L${w} 0Z`} fill="#a8c8e4" /><path d={`M${-w * 0.1} ${-h} L${w * 0.4} ${-h * 0.8} L${w * 0.15} ${-h * 0.25} L${-w * 0.35} ${-h * 0.5}Z`} fill="#e0f0fa" opacity="0.8" /></g>) }
const iceArch = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 1, 1.5)})`}><path d="M-44 0 C-44 -60 -22 -76 0 -76 C22 -76 44 -60 44 0 H26 C26 -40 14 -52 0 -52 C-14 -52 -26 -40 -26 0Z" fill="#a8d0ec" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" /><path d="M-30 -50 C-20 -66 20 -66 30 -50" stroke="#fff" strokeWidth="3" fill="none" opacity="0.6" /></g>)
const igloo = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.9, 1.3)})`}><path d="M-30 0 C-30 -42 30 -42 30 0Z" fill="#eef4fa" /><path d="M-24 -14 H24 M-18 -26 H18 M0 -38 V-26 M-12 -26 V-14 M12 -26 V-14" stroke="#c2d2e2" strokeWidth="1.6" fill="none" /><path d="M-10 0 C-10 -16 10 -16 10 0Z" fill="#4a5c78" /></g>)
const lilyPad = (x, y, r) => (<g transform={`translate(${x} ${y}) scale(${sc(r, 0.8, 1.6)})`}><ellipse rx="13" ry="4.2" fill="#5fae4c" /><path d="M0 0 L12 -2" stroke="#3f8a36" strokeWidth="1.2" />{r() < 0.3 && <circle cx="-2" cy="-3" r="3" fill="#f4a8c0" />}</g>)
const bubble = (x, y, r) => <circle cx={x} cy={y} r={sc(r, 1.6, 3.4)} fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.5" />
const knot = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 2, 4)} ry="1.6" fill="#5e4630" opacity="0.55" />
const snowBump = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 10, 28)} ry={sc(r, 2.4, 5)} fill="#fff" opacity="0.6" />
const sparkle = (x, y) => <path d={`M${x - 3} ${y} h6 M${x} ${y - 3} v6`} stroke="#fff" strokeWidth="1.6" opacity="0.8" />
const paw = (x, y) => (<g fill="#9ab0c4" opacity="0.7"><circle cx={x} cy={y} r="2" /><circle cx={x + 5} cy={y - 1} r="1.4" /><circle cx={x - 1} cy={y - 5} r="1.4" /><circle cx={x + 4} cy={y - 6} r="1.4" /></g>)
const crack = (x, y, r) => <path d={`M${x} ${y} l${sc(r, 6, 14)} ${sc(r, -3, 3)} l${sc(r, 6, 12)} ${sc(r, -4, 4)} l${sc(r, 6, 12)} ${sc(r, -4, 4)}`} stroke="#fff" strokeWidth="1.6" fill="none" opacity="0.7" />
const sheen = (x, y, r) => <ellipse cx={x} cy={y} rx={sc(r, 14, 34)} ry="2.4" fill="#fff" opacity="0.4" />
const floe = (x, y, r) => <path d={`M${x} ${y} l${sc(r, 8, 14)} -3 l${sc(r, 10, 18)} 1 l${sc(r, 6, 12)} 5 l-${sc(r, 10, 18)} 3z`} fill="#eef6fb" opacity="0.9" />

const FAR = {
  savanna: { dry: [acacia(), acacia('#7a7238')], plain: [acacia('#8a7a3a'), kopje], grove: [acacia('#5f6a34'), acacia('#4f6a42')], shore: [acacia('#5f7a52'), reeds], river: [willow, acacia('#5f7a52')], rocks: [kopje, kopje, acacia('#7a7a52')], arena: [pennants, acacia('#8a7a3a')] },
  pond: { reeds: [willow, reeds], mud: [willow, roundTree('#6a8a48')], lilies: [reeds, willow], dock: [willow, roundTree('#6f9f55')], creek: [willow, willow], bank: [roundTree('#5f8f4a'), willow], arena: [pennants, willow] },
  arctic: { pines: [pine, pine], drift: [pine, snowMound], cave: [iceBig, iceBig], ice: [iceBig, snowMound], melt: [iceBig, pine], tundra: [pine, snowMound], arena: [pennants, pine] },
  farm: { orchard: [roundTree('#5f8f4a', '#d94a3a'), roundTree('#6f9f55')], meadow: [windmill, roundTree('#6f9f55')], pumpkin: [windmill, roundTree('#7a9a50')], mud: [barn, roundTree('#6a8a48')], stream: [willow, willow], yard: [barn, roundTree('#7a9a50')], arena: [pennants, roundTree('#7a9a50')] },
}
const MID = {
  savanna: { dry: [mound, baobab], plain: [mound, hay], grove: [bigAcacia, bigAcacia, baobab], shore: [reeds, flamingo], river: [reeds, reeds, flamingo], rocks: [rockPoly('#8a7e70'), rockPoly('#7a7060')], arena: [pennants, pennants] },
  pond: { reeds: [reeds, reeds, heron], mud: [logProp, reeds], lilies: [reeds, heron, reeds], dock: [pier, reeds], creek: [reeds, heron], bank: [logProp, reeds], arena: [pennants, pennants] },
  arctic: { pines: [pine, pine, snowMound], drift: [snowMound, snowMound, pine], cave: [iceArch, iceBlock], ice: [iceBlock, igloo], melt: [iceBlock, snowMound], tundra: [igloo, pine, snowMound], arena: [pennants, pennants] },
  farm: { orchard: [roundTree('#5f8f4a', '#d94a3a'), fence], meadow: [hay, fence], pumpkin: [pumpkinProp, scarecrow, fence], mud: [fence, reeds], stream: [reeds, willow], yard: [hay, hay, fence], arena: [pennants, pennants] },
}
const GND = {
  savanna: { dry: [tuftG('#8a8a46'), stone, tuftG('#8a8a46')], plain: [speed, tuftG('#a09a4c'), flower], grove: [tuftG('#6f8a3e'), shade, shade, flower], shore: [pebble, pebble, puddleG, tuftG('#6e9a5a')], river: [ripple, ripple, flow, pebble], rocks: [rubble, stone, tuftG('#8a8a56')], arena: [confetti, confetti, speed, tuftG('#a49a4c')] },
  pond: { reeds: [tuftG('#4f7a3c'), flower, pebble], mud: [mudBlob, mudBlob, puddleG, stone], lilies: [lilyPad, lilyPad, lilyPad, ripple, bubble], dock: [knot, knot, pebble], creek: [ripple, ripple, flow, pebble], bank: [tuftG('#5a7f3c'), flower, flower, pebble], arena: [confetti, confetti, speed, tuftG('#a49a4c')] },
  arctic: { pines: [snowBump, paw, sparkle, tuftG('#9ab0c4')], drift: [snowBump, snowBump, sparkle, paw], cave: [crack, sparkle, stone], ice: [crack, crack, sheen, sparkle], melt: [ripple, flow, floe, floe], tundra: [tuftG('#8a9a84'), snowBump, paw], arena: [confetti, confetti, speed, sparkle] },
  farm: { orchard: [tuftG('#5d8240'), fruit, flower], meadow: [flower, flower, tuftG('#5d8240'), speed], pumpkin: [pumpkinProp, tuftG('#6f7f3c'), straw], mud: [mudBlob, mudBlob, stone, puddleG], stream: [ripple, ripple, flow, pebble], yard: [straw, straw, tuftG('#8a8a46'), stone], arena: [confetti, confetti, speed, tuftG('#a49a4c')] },
}

const BRIDGE = { farm: { id: 'stream', a: 0.33, b: 0.67 }, pond: { id: 'dock', a: 0.04, b: 0.96 } }
const pick = (list, r) => list[Math.floor(r() * list.length)]
// One chunk of a layer: li 0 far, 1 middle, 2 ground; j its place along the layer. Own seed, so no two chunks match.
export function CourseChunk({ route, h, li, j }) {
  const p = COURSE.P[li]; const r = seeded(route.seed + li * 977 + j * 131); const w = CW * U
  const wx = (lx) => (j * CW + lx / U - (1 - p) * FIELD.LEAD) / p   // world position (em along the track) of a point: far and ground agree where the leader runs
  const gid = `rg${li}${j}`
  const GW = w + 12                                         // the drawn width (chunk plus overlap): colours are sampled on exactly that span, every ~4 em, so two chunks agree where they meet (no seam)
  const GS = Array.from({ length: 13 }, (_, k) => k / 12)
  const stops = GS.map((t) => <stop key={t} offset={t} stopColor={paletteAt(route, wx(t * GW))[li === 0 ? 'far' : li === 1 ? 'mid' : 'gnd']} />)
  const style = { left: `${j * CW}em` }
  const cls = `rc-layer rc-chunk rc-anim fx rc-p${li}`
  if (li === 0) {
    const slots = Array.from({ length: 5 }, (_, s) => { const x = ((s + 0.15 + 0.7 * r()) / 5) * w; const st = stageAt(route, wx(x)); return pick(FAR[h][st.id], r)(x, 150, r) })
    return (<div className={cls} style={style}><Svg w={CW + 1.2} className="rc-svg"><defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2={GW} y1="0" y2="0">{stops}</linearGradient></defs><path d={hills(w + 12, r, 150, 26, 44)} fill={`url(#${gid})`} />{slots.map((n, k) => <g key={k}>{n}</g>)}</Svg></div>)
  }
  if (li === 1) {
    const slots = Array.from({ length: 4 }, (_, s) => { const x = ((s + 0.15 + 0.7 * r()) / 4) * w; const st = stageAt(route, wx(x)); return pick(MID[h][st.id], r)(x, 150 + r() * 8, r) })
    return (<div className={cls} style={style}><Svg w={CW + 1.2} className="rc-svg"><defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2={GW} y1="0" y2="0">{stops}</linearGradient></defs><rect x="0" y="136" width={w + 4} height="20" fill={`url(#${gid})`} opacity="0.55" />{slots.map((n, k) => <g key={k}>{n}</g>)}</Svg></div>)
  }
  const deco = Array.from({ length: 18 }, (_, s) => { const x = ((s + 0.1 + 0.8 * r()) / 18) * w; const y = 172 + r() * 150; const st = stageAt(route, wx(x)); return pick(GND[h][st.id], r)(x, y, r) })
  const edge = GS.map((t) => <stop key={t} offset={t} stopColor={paletteAt(route, wx(t * GW)).edge} />)
  const planks = []                                           // a wooden deck over the water: the farm's log bridge (middle of the stream) and the pond's dock (all of it)
  const cfg = BRIDGE[h]; const sg = cfg && route.stages.find((s) => s.id === cfg.id)
  if (sg) { const b0 = sg.x0 + (sg.x1 - sg.x0) * cfg.a; const b1 = sg.x0 + (sg.x1 - sg.x0) * cfg.b; const a = Math.max(b0, j * CW) - j * CW; const b = Math.min(b1, (j + 1) * CW) - j * CW; if (b > a) planks.push(<g key="br"><rect x={a * U} y="150" width={(b - a) * U} height="190" fill="#8a6a48" />{Array.from({ length: Math.floor((b - a) / 2.2) }, (_, k) => <rect key={k} x={a * U + k * 22} y="150" width="2" height="190" fill="#5e4630" opacity="0.55" />)}<rect x={a * U} y="150" width={(b - a) * U} height="5" fill="#6e5036" /><rect x={a * U} y="334" width={(b - a) * U} height="6" fill="#6e5036" />{Array.from({ length: Math.floor((b - a) / 7) }, (_, k) => <g key={`p${k}`}>{bridgePost(a * U + 12 + k * 70, 156)}</g>)}</g>) }
  return (<div className={cls} style={style}><Svg w={CW + 1.2} className="rc-svg rc-ground"><defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" x2={GW} y1="0" y2="0">{stops}</linearGradient><linearGradient id={`${gid}e`} gradientUnits="userSpaceOnUse" x1="0" x2={GW} y1="0" y2="0">{edge}</linearGradient></defs><rect x="0" y="150" width={w + 12} height="190" fill={`url(#${gid})`} /><rect x="0" y="150" width={w + 12} height="6" fill={`url(#${gid}e)`} />{deco.map((n, k) => <g key={k}>{n}</g>)}{planks}</Svg></div>)
}

// The sky strip: the tint of each stage (low alpha over the habitat sky), and clouds that drift with it.
export function Sky({ route }) {
  const w = FIELD.VIEW + COURSE.SKY_P * CAM_MAX; const r = seeded(route.seed + 5)
  const stops = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => <stop key={t} offset={t} stopColor={paletteAt(route, t * route.total).sky} stopOpacity="0.5" />)
  return (<div className="rc-layer rc-chunk rc-anim fx rc-p3" style={{ width: `${w}em` }}><Svg w={w} className="rc-svg"><defs><linearGradient id="rgsky" x1="0" x2="1" y1="0" y2="0">{stops}</linearGradient></defs><rect width={w * U} height="160" fill="url(#rgsky)" />{route.habitat === 'arctic' && [['#6fe0a8', 40], ['#b48cf0', 70]].map(([col, y], i) => <path key={i} d={`M0 ${y} C${w * 2.5 * 10} ${y - 40} ${w * 5 * 10} ${y + 40} ${w * 7.5 * 10} ${y - 20} S${w * 9 * 10} ${y + 10} ${w * U} ${y}`} stroke={col} strokeWidth="14" fill="none" opacity="0.22" strokeLinecap="round" />)}{Array.from({ length: 7 }, (_, i) => { const x = ((i + 0.2 + 0.6 * r()) / 7) * w * U; const y = 16 + r() * 70; const s = sc(r, 0.8, 1.6); return <g key={i} transform={`translate(${x} ${y}) scale(${s})`} fill="#fff" opacity="0.55"><ellipse rx="30" ry="8" /><ellipse cx="-12" cy="-6" rx="16" ry="9" /><ellipse cx="10" cy="-8" rx="18" ry="10" /></g> })}</Svg></div>)
}

// The finish: a banner arch on the far side of the track, checkered strip on the ground, and a tape across the track (two halves that fly apart at the reveal).
export function Finish() {
  return (
    <svg className="rc-gantry" style={{ left: 'calc(var(--L, 420em) - 15em)' }} width="30em" height="34em" viewBox="0 0 300 340" aria-hidden="true" focusable="false" overflow="visible">
      <defs>
        <pattern id="rgck" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#fff" /><rect width="11" height="11" fill="#1d2430" /><rect x="11" y="11" width="11" height="11" fill="#1d2430" /></pattern>
        <pattern id="rgck2" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#fff" /><rect width="6" height="6" fill="#1d2430" /><rect x="6" y="6" width="6" height="6" fill="#1d2430" /></pattern>
        <linearGradient id="rgpole" x1="0" x2="1"><stop offset="0" stopColor="#f3dfb5" /><stop offset="1" stopColor="#b08d57" /></linearGradient>
      </defs>
      <rect x="128" y="150" width="44" height="190" fill="url(#rgck)" /><rect x="128" y="150" width="44" height="190" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" />
      <rect x="120" y="150" width="8" height="190" fill="#000" opacity="0.12" /><rect x="172" y="150" width="8" height="190" fill="#000" opacity="0.12" />
      <rect x="50" y="40" width="16" height="116" fill="url(#rgpole)" /><rect x="234" y="40" width="16" height="116" fill="url(#rgpole)" />
      <ellipse cx="58" cy="157" rx="14" ry="3" fill="#000" opacity="0.2" /><ellipse cx="242" cy="157" rx="14" ry="3" fill="#000" opacity="0.2" />
      <rect x="40" y="10" width="220" height="56" rx="6" fill="#16294a" stroke="#f3dfb5" strokeWidth="3" />
      <rect x="46" y="14" width="208" height="8" fill="url(#rgck2)" /><rect x="46" y="54" width="208" height="8" fill="url(#rgck2)" />
      <text x="150" y="49" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="800" fontSize="30" letterSpacing="4" fill="#fff">FINISH</text>
      <path d="M58 40 V8 L84 16 L58 24Z" fill="#e04a4a" /><path d="M242 40 V8 L216 16 L242 24Z" fill="#e04a4a" />
      <rect x="146" y="92" width="8" height="64" fill="url(#rgpole)" /><rect x="132" y="262" width="10" height="76" rx="2" fill="url(#rgpole)" />
      <g className="rc-tpa"><line x1="150" y1="96" x2="137" y2="180" stroke="#e04a4a" strokeWidth="7" /><line x1="150" y1="96" x2="137" y2="180" stroke="#fff" strokeWidth="7" strokeDasharray="8 8" /></g>
      <g className="rc-tpb"><line x1="137" y1="180" x2="137" y2="266" stroke="#e04a4a" strokeWidth="7" /><line x1="137" y1="180" x2="137" y2="266" stroke="#fff" strokeWidth="7" strokeDasharray="8 8" /></g>
    </svg>
  )
}
