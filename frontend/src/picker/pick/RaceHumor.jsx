// RC7 (plan "skins", Race v2): the small parts of the humor that are drawn (the commentators' booth with its bubbles, the signs, the photo finish).
// The emote bubbles and the "WHEEE" ride inside the racers' boxes (RaceView.jsx). Texts go through `tr` (Filipino in lib/lang.js). All bubbles hidden from the screen reader.
import './raceHumor.css'
import { LINES, TEXT, signWidth } from './raceHumor.js'

const say = (tr, key, n) => tr(key).replace('{n}', n)

function Owl() {
  return (<g className="rc-nod fx"><ellipse cx="34" cy="46" rx="15" ry="17" fill="#8c6b3e" /><ellipse cx="34" cy="50" rx="9" ry="11" fill="#e8d3a8" /><path d="M22 32 l3 -9 l6 6 z M46 32 l-3 -9 l-6 6 z" fill="#6e5230" /><circle cx="28" cy="35" r="6.4" fill="#fff" /><circle cx="40" cy="35" r="6.4" fill="#fff" /><circle cx="28.8" cy="35.6" r="3" fill="#1b2a44" /><circle cx="39.2" cy="35.6" r="3" fill="#1b2a44" /><path d="M31.5 39 l2.5 4.4 l2.5 -4.4 z" fill="#e8962e" /><path d="M20 41 q-4 11 2 22 M48 41 q4 11 -2 22" fill="none" stroke="#6e5230" strokeWidth="3" strokeLinecap="round" /></g>)
}
function Parrot() {
  return (<g className="rc-nod fx" style={{ '--d': '-0.4s' }}><ellipse cx="88" cy="46" rx="13" ry="18" fill="#d8453b" /><path d="M96 36 q10 14 0 30 q-3 -14 0 -30 z" fill="#2f78c4" /><circle cx="88" cy="29" r="10" fill="#d8453b" /><circle cx="84.6" cy="27.4" r="3.4" fill="#fff" /><circle cx="84.2" cy="27.6" r="1.6" fill="#1b2a44" /><path d="M78 29 q-8 3 -6 10 q4 -2 8 -2 z" fill="#f2b632" /><path d="M86 19 q2 -7 8 -6 q-2 4 -3 7 z" fill="#2f78c4" /></g>)
}
export function Booth({ hum, phase, tr }) {
  return (
    <div aria-hidden="true">
      <div className="rc-booth"><svg viewBox="0 0 120 64" width="12em" height="6.4em" focusable="false"><Owl /><Parrot /><rect x="6" y="52" width="108" height="10" rx="3" fill="#5a4430" /><rect x="6" y="52" width="108" height="3" rx="1.5" fill="#8c6b3e" /><rect x="58" y="44" width="3" height="9" fill="#2b3a52" /><circle cx="59.5" cy="43" r="3.4" fill="#2b3a52" /></svg></div>
      {hum.lines.map((l) => (<div key={l.j} className="rc-say rc-anim fx" style={{ animationName: `rchl${l.j}` }}><b>{l.who === 'owl' ? '\u{1F989}' : '\u{1F99C}'}</b>{say(tr, l.type === 'off' ? TEXT.off : LINES[l.type], l.n)}</div>))}
      <div className="rc-say rc-gate fx"><b>{'\u{1F989}'}</b>{tr(hum.gate.t)}</div>
      {phase === 'reveal' && <div className="rc-say rc-sayend fx"><b>{'\u{1F99C}'}</b>{say(tr, hum.photo ? TEXT.photoWin : TEXT.win, hum.win)}</div>}
    </div>
  )
}

// Signs held up in the crowd: same place as the stand (the svg is placed like the crowd's).
export function Signs({ hum, tr, ct }) {
  return (
    <svg className="rc-signs" style={{ left: 'calc(var(--L, 420em) - 15em)', '--ct': ct }} width="30em" height="34em" viewBox="0 0 300 340" aria-hidden="true" focusable="false" overflow="visible">
      {hum.signs.map((s, i) => {
        const txt = tr(`${s.t}`).replace('{n}', s.n); const w = signWidth(txt); const cx = 50 + i * 100
        return (
          <g key={i} className="rc-sg fx" style={{ '--d': `${i * 0.1}s` }}>
            <g className="rc-sw fx" style={{ '--d': `${-i * 0.15}s` }}>
              <line className="st" x1={cx} y1="114" x2={cx} y2="134" /><rect className="bd" x={cx - w / 2} y="98" width={w} height="16" rx="2" />
              <text x={cx} y="109.2" textAnchor="middle" textLength={w - 8} lengthAdjust="spacingAndGlyphs">{txt}</text>
            </g>
          </g>
        )
      })}
    </svg>
  )
}
export const Photo = ({ tr }) => (<><i className="rc-pflash fx" aria-hidden="true" /><div className="rc-photo fx" aria-hidden="true">{tr(TEXT.photo)}</div></>)
