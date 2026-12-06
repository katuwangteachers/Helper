// Lottery balls background (plan "skins", S4): a TV game-show studio. A light rig at the top turns its beams, two wide spotlight beams cross,
// the audience glows along the bottom, the floor shines. At the reveal the beams lock on the tray and streamers fall. Seeded.
const R = (n, m) => (Math.imul(n + 5, 2654435761) >>> 0) % m
const RIG = [12, 30, 50, 70, 88]
const AUDIENCE = Array.from({ length: 22 }, (_, i) => ({ x: 2 + i * 4.4 + R(i, 3), h: 5 + R(i * 3, 4), t: 3 + R(i, 3), d: -R(i * 7, 30) / 10 }))
const STREAM = Array.from({ length: 18 }, (_, i) => ({ x: 3 + R(i * 11, 94), c: ['#d94f7c', '#e6b422', '#38b6c9', '#a15fe0', '#F3DFB5'][i % 5], t: 3 + R(i, 3), d: R(i * 5, 14) / 10, s: 14 + R(i * 3, 10) }))
const DOTS = Array.from({ length: 12 }, (_, i) => ({ x: R(i * 9, 98), y: 10 + R(i * 4, 70), t: 6 + R(i, 6), d: -R(i * 3, 8) }))
export default function Studio() {
  return (
    <>
      <div className="st-back" />
      <div className="st-rig">
        <i className="st-bar" />
        {RIG.map((x, i) => (
          <span key={i} className="st-lamp" style={{ left: `${x}%`, '--i': i }}><b /><i /></span>
        ))}
      </div>
      <i className="st-beam a" /><i className="st-beam b" />
      <div className="st-dots">{DOTS.map((d, i) => <b key={i} style={{ left: `${d.x}%`, top: `${d.y}%`, '--t': `${d.t}s`, '--d': `${d.d}s` }} />)}</div>
      <i className="st-floor" />
      <div className="st-crowd">{AUDIENCE.map((a, i) => <b key={i} style={{ left: `${a.x}%`, height: `${a.h}vmin`, '--t': `${a.t}s`, '--d': `${a.d}s` }} />)}</div>
      <div className="st-streamers">{STREAM.map((s, i) => <i key={i} style={{ left: `${s.x}%`, height: `${s.s}vmin`, '--c': s.c, '--t': `${s.t}s`, '--d': `${s.d}s` }} />)}</div>
      <i className="st-flash" />
    </>
  )
}
