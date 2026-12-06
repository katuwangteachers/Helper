// Pool pull background (plan "skins", S6): looking down into a pool. Blue water with moving light patterns (caustics), ripples that widen, bubbles rising,
// tile lines on the floor. At the reveal one big ripple rolls out from the middle. Seeded, transform and opacity only.
const R = (n, m) => (Math.imul(n + 23, 2654435761) >>> 0) % m
const CAUS = Array.from({ length: 9 }, (_, i) => ({ x: (i * 61 + 8) % 100, y: (i * 37 + 9) % 100, s: 16 + R(i, 18), t: 7 + R(i * 3, 6), d: -R(i * 5, 80) / 10, r: R(i * 13, 360) }))
const RIPPLES = Array.from({ length: 6 }, (_, i) => ({ x: 8 + R(i * 17, 84), y: 14 + R(i * 5, 72), t: 5 + R(i, 30) / 10, d: -R(i * 3, 50) / 10 }))
const BUBBLES = Array.from({ length: 16 }, (_, i) => ({ x: R(i * 9, 100), s: 0.7 + R(i, 14) / 10, t: 8 + R(i * 3, 8), d: -R(i * 7, 100) / 10 }))
export default function Pool() {
  return (
    <>
      <div className="pl-water" />
      <i className="pl-tiles" />
      <div className="pl-caustics">{CAUS.map((c, i) => <b key={i} style={{ left: `${c.x}%`, top: `${c.y}%`, '--s': `${c.s}vmin`, '--t': `${c.t}s`, '--d': `${c.d}s`, '--r': `${c.r}deg` }} />)}</div>
      <div className="pl-ripples">{RIPPLES.map((r, i) => <b key={i} style={{ left: `${r.x}%`, top: `${r.y}%`, '--t': `${r.t}s`, '--d': `${r.d}s` }} />)}</div>
      <div className="pl-bubbles">{BUBBLES.map((b, i) => <b key={i} style={{ left: `${b.x}%`, '--s': `${b.s}vmin`, '--t': `${b.t}s`, '--d': `${b.d}s` }} />)}</div>
      <i className="pl-big" />
    </>
  )
}
