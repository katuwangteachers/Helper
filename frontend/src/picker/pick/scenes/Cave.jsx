// Treasure chest background (plan "skins", S4): a pirate cove cave. A rock wall in layers, two torches whose flames flicker and light the wall,
// dust drifts, gold glints twinkle, mist crawls along the floor. At the reveal a beam of gold light rises and coins glitter. Seeded.
const R = (n, m) => (Math.imul(n + 13, 2654435761) >>> 0) % m
const DUST = Array.from({ length: 14 }, (_, i) => ({ x: R(i * 7, 96), y: 20 + R(i * 3, 70), t: 10 + R(i, 8), d: -R(i * 5, 16) }))
const GLINT = Array.from({ length: 12 }, (_, i) => ({ x: 6 + R(i * 11, 88), y: 55 + R(i * 5, 40), s: 1 + R(i, 3) / 2, t: 2 + R(i * 3, 30) / 10, d: -R(i * 9, 30) / 10 }))
const GLITTER = Array.from({ length: 16 }, (_, i) => ({ x: 36 + R(i * 13, 28), y: 30 + R(i * 7, 40), t: 1.2 + R(i, 12) / 10, d: R(i * 3, 10) / 10 }))
const ROCKS = 'M0 0H400V120L372 96 350 140 318 104 290 150 262 112 236 160 204 108 176 156 148 110 120 150 92 100 64 144 38 104 14 138 0 110Z'
function Torch({ x }) {
  return (
    <div className="cv-torch" style={{ left: `${x}%` }}>
      <i className="cv-glow" />
      <svg viewBox="0 0 40 120" aria-hidden="true" focusable="false">
        <rect x="16" y="46" width="8" height="70" rx="3" fill="#4a3320" /><rect x="12" y="40" width="16" height="12" rx="3" fill="#2d1d10" stroke="#B08D57" strokeWidth="1" />
        <g className="cv-flame"><path d="M20 4C28 16 31 26 27 36C25 41 15 41 13 36C9 26 14 16 20 4Z" fill="#e8892a" /><path d="M20 16C25 24 26 30 24 36C22 39 18 39 16 36C14 30 17 24 20 16Z" fill="#ffd46b" /></g>
      </svg>
    </div>
  )
}
export default function Cave() {
  return (
    <>
      <div className="cv-back" />
      <svg className="cv-rock far" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={ROCKS} fill="#1a2336" /></svg>
      <svg className="cv-rock near" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={ROCKS} fill="#0d1524" transform="translate(0 -26)" /></svg>
      <i className="cv-wall-l" /><i className="cv-wall-r" />
      <Torch x={9} /><Torch x={91} />
      <div className="cv-dust">{DUST.map((d, i) => <b key={i} style={{ left: `${d.x}%`, top: `${d.y}%`, '--t': `${d.t}s`, '--d': `${d.d}s` }} />)}</div>
      <div className="cv-glints">{GLINT.map((g, i) => <b key={i} style={{ left: `${g.x}%`, top: `${g.y}%`, '--s': `${g.s}vmin`, '--t': `${g.t}s`, '--d': `${g.d}s` }} />)}</div>
      <i className="cv-mist a" /><i className="cv-mist b" />
      <i className="cv-gold" />
      <div className="cv-glitter">{GLITTER.map((g, i) => <b key={i} style={{ left: `${g.x}%`, top: `${g.y}%`, '--t': `${g.t}s`, '--d': `${g.d}s` }} />)}</div>
    </>
  )
}
