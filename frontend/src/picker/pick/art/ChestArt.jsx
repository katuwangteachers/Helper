// Treasure chest art (plan "skins", S4): the lid straps are the body straps continued (same x, same 16 width), clipped to the dome. Wood planks with grain, iron bands with rivets, a curved lid, a coin heap that shows when the lid opens.
const PLANKS = [0, 1, 2, 3]
const GRAIN = (n) => (Math.imul(n + 17, 2654435761) >>> 0) % 100
export function BoxArt() {
  return (
    <svg className="rk-box-art" viewBox="0 0 150 90" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="chWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a5a30" /><stop offset="1" stopColor="#4a2d16" /></linearGradient>
        <linearGradient id="chIron" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#2a3446" /><stop offset=".4" stopColor="#7b8aa3" /><stop offset="1" stopColor="#222a38" /></linearGradient>
        <radialGradient id="chRivet" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset=".6" stopColor="#9fb0c5" /><stop offset="1" stopColor="#3f4b60" /></radialGradient>
      </defs>
      <rect x="1" y="1" width="148" height="88" rx="7" fill="url(#chWood)" stroke="#1d1008" strokeWidth="2" />
      {PLANKS.map((i) => <line key={i} x1="2" y1={22 * (i + 1)} x2="148" y2={22 * (i + 1)} stroke="#1d1008" strokeWidth="1.4" opacity=".7" />)}
      {PLANKS.map((i) => <path key={`g${i}`} d={`M${8 + GRAIN(i)} ${8 + i * 22}q20 3 40 0t40 1`} fill="none" stroke="#2d1a0b" strokeWidth=".8" opacity=".5" />)}
      {[16, 118].map((x) => <g key={x}><rect x={x} y="1" width="16" height="88" fill="url(#chIron)" stroke="#12161f" strokeWidth="1" />{[10, 38, 66, 82].map((y) => <circle key={y} cx={x + 8} cy={y} r="2.2" fill="url(#chRivet)" stroke="#12161f" strokeWidth=".4" />)}</g>)}
      <rect x="2" y="2" width="146" height="4" rx="2" fill="#fff" opacity=".12" />
    </svg>
  )
}
export function LidArt() {
  return (
    <svg className="rk-lid-art" viewBox="0 0 154 56" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs><clipPath id="chLidClip"><path d="M2 54Q2 2 77 2Q152 2 152 54Z" /></clipPath></defs>
      <path d="M2 54Q2 2 77 2Q152 2 152 54Z" fill="url(#chWood)" stroke="#1d1008" strokeWidth="2" />
      <path d="M12 40Q40 12 77 12" fill="none" stroke="#2d1a0b" strokeWidth=".9" opacity=".55" /><path d="M142 40Q114 12 77 12" fill="none" stroke="#2d1a0b" strokeWidth=".9" opacity=".55" />
      {[18, 120].map((x) => <rect key={x} x={x} y="0" width="16" height="54" fill="url(#chIron)" stroke="#12161f" strokeWidth="1" clipPath="url(#chLidClip)" />)}
      <path d="M2 54Q2 2 77 2Q152 2 152 54Z" fill="none" stroke="#1d1008" strokeWidth="2" />
      {[[26, 40], [26, 24], [128, 40], [128, 24]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="url(#chRivet)" stroke="#12161f" strokeWidth=".4" />)}
      <path d="M10 30Q22 10 60 6" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
export function HeapArt() {
  return (
    <svg className="rk-heap-art" viewBox="0 0 150 30" aria-hidden="true" focusable="false">
      <defs><radialGradient id="chCoin" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#fff3c4" /><stop offset=".6" stopColor="#d9b25a" /><stop offset="1" stopColor="#8c6b3e" /></radialGradient></defs>
      <path d="M8 30Q20 8 75 6Q130 8 142 30Z" fill="#8c6b3e" />
      {Array.from({ length: 22 }, (_, i) => { const x = 14 + (i % 11) * 11.4 + (i > 10 ? 5 : 0); const y = i > 10 ? 15 : 22; return <ellipse key={i} cx={x} cy={y - Math.sin((x / 150) * Math.PI) * 4} rx="6" ry="3.6" fill="url(#chCoin)" stroke="#6F5430" strokeWidth=".6" /> })}
      {[40, 75, 108].map((x) => <ellipse key={x} cx={x} cy="7" rx="6" ry="3.6" fill="url(#chCoin)" stroke="#6F5430" strokeWidth=".6" />)}
    </svg>
  )
}
export function LockArt() {
  // 36 x 44 units (0.1em per unit): a steel shackle that goes down into a bevelled brass body with a keyhole plate. The shackle (.rk-shackle) lifts open when the chest is picked.
  return (
    <svg className="rk-lock-art" viewBox="0 0 36 44" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="lkSteel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5a6880" /><stop offset=".35" stopColor="#e3ebf7" /><stop offset=".7" stopColor="#8c9bb3" /><stop offset="1" stopColor="#44516a" /></linearGradient>
        <linearGradient id="lkBrass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3c4" /><stop offset=".5" stopColor="#d9b25a" /><stop offset="1" stopColor="#8c6b3e" /></linearGradient>
      </defs>
      <g className="rk-shackle">
        <path d="M9 22V12a9 9 0 0 1 18 0V22" fill="none" stroke="#12161f" strokeWidth="7" />
        <path d="M9 22V12a9 9 0 0 1 18 0V22" fill="none" stroke="url(#lkSteel)" strokeWidth="4.6" />
        <path d="M7.6 20V12a10.4 10.4 0 0 1 8-10" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1" strokeLinecap="round" />
      </g>
      <rect x="2" y="16" width="32" height="27" rx="5" fill="url(#lkBrass)" stroke="#5a4222" strokeWidth="1.4" />
      <rect x="5" y="19" width="26" height="21" rx="3" fill="#8c6b3e" fillOpacity=".22" stroke="#fff3c4" strokeOpacity=".55" strokeWidth=".8" />
      {[[7.5, 22], [28.5, 22], [7.5, 37], [28.5, 37]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.1" fill="#6F5430" />)}
      <circle cx="18" cy="27.5" r="3.6" fill="#1d1008" />
      <path d="M16.2 29.5h3.6l1.2 9h-6z" fill="#1d1008" />
      <path d="M4 20Q4 17.6 8 17.4H20Q10 18.6 6 24Z" fill="#fff" opacity=".4" />
    </svg>
  )
}
