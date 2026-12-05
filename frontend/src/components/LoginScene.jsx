import LoginBird from './LoginBird.jsx'
import { moonShape } from '../lib/skyScene.js'
import './loginScene.css'

// lively L3: a Philippine school morning, drawn as inline SVG (no images, no fonts, no network).
// No colours here: every fill comes from the --scene-* tokens in loginScene.css, which follow the stage's data-mood and the theme.
// The flag is the Philippine flag; it rises and sinks by the stage's data-flag (school week), see loginScene.css.
// Decoration only: the whole drawing is aria-hidden and cannot take focus.
const STARS = [[90, 80], [210, 190], [330, 60], [420, 250], [560, 120], [690, 40], [800, 210], [910, 90], [1010, 280], [1120, 50], [1180, 150], [1330, 260], [1420, 70], [1500, 190], [1560, 310], [150, 320], [520, 330], [980, 170], [1260, 40], [1470, 120]]
const WINDOWS = [30, 88, 146, 232, 290, 348]
// lively L7: more life. Rays turn round the sun, a flock and three pupils cross, leaves fall from the tree. All drawn here, moved by css (authMotion.css), none in Calm.
const FLOCK = [1, 2, 3]
const PUPILS = [1, 2, 3]
// lively L8: depth. Far to near: mountains, hazy far hill with a tree line, mist, near hill, ground with a path, shadows, the school with
// shaded roof and framed windows, a lit tree, and a foreground of shrubs that sways a little more than the rest (parallax). Colours: tokens in loginScene.css.
const TREELINE = [[-40, 619, 38, 20], [60, 594, 44, 30], [150, 579, 26, 14], [250, 571, 26, 16], [380, 574, 26, 18], [520, 588, 32, 17], [640, 606, 26, 16], [760, 623, 44, 24], [880, 624, 32, 17], [1010, 614, 44, 24], [1130, 604, 26, 14], [1260, 597, 26, 18], [1390, 597, 44, 24], [1500, 601, 32, 17], [1620, 612, 32, 19]]
const BLOBS = [[0, 520, 92], [-72, 574, 60], [74, 578, 60]]
const SHRUBS = [[40, 912, 150, 62], [210, 922, 120, 46], [1420, 914, 170, 66], [1590, 908, 110, 52]]
const GRADS = ['far', 'near', 'ground', 'wall', 'haze', 'dusk']
// lively L9: lamp posts [x, ground y, size], picket fence and gate, hedges, fireflies. Who is out and when the gate shuts comes from the stage (lib/sceneLife.js).
const LAMPS = [[640, 778, 1], [1010, 772, 0.92], [1500, 782, 1.06]]
const FENCES = [[-40, 330], [450, 840]]
const GATE = [[348, 'l'], [392, 'r']]
const HEDGES = [[40, 752, 30, 11], [104, 754, 26, 10], [296, 754, 26, 10], [360, 752, 30, 11]]
const FIREFLIES = [[1060, 700], [1120, 640], [1180, 710], [1330, 620], [1395, 690], [1455, 650], [980, 660]]
const picketPath = (x0, x1, y = 788, step = 14, h = 26) => { let d = ''; for (let x = x0; x <= x1; x += step) d += `M${x} ${y}h8v-${h}l-4 -5l-4 5z`; return d }
// one pupil or guard (the guard has a cap and a lantern, no bag)
function Figure({ guard = false }) {
  return (
    <>
      <ellipse className="ls-shadow ls-ksh" cx="0" cy="1" rx="9" ry="2.4" />
      <g className="ls-hop"><g transform="scale(1.5)">
        <rect className="ls-leg ls-leg-a" x="-4" y="-7" width="3.4" height="10" rx="1.6" /><rect className="ls-leg ls-leg-b" x="0.6" y="-7" width="3.4" height="10" rx="1.6" />
        {!guard && <rect className="ls-bag" x="-8" y="-21" width="5" height="10" rx="1.5" />}
        <rect className="ls-kid-body" x="-5" y="-23" width="10" height="17" rx="3" /><circle className="ls-kid-head" cx="0" cy="-29" r="5.2" />
        <path className="ls-hair" d="M-5.4 -29.5A5.4 5.4 0 0 1 5.4 -29.5Z" />
        {guard && <circle className="ls-lantern" cx="8.5" cy="-12" r="2.6" />}
      </g></g>
    </>
  )
}
const LEAVES = [[-60, 560], [-10, 540], [50, 570], [85, 590], [-85, 600], [20, 530]]

// sky S7: `moon` is { d, flip } from moonShape(phase): the lit part of the disc (a half circle plus half an ellipse), mirrored for a waning moon. Default: full.
const FULL_MOON = moonShape(0.5)
export default function LoginScene({ paused = false, calm = false, moon = FULL_MOON }) {
  return (
    <svg className="login-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        {GRADS.map((n) => <linearGradient key={n} id={`ls-g-${n}`} x1="0" y1="0" x2="0" y2="1"><stop className={`ls-s-${n}-a`} offset="0" /><stop className={`ls-s-${n}-b`} offset="1" /></linearGradient>)}
        <radialGradient id="ls-g-lamp"><stop className="ls-s-lamp-a" offset="0" /><stop className="ls-s-lamp-b" offset="1" /></radialGradient>
        <radialGradient id="ls-g-sun"><stop className="ls-s-sun-a" offset="0.35" /><stop className="ls-s-sun-b" offset="1" /></radialGradient>
      </defs>
      <g className="ls-stars">{STARS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.4 : 1.6} />)}</g>
      <g className="ls-sun"><circle className="ls-sun-glow" r="210" /><circle r="72" /></g>
      <g className="ls-moon">
        <clipPath id="ls-moon-lit"><path d={moon.d} transform={moon.flip ? 'scale(-1 1)' : undefined} /></clipPath>
        <circle className="ls-moon-dark" r="54" />
        <g clipPath="url(#ls-moon-lit)"><circle r="54" /><circle className="ls-crater" cx="-18" cy="-10" r="10" /><circle className="ls-crater" cx="16" cy="18" r="7" /></g>
      </g>
      <g className="ls-clouds">
        <g className="ls-cloud ls-c1"><ellipse cx="0" cy="170" rx="110" ry="30" /><ellipse cx="-55" cy="156" rx="52" ry="30" /><ellipse cx="45" cy="148" rx="62" ry="36" /></g>
        <g className="ls-cloud ls-c2"><ellipse cx="0" cy="300" rx="80" ry="22" /><ellipse cx="-34" cy="290" rx="38" ry="22" /><ellipse cx="30" cy="284" rx="44" ry="26" /></g>
        <g className="ls-cloud ls-c3"><ellipse cx="0" cy="90" rx="130" ry="32" /><ellipse cx="-62" cy="76" rx="58" ry="32" /><ellipse cx="52" cy="66" rx="70" ry="40" /></g>
        <g className="ls-cloud ls-c4"><ellipse cx="0" cy="235" rx="95" ry="24" /><ellipse cx="-40" cy="224" rx="44" ry="24" /><ellipse cx="38" cy="218" rx="50" ry="29" /></g>
        <g className="ls-cloud ls-c5"><ellipse cx="0" cy="130" rx="70" ry="18" /><ellipse cx="-28" cy="122" rx="32" ry="18" /><ellipse cx="26" cy="116" rx="38" ry="22" /></g>
      </g>
      {!calm && <LoginBird paused={paused} />}
      {!calm && <g className="ls-flock">{FLOCK.map((n) => <g key={n} className={`ls-fb ls-fb${n}`}><g className="ls-glide"><g className="ls-flockfly"><path className="ls-wing" d="M-12 0Q-6 -9 0 0Q6 -9 12 0" /></g></g></g>)}</g>}
      <path className="ls-mtn" d="M-120 600 C 40 520 120 440 260 500 S 480 560 620 480 S 900 430 1040 520 S 1300 470 1440 440 S 1640 520 1720 560 L1720 900 L-120 900 Z" />
      <path className="ls-mtn ls-cone" d="M880 640 C 960 560 1000 440 1040 410 Q1060 396 1080 410 C 1120 440 1160 560 1250 640 Z" />
      <path className="ls-hill ls-far" d="M-120 640 C 200 520 450 570 700 610 S 1200 540 1720 620 L1720 900 L-120 900 Z" />
      <g className="ls-hill ls-treeline">{TREELINE.map(([x, y, rx, ry]) => <ellipse key={x} cx={x} cy={y} rx={rx} ry={ry} />)}</g>
      <rect className="ls-haze" x="-120" y="500" width="1840" height="230" />
      <path className="ls-hill ls-near" d="M-120 720 C 250 650 600 735 900 695 S 1400 660 1720 715 L1720 900 L-120 900 Z" />
      <rect className="ls-ground" x="-120" y="748" width="1840" height="170" />
      <path className="ls-walkway" d="M368 762 L412 762 L540 900 L240 900 Z" />
      <rect className="ls-dusk" x="-120" y="748" width="1840" height="170" />
      <g className="ls-school" transform="translate(190 0)">
        <ellipse className="ls-shadow" cx="200" cy="768" rx="240" ry="12" />
        <rect className="ls-pole" x="-78" y="470" width="6" height="292" />
        <circle className="ls-finial" cx="-75" cy="466" r="5" />
        <g className="ls-flag-rise">
          <g className="ls-flag">
            <rect className="ls-pf-blue" x="-72" y="476" width="72" height="18" />
            <rect className="ls-pf-red" x="-72" y="494" width="72" height="18" />
            <polygon className="ls-pf-white" points="-72,476 -72,512 -36,494" />
            <circle className="ls-pf-gold" cx="-62" cy="494" r="4" />
            <polygon className="ls-pf-gold" points="-69,480 -67,485 -72,482 -66,482 -71,485" />
            <polygon className="ls-pf-gold" points="-69,503 -67,508 -72,505 -66,505 -71,508" />
            <polygon className="ls-pf-gold" points="-45,491 -43,496 -48,493 -42,493 -47,496" />
          </g>
        </g>
        <rect className="ls-wall" x="0" y="628" width="400" height="134" />
        <rect className="ls-found" x="0" y="750" width="400" height="12" />
        <polygon className="ls-roof" points="-14,632 200,566 414,632" />
        <polygon className="ls-roofshade" points="200,566 414,632 200,632" />
        <rect className="ls-eave" x="0" y="632" width="400" height="12" />
        {WINDOWS.map((x) => <rect key={`f${x}`} className="ls-frame" x={x - 3} y="657" width="36" height="46" rx="2" />)}
        {WINDOWS.map((x) => <g key={x}><rect className={x === 232 ? 'ls-win ls-guardwin' : 'ls-win'} x={x} y="660" width="30" height="40" /><path className="ls-mull" d={`M${x + 15} 660v40M${x} 680h30`} /><rect className="ls-sill" x={x - 5} y="702" width="40" height="4" rx="1" /></g>)}
        <rect className="ls-step" x="166" y="753" width="68" height="9" />
        <rect className="ls-frame" x="174" y="686" width="52" height="68" />
        <rect className="ls-door" x="178" y="690" width="44" height="72" />
        <path className="ls-dline" d="M200 690v72M178 716h44" /><path className="ls-knob" d="M194 732v7M206 732v7" />
        <rect className="ls-plate" x="180" y="646" width="40" height="10" rx="1.5" />
        <polygon className="ls-roof" points="174,688 200,670 226,688" />
        <rect className="ls-ridge" x="186" y="562" width="28" height="7" rx="3" />
        {HEDGES.map(([x, y, rx, ry]) => <ellipse key={x} className="ls-hedge" cx={x} cy={y} rx={rx} ry={ry} />)}
        <rect className="ls-pole" x="-86" y="752" width="22" height="10" rx="2" />
      </g>
      <g className="ls-tree" transform="translate(1250 0)">
        <ellipse className="ls-shadow" cx="0" cy="768" rx="140" ry="14" />
        <rect className="ls-trunk" x="-14" y="560" width="28" height="206" />
        <rect className="ls-trunk-shade" x="2" y="560" width="12" height="206" />
        <path className="ls-trunk" d="M-14 752 Q-22 764 -36 768 L36 768 Q22 764 14 752 Z" />
        <g className="ls-bench" transform="translate(-150 0)"><rect className="ls-seat" x="-32" y="736" width="64" height="6" rx="2" /><rect className="ls-seat" x="-32" y="720" width="64" height="5" rx="2" /><path className="ls-legs" d="M-26 742v24M26 742v24" /></g>
        <g className="ls-crown">{BLOBS.map(([x, y, r]) => <g key={y + x} className="ls-blob"><circle className="ls-leaf-lo" cx={x} cy={y} r={r} /><circle className="ls-leaf" cx={x - r * 0.05} cy={y - r * 0.1} r={r * 0.9} /><circle className="ls-leaf-hi" cx={x - r * 0.28} cy={y - r * 0.34} r={r * 0.5} /></g>)}</g>
        {!calm && LEAVES.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}><ellipse className={`ls-fall ls-fall${i}`} rx="7" ry="3.5" /></g>)}
      </g>
      <g className="ls-lamps">{LAMPS.map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) scale(${k})`}><ellipse className="ls-pool" cx="0" cy="0" rx="96" ry="12" /><rect className="ls-lpole" x="-3" y="-150" width="6" height="150" rx="2" /><path className="ls-lhead" d="M-15 -148L15 -148L9 -163L-9 -163Z" /><circle className="ls-lglow" cx="0" cy="-143" r="78" /><circle className="ls-bulb" cx="0" cy="-143" r="6" /></g>)}</g>
      <g className="ls-fence">
        {FENCES.map(([a, b]) => <g key={a}><path className="ls-pickets" d={picketPath(a, b)} /><rect className="ls-rail" x={a} y="773" width={b - a + 8} height="3" /><rect className="ls-rail" x={a} y="783" width={b - a + 8} height="3" /></g>)}
        {[336, 440].map((x) => <rect key={x} className="ls-gpost" x={x} y="754" width="10" height="38" rx="2" />)}
        {GATE.map(([x, side]) => <g key={side} className={`ls-gl ls-gl-${side}`}><path className="ls-pickets" d={picketPath(x, x + 36)} /><rect className="ls-rail" x={x} y="773" width="44" height="3" /><rect className="ls-rail" x={x} y="783" width="44" height="3" /></g>)}
        <rect className="ls-lock" x="383" y="777" width="7" height="9" rx="1.5" />
      </g>
      <g className="ls-fireflies">{FIREFLIES.map(([x, y]) => <circle key={x} className="ls-ff" cx={x} cy={y} r="2.4" />)}</g>
      {!calm && <g className="ls-walkers">{PUPILS.map((n) => <g key={n} className={`ls-wk ls-wk${n}`}><g className="ls-walk"><Figure /></g></g>)}</g>}
      <g className="ls-guard" transform="translate(470 828)"><g className="ls-patrol"><Figure guard /></g></g>
      <g className="ls-fg">{SHRUBS.map(([x, y, rx, ry]) => <ellipse key={x} className="ls-shrub" cx={x} cy={y} rx={rx} ry={ry} />)}</g>
    </svg>
  )
}
