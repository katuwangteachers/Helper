// The place each race runs in, one per habitat (plan "skins", S3b). Three layers the camera moves at different speeds (far 25%, middle 55%,
// ground 100% inside the world), all inline SVG, 10 units = 1em, 34em tall. Colours are variables set per habitat in race.css.
import { LOOP, TERRAIN } from './raceField.js'
import { seeded } from './skins.js'

export const U = 10
const PAD = 4 * U
// One chunk of a layer is CW em wide. The counts below were written for the whole old layer; r.k is the share of it that one chunk holds
// (a count of 9 becomes 1 or 2), rounded by chance so the average stays right. Things are kept 4 em from the chunk's edges.
const scatter = (count, w, r, fn) => { const c = Math.floor(count * (r.k || 1) + r()); return Array.from({ length: c }, (_, i) => fn(PAD + ((i + 0.2 + r() * 0.6) / c) * (w - 2 * PAD), i, r)) }
export const hills = (w, r, base, lo, hi) => { let d = `M0 ${base}`; let x = 0; while (x < w) { const run = 60 + r() * 50; d += ` Q${x + run / 2} ${base - lo - r() * (hi - lo)} ${Math.min(w, x + run)} ${base}`; x += run } return `${d} L${w} ${base}Z` }
export const Svg = ({ w, className, children }) => (<svg className={className} width={`${w}em`} height="34em" viewBox={`0 0 ${w * U} 340`} aria-hidden="true" focusable="false" overflow="visible">{children}</svg>)
export const CW = LOOP.CW

export const tuft = (x, y, s, k) => <path key={k} className="g-tuft" d={`M${x} ${y} q${-2 * s} ${-9 * s} ${-5 * s} ${-12 * s} M${x} ${y} q${0} ${-10 * s} ${1 * s} ${-15 * s} M${x} ${y} q${2 * s} ${-9 * s} ${6 * s} ${-11 * s}`} />
const pine = (x, y, s, k) => (<g key={k} transform={`translate(${x} ${y}) scale(${s})`}><rect x="-3" y="-8" width="6" height="10" className="s-trunk" /><path className="s-pine" d="M0 -62 L16 -30 L8 -30 L20 -8 L-20 -8 L-8 -30 L-16 -30Z" /><path className="s-snow" d="M0 -62 L7 -48 L-7 -48Z" /></g>)

const SCENES = {
  savanna: {
    far: (w, r) => (<>
      <path className="s-far" d={hills(w * U, r, 150, 26, 40)} />
      {scatter(9, w * U, r, (x, i) => (<g key={i} transform={`translate(${x} ${150}) scale(${0.8 + r() * 0.5})`}><path className="s-trunk" d="M-3 0 L-1 -34 L-9 -52 M-1 -34 L8 -50 L-1 -34 Z" strokeWidth="4" /><ellipse className="s-acacia" cx="0" cy="-54" rx="34" ry="9" /></g>))}
    </>),
    mid: (w, r) => (<>
      {scatter(3, w * U, r, (x, i) => (<g key={i} transform={`translate(${x} 152) scale(${1 + r() * 0.4})`}><path className="s-baobab" d="M-12 0 C-9 -30 -14 -50 -8 -66 L8 -66 C14 -50 9 -30 12 0Z" /><g className="s-leaf"><circle cx="-12" cy="-72" r="12" /><circle cx="0" cy="-80" r="14" /><circle cx="13" cy="-72" r="12" /></g></g>))}
      {scatter(46, w * U, r, (x, i) => tuft(x, 150 + r() * 6, 1.5 + r() * 1.2, i))}
    </>),
    ground: (w, r) => (<>
      {scatter(90, w * U, r, (x, i) => tuft(x, 165 + r() * 165, 1 + r() * 0.9, i))}
      {scatter(40, w * U, r, (x, i) => <ellipse key={`p${i}`} className="g-stone" cx={x} cy={170 + r() * 160} rx={3 + r() * 4} ry={1.6 + r() * 1.6} />)}
    </>),
  },
  farm: {
    far: (w, r) => (<>
      <path className="s-far" d={hills(w * U, r, 150, 30, 50)} />
      {scatter(3, w * U, r, (x, i) => (<g key={i} transform={`translate(${x} 150)`}>{i % 2 ? (<><rect className="s-barn" x="-26" y="-34" width="52" height="34" /><path className="s-roof" d="M-30 -34 L0 -56 L30 -34Z" /><rect className="s-door" x="-8" y="-20" width="16" height="20" /></>) : (<><path className="s-barn" d="M-8 0 L-5 -50 L5 -50 L8 0Z" /><g className="s-blades"><path d="M0 -50 L-30 -62 M0 -50 L30 -38 M0 -50 L-12 -80 M0 -50 L12 -22" /></g></>)}</g>))}
      {scatter(8, w * U, r, (x, i) => <g key={`t${i}`} transform={`translate(${x} 152)`}><rect className="s-trunk" x="-3" y="-22" width="6" height="22" /><circle className="s-acacia" cy="-34" r="16" /></g>)}
    </>),
    mid: (w, r) => (<>
      <g className="s-fence"><path d={`M0 128 H${w * U}M0 142 H${w * U}`} strokeWidth="4" />{Array.from({ length: Math.floor(w * U / 46) }, (_, i) => <rect key={i} x={i * 46} y="118" width="7" height="34" />)}</g>
      {scatter(5, w * U, r, (x, i) => <g key={`h${i}`} transform={`translate(${x} 156)`}><path className="s-hay" d="M-18 0 C-16 -22 16 -22 18 0Z" /><path d="M-10 -8 H10" className="s-haystroke" /></g>)}
    </>),
    ground: (w, r) => (<>
      {Array.from({ length: 8 }, (_, i) => (i % 2 ? <rect key={i} className="g-stripe" x={i * 5.75 * U} y="150" width={5.75 * U} height="190" /> : null))}
      {scatter(60, w * U, r, (x, i) => <circle key={i} className={`g-flower f${i % 3}`} cx={x} cy={170 + r() * 160} r="2.4" />)}
      {scatter(40, w * U, r, (x, i) => tuft(x, 170 + r() * 160, 1 + r() * 0.6, `t${i}`))}
    </>),
  },
  pond: {
    far: (w, r) => (<>
      {scatter(14, w * U, r, (x, i) => (<g key={i} transform={`translate(${x} 150) scale(${0.8 + r() * 0.7})`}><rect className="s-trunk" x="-3" y="-30" width="6" height="30" /><circle className="s-acacia" cx="-10" cy="-40" r="16" /><circle className="s-acacia" cx="9" cy="-44" r="18" /></g>))}
      <rect className="s-water" x="0" y="146" width={w * U} height="14" />
    </>),
    mid: (w, r) => (<>
      <rect className="s-water2" x="0" y="112" width={w * U} height="44" />
      {scatter(40, w * U, r, (x, i) => <ellipse key={i} className="s-ripple" cx={x} cy={120 + r() * 30} rx={10 + r() * 14} ry="2" />)}
      {scatter(14, w * U, r, (x, i) => <ellipse key={`l${i}`} className="s-pad" cx={x} cy={126 + r() * 24} rx="11" ry="3.6" />)}
      {scatter(20, w * U, r, (x, i) => (<g key={`c${i}`} transform={`translate(${x} 156)`}><path className="s-reed" d={`M0 0 L${r() * 6 - 3} -${40 + r() * 24}`} strokeWidth="3" /><rect className="s-cat" x="-2.6" y={-52 - r() * 10} width="5.2" height="16" rx="2.6" /></g>))}
    </>),
    ground: (w, r) => (<>
      {scatter(14, w * U, r, (x, i) => <ellipse key={i} className="g-puddle" cx={x} cy={180 + r() * 140} rx={14 + r() * 18} ry={3 + r() * 3} />)}
      {scatter(50, w * U, r, (x, i) => tuft(x, 170 + r() * 160, 1 + r() * 0.7, `t${i}`))}
      {scatter(30, w * U, r, (x, i) => <ellipse key={`s${i}`} className="g-stone" cx={x} cy={170 + r() * 160} rx={3 + r() * 4} ry={1.6 + r() * 1.6} />)}
    </>),
  },
  arctic: {
    far: (w, r) => (<>
      {scatter(9, w * U, r, (x, i) => { const h = 70 + r() * 60; const hw = h * 0.9; return (<g key={i} transform={`translate(${x} 150)`}><path className="s-far" d={`M${-hw} 0 L0 ${-h} L${hw} 0Z`} /><path className="s-snow" d={`M0 ${-h} L${hw * 0.28} ${-h * 0.72} L${-hw * 0.28} ${-h * 0.72}Z`} /></g>) })}
    </>),
    mid: (w, r) => (<>
      {scatter(6, w * U, r, (x, i) => <path key={i} className="s-ice" d={`M${x - 40} 156 L${x - 24} ${112 - r() * 20} L${x - 6} ${128} L${x + 14} ${104 - r() * 18} L${x + 44} 156Z`} />)}
      {scatter(3, w * U, r, (x, i) => (<g key={`i${i}`} transform={`translate(${x} 158)`}><path className="s-igloo" d="M-30 0 A30 30 0 0 1 30 0Z" /><path className="s-igloo-l" d="M-22 -14 H22 M-12 -26 H12 M0 -30 V-14" /><path className="s-door" d="M-8 0 A8 10 0 0 1 8 0Z" /></g>))}
      {scatter(9, w * U, r, (x, i) => pine(x, 160, 0.8 + r() * 0.5, `p${i}`))}
    </>),
    ground: (w, r) => (<>
      {scatter(26, w * U, r, (x, i) => <ellipse key={i} className="g-ice" cx={x} cy={170 + r() * 150} rx={14 + r() * 18} ry={3 + r() * 3} />)}
      {scatter(30, w * U, r, (x, i) => { const y = 170 + r() * 150; return <path key={`f${i}`} className="g-print" d={`M${x} ${y} h3 M${x + 12} ${y + 5} h3`} /> })}
    </>),
  },
}

const LAYER = [
  { fn: 'far', seed: 11, k: 0.41 },
  { fn: 'mid', seed: 23, k: 0.29 },
  { fn: 'ground', seed: 37, k: 0.205 },
]
const hash = (h) => h.split('').reduce((a, c) => a + c.charCodeAt(0), 0)
// Chunk j of layer li (0 far, 1 middle, 2 ground). Each is its own small layer; raceField.fieldCss gives it its keyframes (.rc-l{li}{j}).
export function Chunk({ h, li, j }) {
  const L = LAYER[li]; const r = seeded(L.seed * 97 + hash(h) + j * 131); r.k = L.k
  const body = SCENES[h][L.fn](CW, r)
  if (li < 2) return <div className={`rc-layer rc-chunk rc-anim fx rc-l${li}${j}`}><Svg w={CW} className="rc-svg">{body}</Svg></div>
  return (
    <div className={`rc-layer rc-chunk rc-anim fx rc-l${li}${j}`}>
      <Svg w={CW} className="rc-svg rc-ground">
        <rect className="g-ground" x="0" y="150" width={CW * U} height="190" /><rect className="g-edge" x="0" y="150" width={CW * U} height="6" />
        {body}
      </Svg>
    </div>
  )
}

// A stretch of different ground on the track (Plot twist). x0..x1 in em from the start; drawn under the animals.
const bits = (n, w, r, fn) => Array.from({ length: n }, (_, i) => fn(8 + r() * (w - 16), i))
export function ZoneArt({ z }) {
  const len = z.x1 - z.x0; const w = len * U; const r = seeded(Math.round(z.x0 * 31) + hash(z.kind))
  const body = {
    river: (<><rect className="z-river" x="0" y="150" width={w} height="190" rx="22" />{bits(Math.round(len * 1.3), w, r, (x, i) => <ellipse key={i} className="z-ripple" cx={x} cy={166 + r() * 160} rx={9 + r() * 14} ry="2.2" />)}{bits(5, w, r, (x, i) => <path key={`f${i}`} className="z-flow" d={`M${x} ${180 + r() * 140} h${26 + r() * 20}`} />)}</>),
    pads: (<><rect className="z-river" x="0" y="150" width={w} height="190" rx="22" />{bits(Math.round(len * 0.9), w, r, (x, i) => <ellipse key={i} className="z-pad" cx={x} cy={170 + r() * 150} rx={11 + r() * 5} ry="3.8" />)}</>),
    mud: (<><rect className="z-mud" x="0" y="150" width={w} height="190" rx="26" />{bits(Math.round(len * 1.1), w, r, (x, i) => <ellipse key={i} className="z-mud2" cx={x} cy={166 + r() * 160} rx={6 + r() * 12} ry={2 + r() * 2.4} />)}{bits(Math.round(len * 0.6), w, r, (x, i) => <circle key={`b${i}`} className="z-bubble" cx={x} cy={170 + r() * 150} r={1.6 + r() * 2} />)}</>),
    hill: (<><rect className="z-hill" x="0" y="150" width={w} height="190" rx="14" />{Array.from({ length: Math.round(len / 5) }, (_, i) => <path key={i} className="z-chev" d={`M${14 + i * 50} 300 l12 -14 l12 14`} />)}{bits(Math.round(len * 0.7), w, r, (x, i) => <path key={`r${i}`} className="z-rock" d={`M${x} ${190 + r() * 130} l7 -9 l10 2 l5 8 l-6 5 l-14 0z`} />)}</>),
    plain: (<><rect className="z-plain" x="0" y="150" width={w} height="190" rx="14" />{bits(Math.round(len * 1.2), w, r, (x, i) => <path key={i} className="z-speed" d={`M${x} ${166 + r() * 160} h${14 + r() * 24}`} />)}</>),
    ice: (<><rect className="z-ice" x="0" y="150" width={w} height="190" rx="22" />{bits(Math.round(len * 0.8), w, r, (x, i) => <path key={i} className="z-glint" d={`M${x} ${300 - r() * 140} l14 -20`} />)}</>),
    drift: (<><rect className="z-drift" x="0" y="150" width={w} height="190" rx="22" />{bits(Math.round(len * 0.7), w, r, (x, i) => <ellipse key={i} className="z-mound" cx={x} cy={170 + r() * 150} rx={12 + r() * 14} ry={4 + r() * 3} />)}</>),
  }[z.kind]
  return <Svg w={len} className={`rc-svg z-${z.kind}`}>{body}</Svg>
}
export const ZONE_NAMES = Object.fromEntries(Object.entries(TERRAIN).map(([k, v]) => [k, v.name]))
