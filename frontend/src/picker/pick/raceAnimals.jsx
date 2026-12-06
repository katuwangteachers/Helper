// Drawn side-view animals for the Race skin (plan "skins", S3b). All face right. Legs, tails, ears and heads are separate parts the CSS moves
// (.lg.a / .lg.b swing in turn, .tl wags, .hd nods, .ear / .wing flick). Far-side legs are darker so the body has depth.
// A coloured bib with the racer's number carries the racer's colour (--c). The drawing sits on y = 72; the shadow is y = 76.
const P = (x, y) => ({ transformOrigin: `${x}px ${y}px` })
const leg = (x, y, len, w, fill, ph, hoof, k) => (
  <g key={k} className={`lg ${ph}`} style={P(x, y)}>
    <rect x={x - w / 2} y={y} width={w} height={len} rx={w / 2} fill={fill} />
    {hoof && <rect x={x - w / 2} y={y + len - w * 0.7} width={w} height={w * 0.7} rx={w * 0.3} fill={hoof} />}
  </g>
)
const eye = (x, y, r = 2.2) => (<g><circle cx={x} cy={y} r={r} fill="#fff" /><circle cx={x + r * 0.3} cy={y} r={r * 0.58} fill="#16161a" /><circle cx={x + r * 0.55} cy={y - r * 0.3} r={r * 0.2} fill="#fff" /></g>)
const Bib = ({ x, y, n, w = 15, h = 14 }) => (
  <g><rect x={x} y={y} width={w} height={h} rx="3" fill="var(--c)" stroke="#fff" strokeWidth="1.5" /><text x={x + w / 2} y={y + h * 0.74} textAnchor="middle" fontSize={h * 0.7} fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">{n}</text></g>
)

// A four-legged body: far legs, tail, body, belly, markings, near legs, head, bib. o = { b:[cx,cy,rx,ry], bx:[back x, back x], fx:[front x, front x], top, len, w, c:{coat,belly,leg,far,hoof}, tail, head, over, bib:[x,y] }
const quad = (o, n) => {
  const [cx, cy, rx, ry] = o.b; const { coat, belly, leg: lc, far, hoof } = o.c
  return (
    <>
      {leg(o.bx[1], o.top, o.len, o.w, far, 'a', hoof, 'f1')}{leg(o.fx[1], o.top, o.len, o.w, far, 'b', hoof, 'f2')}
      {o.tail}
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={coat} />
      <ellipse cx={cx + 2} cy={cy + ry * 0.55} rx={rx * 0.78} ry={ry * 0.42} fill={belly} />
      <path d={`M${cx - rx * 0.7} ${cy - ry * 0.55} Q${cx} ${cy - ry * 1.12} ${cx + rx * 0.7} ${cy - ry * 0.6}`} stroke="#fff" strokeOpacity=".28" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {o.over}
      {leg(o.bx[0], o.top, o.len, o.w, lc, 'b', hoof, 'n1')}{leg(o.fx[0], o.top, o.len, o.w, lc, 'a', hoof, 'n2')}
      {o.head}
      <Bib x={o.bib[0]} y={o.bib[1]} n={n} />
    </>
  )
}
const spots = (pts, r, fill) => pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r * (0.7 + (i % 3) * 0.2)} fill={fill} />)
const stripes = (xs, y0, y1, w, fill) => xs.map((x, i) => <path key={i} d={`M${x} ${y0} q${i % 2 ? -4 : 4} ${(y1 - y0) / 2} -2 ${y1 - y0}`} stroke={fill} strokeWidth={w} fill="none" strokeLinecap="round" />)

const ART = {
  horse: (n) => quad({
    b: [58, 40, 31, 14], bx: [38, 47], fx: [78, 87], top: 46, len: 27, w: 6.5, c: { coat: '#9c5a2e', belly: '#bd7a45', leg: '#8a4c25', far: '#6e3b1c', hoof: '#25190f' }, bib: [52, 31],
    tail: <path className="tl" style={P(30, 36)} d="M32 34 C14 32 8 50 12 68 C20 56 24 48 34 42Z" fill="#2b1a0e" />,
    head: (
      <g className="hd" style={P(84, 32)}>
        <path d="M78 30 L92 8 L104 16 L90 44Z" fill="#9c5a2e" />
        <path d="M92 6 C98 0 111 2 117 13 C121 20 118 27 111 26 L99 22Z" fill="#a8663a" />
        <path d="M106 20 C112 20 119 22 119 27 C118 30 110 29 105 26Z" fill="#d9ab80" /><circle cx="116" cy="24" r="1.1" fill="#3b2314" />
        <path d="M95 5 L97 -3 L102 5Z" fill="#7d4623" />{eye(104, 12, 2.4)}
        <path d="M92 8 C84 12 80 24 78 36 C88 30 94 20 98 10Z" fill="#2b1a0e" /><path d="M102 14 q3 6 0 12" stroke="#f1e6d6" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
    ),
  }, n),
  zebra: (n) => quad({
    b: [58, 40, 30, 14], bx: [38, 47], fx: [77, 86], top: 46, len: 27, w: 6.8, c: { coat: '#f4f4ef', belly: '#dcdcd4', leg: '#e9e9e2', far: '#b9b9b0', hoof: '#26262a' }, bib: [52, 31],
    over: <g clipPath="url(#rcZ)"><clipPath id="rcZ"><ellipse cx="58" cy="40" rx="30" ry="14" /></clipPath>{stripes([34, 41, 48, 55, 62, 69, 76, 83], 24, 58, 3.4, '#202024')}</g>,
    tail: <path className="tl" style={P(30, 36)} d="M32 36 C18 34 12 48 14 62 C20 54 26 48 34 42Z" fill="#26262a" />,
    head: (
      <g className="hd" style={P(82, 32)}>
        <path d="M76 30 L90 8 L102 16 L88 44Z" fill="#f4f4ef" />{stripes([84, 88, 92], 12, 38, 3, '#202024')}
        <path d="M90 6 C96 0 109 2 115 13 C119 20 116 27 109 26 L97 22Z" fill="#f4f4ef" />
        <path d="M104 18 C110 18 117 21 117 26 C116 29 108 28 103 25Z" fill="#46464c" />
        <path d="M93 5 L95 -3 L100 5Z" fill="#26262a" />{eye(102, 12, 2.3)}<path d="M92 8 C86 12 82 22 80 32 L86 28 L96 8Z" fill="#26262a" />
      </g>
    ),
  }, n),
  cheetah: (n) => quad({
    b: [58, 41, 30, 11], bx: [38, 46], fx: [77, 85], top: 46, len: 26, w: 4.6, c: { coat: '#e0a73a', belly: '#f5dfae', leg: '#d79f33', far: '#a87a22', hoof: '#3a2a12' }, bib: [52, 33],
    over: <g clipPath="url(#rcC)"><clipPath id="rcC"><ellipse cx="58" cy="41" rx="30" ry="11" /></clipPath>{spots([[36, 38], [42, 44], [47, 36], [53, 42], [59, 35], [64, 43], [70, 37], [76, 42], [82, 38], [50, 48], [68, 49], [40, 50]], 2, '#4a3112')}</g>,
    tail: (
      <g className="tl" style={P(31, 38)}><path d="M32 38 C14 36 6 24 12 14" stroke="#e0a73a" strokeWidth="5" fill="none" strokeLinecap="round" />{[[20, 36], [14, 29], [11, 21]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill="#4a3112" />)}</g>
    ),
    head: (
      <g className="hd" style={P(84, 34)}>
        <path d="M80 36 L88 24 L98 26 L94 42Z" fill="#e0a73a" /><circle cx="98" cy="28" r="11" fill="#e8b248" />
        <ellipse cx="108" cy="32" rx="6" ry="5" fill="#f5dfae" /><ellipse cx="112" cy="30" rx="2.4" ry="1.8" fill="#2a2018" />
        <circle className="ear" style={P(92, 19)} cx="92" cy="19" r="3.2" fill="#c8922c" /><circle cx="100" cy="18" r="3" fill="#c8922c" />
        {eye(103, 26, 2.2)}<path d="M104 29 q-1 6 -4 9" stroke="#2a2018" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </g>
    ),
  }, n),
  lion: (n) => quad({
    b: [58, 41, 29, 14], bx: [38, 47], fx: [76, 85], top: 47, len: 25, w: 7, c: { coat: '#c99649', belly: '#e1bd7c', leg: '#bf8c3f', far: '#8c6128', hoof: '#6e4a1f' }, bib: [50, 32],
    tail: <g className="tl" style={P(30, 40)}><path d="M31 42 C16 42 10 34 12 24" stroke="#c99649" strokeWidth="4" fill="none" strokeLinecap="round" /><ellipse cx="12" cy="22" rx="4.4" ry="6.4" fill="#6e3f1c" /></g>,
    head: (
      <g className="hd" style={P(84, 36)}>
        <circle cx="94" cy="32" r="17" fill="#7b4a22" /><circle cx="94" cy="32" r="12" fill="#8c5a2b" />
        <circle cx="98" cy="31" r="10.5" fill="#d9a65a" /><ellipse cx="107" cy="36" rx="6" ry="4.6" fill="#ecd0a0" />
        <path d="M105 33 l5 0 l-2.5 3.4z" fill="#3a2418" />
        <circle className="ear" style={P(91, 21)} cx="91" cy="21" r="3.4" fill="#b98440" />{eye(101, 29, 2.2)}
      </g>
    ),
  }, n),
  elephant: (n) => quad({
    b: [58, 37, 32, 21], bx: [36, 49], fx: [74, 87], top: 48, len: 25, w: 11, c: { coat: '#8c96a2', belly: '#a5aeb8', leg: '#808a96', far: '#5f6873', hoof: '#d7d2c4' }, bib: [48, 28],
    tail: <path className="tl" style={P(28, 36)} d="M28 34 C22 40 22 50 24 58 M24 58 l-2 5 M24 58 l3 4" stroke="#6b747f" strokeWidth="2.4" fill="none" strokeLinecap="round" />,
    head: (
      <g className="hd" style={P(86, 38)}>
        <circle cx="98" cy="36" r="15" fill="#8c96a2" />
        <path d="M104 40 C116 40 120 52 116 64 C115 68 110 68 110 64 C112 56 108 52 102 52Z" fill="#8c96a2" /><path d="M102 52 q4 -2 8 2" stroke="#6b747f" strokeWidth="1.2" fill="none" />
        <path d="M104 48 C110 50 118 52 122 46 C118 58 108 56 103 52Z" fill="#f2ecd8" />
        <path className="ear" style={P(88, 26)} d="M90 22 C74 14 70 40 82 52 C92 48 94 34 92 24Z" fill="#7d8793" />
        <path d="M86 28 C78 28 76 40 82 46" stroke="#a8b1bb" strokeWidth="2" fill="none" />{eye(102, 31, 2)}
      </g>
    ),
  }, n),
  giraffe: (n) => quad({
    b: [54, 36, 24, 11], bx: [36, 44], fx: [66, 74], top: 42, len: 31, w: 4.6, c: { coat: '#e3b350', belly: '#f1d594', leg: '#dfaa44', far: '#a97d27', hoof: '#4a3416' }, bib: [48, 28],
    over: <g clipPath="url(#rcG)"><clipPath id="rcG"><ellipse cx="54" cy="36" rx="24" ry="11" /></clipPath>{[[38, 32, 6], [48, 40, 7], [57, 31, 6], [66, 38, 6], [44, 26, 5], [74, 30, 5]].map(([x, y, r], i) => <path key={i} d={`M${x - r} ${y} l${r * 0.6} -${r} l${r * 1.1} ${r * 0.3} l${r * 0.5} ${r} l-${r * 0.8} ${r} l-${r} -${r * 0.4}Z`} fill="#8c5a24" />)}</g>,
    tail: <path className="tl" style={P(31, 32)} d="M31 32 C24 34 22 44 24 52 M24 52 l-2 6 M24 52 l3 5" stroke="#8c5a24" strokeWidth="2" fill="none" strokeLinecap="round" />,
    head: (
      <g className="hd" style={P(70, 32)}>
        <path d="M64 34 L74 -10 L86 -8 L80 38Z" fill="#e3b350" />
        <path d="M74 4 l5 -1 M76 16 l5 -1 M72 -4 l5 -1" stroke="#8c5a24" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M74 -10 L72 -20 M82 -12 L84 -22" stroke="#8c5a24" strokeWidth="2" strokeLinecap="round" /><circle cx="72" cy="-21" r="2" fill="#5a3a14" /><circle cx="84" cy="-23" r="2" fill="#5a3a14" />
        <path d="M72 -10 C74 -20 90 -22 98 -14 C101 -10 97 -6 92 -6 L80 -4Z" fill="#e8bb58" /><ellipse cx="96" cy="-9" rx="4" ry="3.2" fill="#f1d594" />
        <path className="ear" style={P(76, -14)} d="M74 -14 L68 -18 L74 -10Z" fill="#c8922c" />{eye(86, -13, 2)}
      </g>
    ),
  }, n),
  dog: (n) => quad({
    b: [58, 42, 30, 15], bx: [36, 45], fx: [76, 85], top: 48, len: 24, w: 6.5, c: { coat: '#d99a58', belly: '#f3e2c4', leg: '#cf8f4e', far: '#9c6a34', hoof: '#f3e2c4' }, bib: [50, 33],
    tail: <path className="tl" style={P(30, 38)} d="M30 40 C16 34 12 24 17 14 C23 22 30 28 36 34Z" fill="#cf8f4e" />,
    head: (
      <g className="hd" style={P(88, 34)}>
        <circle cx="96" cy="30" r="14" fill="#dca05f" /><path d="M104 30 C116 28 123 32 121 38 C119 42 108 42 102 40Z" fill="#f3e2c4" /><ellipse cx="121" cy="33" rx="3.4" ry="2.8" fill="#222" />
        <path className="ear" style={P(90, 20)} d="M86 17 C76 18 74 36 84 44 C90 38 93 26 91 17Z" fill="#8a4f25" />
        {eye(102, 26)}<path d="M108 40 Q112 46 116 41" stroke="#c0504d" strokeWidth="2" fill="none" strokeLinecap="round" />
        <rect x="86" y="38" width="16" height="4" rx="2" fill="var(--c)" />
      </g>
    ),
  }, n),
  fox: (n) => quad({
    b: [58, 42, 28, 12], bx: [38, 46], fx: [76, 84], top: 48, len: 24, w: 5, c: { coat: '#dd7a2c', belly: '#f6e9d8', leg: '#2d2420', far: '#1a1512', hoof: '#1a1512' }, bib: [50, 33],
    over: <path d="M80 34 C92 40 94 50 84 52 C78 50 76 42 80 34Z" fill="#f6e9d8" />,
    tail: <g className="tl" style={P(32, 40)}><path d="M32 44 C12 48 4 34 10 22 C16 16 26 24 36 34Z" fill="#dd7a2c" /><path d="M10 22 C6 28 6 36 10 40 C16 34 16 26 10 22Z" fill="#f6e9d8" /></g>,
    head: (
      <g className="hd" style={P(86, 36)}>
        <path className="ear" style={P(90, 22)} d="M88 26 L90 10 L99 22Z" fill="#2d2420" /><path d="M99 22 L106 10 L108 26Z" fill="#2d2420" />
        <path d="M84 36 C86 24 98 22 106 28 L122 38 C116 44 104 46 94 46 C88 46 84 42 84 36Z" fill="#e48230" />
        <path d="M96 40 C104 36 116 38 122 38 C116 44 104 47 96 46Z" fill="#f6e9d8" /><circle cx="122" cy="38" r="2.4" fill="#1a1512" />{eye(100, 32, 2.1)}
      </g>
    ),
  }, n),
  bear: (n) => quad({
    b: [56, 40, 31, 18], bx: [36, 47], fx: [74, 85], top: 48, len: 24, w: 10, c: { coat: '#f5f7fa', belly: '#e1e8f0', leg: '#eef2f7', far: '#c4cdd8', hoof: '#2a2f36' }, bib: [46, 30],
    tail: <circle className="tl" style={P(26, 38)} cx="26" cy="38" r="3.4" fill="#eef2f7" />,
    head: (
      <g className="hd" style={P(84, 36)}>
        <circle cx="96" cy="34" r="13" fill="#f5f7fa" /><path d="M102 32 C112 30 122 34 121 40 C119 45 108 45 100 43Z" fill="#eaf0f6" /><ellipse cx="120" cy="36" rx="3.4" ry="2.6" fill="#1c2026" />
        <circle className="ear" style={P(92, 22)} cx="92" cy="22" r="4" fill="#dfe6ee" />{eye(104, 29, 2)}<path d="M108 43 q5 3 9 -1" stroke="#1c2026" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </g>
    ),
  }, n),
  rabbit: (n) => (
    <>
      {leg(86, 56, 18, 4.6, '#c9c3b8', 'a', null, 0)}{leg(52, 54, 20, 7, '#cfc9be', 'b', '#bdb6aa', 1)}
      <path className="tl" style={P(30, 46)} d="M30 46 m-7 0 a7 7 0 1 0 14 0 a7 7 0 1 0 -14 0" fill="#fff" />
      <ellipse cx="56" cy="47" rx="29" ry="17" fill="#f1ece3" /><ellipse cx="44" cy="52" rx="14" ry="12" fill="#e6e0d5" /><ellipse cx="62" cy="58" rx="22" ry="7" fill="#fbf8f2" />
      {leg(40, 56, 18, 8, '#f1ece3', 'a', '#d8d0c2', 2)}{leg(80, 56, 18, 5, '#f1ece3', 'b', '#d8d0c2', 3)}
      <g className="hd" style={P(88, 40)}>
        <ellipse className="ear" style={P(92, 26)} cx="90" cy="10" rx="5" ry="17" fill="#f1ece3" transform="rotate(-8 90 26)" /><ellipse cx="90" cy="11" rx="2.4" ry="12" fill="#efb7bd" transform="rotate(-8 90 26)" />
        <ellipse className="ear" style={P(100, 28)} cx="102" cy="12" rx="5" ry="16" fill="#e6e0d5" transform="rotate(14 100 28)" />
        <circle cx="98" cy="40" r="14" fill="#f8f4ec" />{eye(103, 36, 2.4)}<ellipse cx="111" cy="42" rx="2.6" ry="2" fill="#e08a96" /><path d="M108 44 h8 M108 46 l8 3" stroke="#aaa" strokeWidth=".9" />
      </g>
      <Bib x={48} y={40} n={n} w={13} h={12} />
    </>
  ),
  pig: (n) => quad({
    b: [60, 46, 31, 18], bx: [40, 49], fx: [76, 85], top: 54, len: 18, w: 7.5, c: { coat: '#f2aab6', belly: '#f8c6cf', leg: '#ea9aa8', far: '#c9788a', hoof: '#a85a6b' }, bib: [52, 37],
    tail: <path className="tl" style={P(30, 42)} d="M30 42 C20 38 22 30 28 32 C34 34 26 40 24 34" stroke="#d9808f" strokeWidth="3" fill="none" strokeLinecap="round" />,
    head: (
      <g className="hd" style={P(88, 42)}>
        <circle cx="96" cy="40" r="15" fill="#f4b0bc" /><path className="ear" style={P(90, 27)} d="M86 30 L88 14 L99 25Z" fill="#e58b9b" />
        <ellipse cx="110" cy="44" rx="8" ry="7" fill="#e58b9b" /><circle cx="107" cy="44" r="1.7" fill="#8a3a4c" /><circle cx="113" cy="44" r="1.7" fill="#8a3a4c" />{eye(100, 35)}
      </g>
    ),
  }, n),
  duck: (n) => (
    <>
      <g className="lg a" style={P(56, 58)}><path d="M56 58 v13 M56 71 h-5 M56 71 h5 M56 71 l5 1" stroke="#f08a1c" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <g className="lg b" style={P(70, 58)}><path d="M70 58 v13 M70 71 h-5 M70 71 h5 M70 71 l5 1" stroke="#c9690f" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <path className="tl" style={P(34, 46)} d="M36 52 C26 48 18 40 14 32 C26 34 38 38 42 44Z" fill="#f2c218" />
      <ellipse cx="62" cy="48" rx="28" ry="17" fill="#f7d33a" /><ellipse cx="64" cy="56" rx="20" ry="8" fill="#fbe58a" />
      <path className="wing" style={P(52, 44)} d="M40 42 C54 32 72 42 72 54 C58 62 42 54 40 42Z" fill="#e8b820" /><path d="M46 46 C56 42 64 46 66 52" stroke="#fff" strokeOpacity=".4" strokeWidth="2" fill="none" />
      <g className="hd" style={P(86, 38)}>
        <path d="M80 42 C78 22 90 10 102 12 C113 14 113 30 105 37 C100 41 90 46 80 42Z" fill="#f7d33a" />
        <path d="M105 20 C118 20 126 24 123 29 C119 31 110 31 103 29Z" fill="#f08a1c" /><path d="M105 25 H122" stroke="#c9690f" strokeWidth="1.2" />{eye(100, 19, 2.2)}
      </g>
      <Bib x={50} y={42} n={n} />
    </>
  ),
  frog: (n) => (
    <>
      <g className="lg a" style={P(44, 58)}><path d="M44 58 L30 70 L48 72" stroke="#3f9c43" strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <g className="lg b" style={P(86, 60)}><path d="M86 60 L98 71 L110 72" stroke="#3a8c3e" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <ellipse cx="64" cy="52" rx="32" ry="20" fill="#5bbd55" /><ellipse cx="66" cy="62" rx="22" ry="9" fill="#d6ecae" />
      <path d="M40 46 C52 36 74 36 88 44" stroke="#fff" strokeOpacity=".3" strokeWidth="3" fill="none" strokeLinecap="round" />
      {[[52, 46, 3], [70, 42, 2.4], [60, 54, 2]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#3f9c43" />)}
      <g className="hd" style={P(90, 42)}>
        <circle cx="88" cy="30" r="9.5" fill="#5bbd55" /><circle cx="104" cy="32" r="9.5" fill="#5bbd55" />{eye(88, 29, 5)}{eye(104, 31, 5)}
        <path d="M78 48 Q100 58 120 46" stroke="#2f7d32" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      </g>
      <Bib x={52} y={50} n={n} w={13} h={12} />
    </>
  ),
  turtle: (n) => (
    <>
      {leg(40, 54, 17, 9, '#6f9a3c', 'b', null, 0)}{leg(74, 54, 17, 9, '#6f9a3c', 'a', null, 1)}
      <path className="tl" style={P(28, 54)} d="M30 54 L15 58 L30 60Z" fill="#7aa843" />
      <path d="M24 58 C22 24 50 10 68 12 C94 14 102 38 100 58Z" fill="#5d8230" stroke="#43601f" strokeWidth="2" />
      <path d="M44 20 L56 18 L62 30 L50 36 L40 30Z M66 20 L80 26 L78 40 L64 40 L62 30Z M30 40 L40 30 L50 36 L48 54 L30 56Z M50 36 L64 40 L66 56 L48 56Z M78 40 L92 38 L96 56 L80 56Z" fill="#82ab4f" stroke="#43601f" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M40 24 C50 16 66 16 76 22" stroke="#fff" strokeOpacity=".3" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M24 58 H102" stroke="#e7d9a8" strokeWidth="5" strokeLinecap="round" />
      {leg(52, 54, 17, 9, '#86b34a', 'a', null, 2)}{leg(86, 54, 17, 9, '#86b34a', 'b', null, 3)}
      <g className="hd" style={P(98, 48)}>
        <path d="M96 54 C94 36 104 30 113 34 C122 38 120 52 111 56Z" fill="#8ab94e" />{eye(112, 40, 2.4)}<path d="M110 49 q5 3 9 -1" stroke="#43601f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </g>
      <Bib x={56} y={44} n={n} w={13} h={12} />
    </>
  ),
  snail: (n) => (
    <>
      <path d="M16 72 C14 64 22 60 40 60 L94 60 C106 60 112 54 110 40 C110 36 115 34 117 39 C121 52 115 72 96 73 L24 73 C18 73 16 72 16 72Z" fill="#d2c08f" />
      <path d="M18 72 H100" stroke="#a8966a" strokeWidth="2" opacity=".5" /><path d="M96 60 C106 60 112 54 111 44" stroke="#fff" strokeOpacity=".35" strokeWidth="2" fill="none" />
      <g className="hd" style={P(108, 42)}>
        <path d="M108 42 L103 22 M115 42 L121 24" stroke="#d2c08f" strokeWidth="3" strokeLinecap="round" /><circle cx="103" cy="21" r="3.2" fill="#d2c08f" /><circle cx="121" cy="23" r="3.2" fill="#d2c08f" />{eye(113, 46, 2.2)}
      </g>
      <g className="tl" style={P(58, 52)}>
        <circle cx="58" cy="38" r="27" fill="#c9783c" stroke="#8a4f2b" strokeWidth="2" /><circle cx="52" cy="30" r="12" fill="#fff" fillOpacity=".12" />
        <path d="M58 38 a4 4 0 1 1 6 3 a9 9 0 1 1 -12 -8 a15 15 0 1 1 14 22" fill="none" stroke="#8a4f2b" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <Bib x={74} y={56} n={n} w={14} h={12} />
    </>
  ),
  penguin: (n) => (
    <>
      <g className="lg a" style={P(54, 66)}><ellipse cx="56" cy="71" rx="8" ry="3.2" fill="#f08a1c" /></g><g className="lg b" style={P(72, 66)}><ellipse cx="76" cy="71" rx="8" ry="3.2" fill="#d9760f" /></g>
      <path className="tl" style={P(40, 62)} d="M42 64 L30 70 L46 68Z" fill="#1d2430" />
      <path d="M44 66 C38 40 48 14 66 14 C84 14 92 40 84 66 C76 72 54 72 44 66Z" fill="#1d2430" />
      <path d="M52 66 C48 44 56 24 68 24 C80 24 84 44 78 66 C72 70 58 70 52 66Z" fill="#f6f8fb" />
      <path className="wing" style={P(48, 36)} d="M46 32 C34 40 32 56 38 62 C46 56 50 44 50 34Z" fill="#2a3340" />
      <g className="hd" style={P(66, 22)}>
        <circle cx="68" cy="16" r="11" fill="#1d2430" /><path d="M72 12 C78 12 84 16 82 24 C76 24 70 22 68 20Z" fill="#f6f8fb" />
        <path d="M76 17 L92 21 L76 24Z" fill="#f08a1c" />{eye(74, 14, 2)}<path d="M64 8 C66 4 70 4 72 6" stroke="#f2c218" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
      <Bib x={58} y={40} n={n} w={13} h={12} />
    </>
  ),
  seal: (n) => (
    <>
      <path className="tl" style={P(26, 58)} d="M28 58 L10 52 L12 66 L28 64Z" fill="#7a8794" />
      <path d="M26 62 C26 40 50 36 74 38 C96 40 108 44 112 52 C114 60 100 70 80 72 C56 74 28 72 26 62Z" fill="#8a97a4" />
      <path d="M32 64 C44 70 74 72 98 66 C86 74 50 76 32 66Z" fill="#c5ced8" />
      <path d="M40 46 C56 40 80 42 96 48" stroke="#fff" strokeOpacity=".3" strokeWidth="3" fill="none" strokeLinecap="round" />
      {[[48, 52], [60, 56], [74, 50], [84, 58]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="#5d6a77" />)}
      <path className="lg a" style={P(80, 62)} d="M78 62 C88 66 94 74 86 76 C80 74 76 68 78 62Z" fill="#6b7886" />
      <g className="hd" style={P(98, 52)}>
        <circle cx="106" cy="44" r="12" fill="#97a4b1" /><ellipse cx="116" cy="48" rx="6" ry="4.6" fill="#b4c0cb" /><circle cx="120" cy="46" r="2.2" fill="#1c2026" />{eye(108, 40, 2.2)}
        <path d="M112 50 h9 M112 52 l9 3" stroke="#fff" strokeWidth=".9" />
      </g>
      <Bib x={52} y={42} n={n} w={13} h={12} />
    </>
  ),
}

export default function AnimalArt({ id, n }) {
  const draw = ART[id] || ART.turtle
  return (
    <svg className={`rk-art ${id}`} viewBox="0 0 124 80" aria-hidden="true" focusable="false" overflow="visible">
      <ellipse cx="62" cy="76" rx="44" ry="3.4" fill="#000" opacity=".28" />
      {draw(n)}
    </svg>
  )
}
