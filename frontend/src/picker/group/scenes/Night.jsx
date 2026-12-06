// Fireworks background (plan "skins", S6): a night city. Stars, the real moon phase of today (lib/sky.js), a skyline with lit windows that blink,
// and a few quiet rockets that rise now and then. At the reveal a finale volley bursts. Seeded layout; transform and opacity only.
import { moonPhase } from '../../../lib/sky.js'
const R = (n, m) => (Math.imul(n + 29, 2654435761) >>> 0) % m
const STARS = Array.from({ length: 30 }, (_, i) => ({ x: R(i * 7, 100), y: R(i * 11, 55), s: 0.35 + R(i, 6) / 10, t: 2 + R(i * 3, 30) / 10, d: -R(i * 5, 40) / 10 }))
const TOWERS = Array.from({ length: 16 }, (_, i) => ({ x: i * 6.4 - 1, w: 5 + R(i * 3, 4), h: 10 + R(i * 5, 22), c: i % 2 ? '#0c1330' : '#111a3a' }))
const WINDOWS = Array.from({ length: 34 }, (_, i) => { const tw = TOWERS[R(i * 3, TOWERS.length)]; return { x: tw.x + 0.8 + R(i * 7, Math.max(1, Math.round(tw.w * 10 - 14))) / 10, y: 100 - tw.h + 2 + R(i * 5, Math.max(1, tw.h - 5)), t: 3 + R(i, 40) / 10, d: -R(i * 9, 50) / 10 } })
const ROCKETS = Array.from({ length: 4 }, (_, i) => ({ x: 14 + i * 22 + R(i, 8), h: 38 + R(i * 3, 20), t: 7 + i * 1.7, d: -i * 2.3, c: ['#ffd46b', '#ff7aa8', '#7fd0ff', '#b9f08a'][i] }))
const VOLLEY = Array.from({ length: 6 }, (_, i) => ({ x: 12 + i * 15 + R(i, 6), y: 18 + R(i * 5, 26), c: ['#ffd46b', '#ff7aa8', '#7fd0ff', '#b9f08a', '#d6a8ff', '#ffb36b'][i], d: i * 0.28 }))
const SPARKS = Array.from({ length: 10 }, (_, i) => i * 36)
function Moon() {
  const m = moonPhase(new Date())
  const f = Math.min(1, Math.max(0, m.fraction)); const rx = Math.abs(1 - 2 * f) * 10
  const lit = `M0 -10A10 10 0 0 1 0 10A${rx.toFixed(2)} 10 0 0 ${f < 0.5 ? 0 : 1} 0 -10Z`
  return (
    <svg className="nt-moon" viewBox="-12 -12 24 24" aria-hidden="true" focusable="false">
      <circle r="10" fill="#1b2548" /><g transform={m.waxing ? undefined : 'scale(-1 1)'}><path d={lit} fill="#fff3c4" /></g>
    </svg>
  )
}
export default function Night() {
  return (
    <>
      <div className="nt-sky" />
      <div className="nt-stars">{STARS.map((s, i) => <b key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, '--s': `${s.s}vmin`, '--t': `${s.t}s`, '--d': `${s.d}s` }} />)}</div>
      <Moon />
      <div className="nt-rockets">{ROCKETS.map((r, i) => <i key={i} style={{ left: `${r.x}%`, '--h': `${r.h}vh`, '--t': `${r.t}s`, '--d': `${r.d}s`, '--c': r.c }} />)}</div>
      <div className="nt-city">
        {TOWERS.map((t, i) => <i key={i} className="nt-tower" style={{ left: `${t.x}%`, width: `${t.w}%`, height: `${t.h}%`, background: t.c }} />)}
        {WINDOWS.map((w, i) => <b key={i} className="nt-win" style={{ left: `${w.x}%`, top: `${w.y}%`, '--t': `${w.t}s`, '--d': `${w.d}s` }} />)}
      </div>
      <div className="nt-volley">{VOLLEY.map((v, i) => <span key={i} style={{ left: `${v.x}%`, top: `${v.y}%`, '--c': v.c, '--d': `${v.d}s` }}>{SPARKS.map((a) => <b key={a} style={{ '--a': `${a}deg` }} />)}</span>)}</div>
    </>
  )
}
