// Claw machine art (plan "skins", S3): cabinet with neon strips and a prize bed, a jointed claw hub, a joystick with buttons that tilts with the claw.
// Gradient ids start with "cl".
export function CabinetArt() {
  return (
    <svg className="rk-claw-art" viewBox="0 0 520 360" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="clWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1D4376" /><stop offset=".6" stopColor="#12294a" /><stop offset="1" stopColor="#0A1A30" /></linearGradient>
        <linearGradient id="clNeonA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#38b6c9" stopOpacity="0" /><stop offset=".5" stopColor="#7fe3f0" /><stop offset="1" stopColor="#38b6c9" stopOpacity="0" /></linearGradient>
        <linearGradient id="clNeonB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d94f7c" stopOpacity="0" /><stop offset=".5" stopColor="#ff8fb0" /><stop offset="1" stopColor="#d94f7c" stopOpacity="0" /></linearGradient>
        <linearGradient id="clBed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2c4a78" /><stop offset="1" stopColor="#0c1c36" /></linearGradient>
        <pattern id="clStars" width="26" height="26" patternUnits="userSpaceOnUse"><rect x="4" y="5" width="2" height="2" fill="#F3DFB5" opacity=".35" /><rect x="17" y="16" width="2" height="2" fill="#8FB8F0" opacity=".35" /></pattern>
      </defs>
      <rect width="520" height="360" fill="url(#clWall)" />
      <rect width="520" height="360" fill="url(#clStars)" />
      <rect x="5" y="30" width="5" height="250" rx="2.500" fill="url(#clNeonA)" className="cl-neon" />
      <rect x="510" y="30" width="5" height="250" rx="2.500" fill="url(#clNeonB)" className="cl-neon n2" />
      <path d="M0 0H520V34Q260 52 0 34Z" fill="#0A1A30" opacity=".6" />
      <path d="M0 292Q260 270 520 292V360H0Z" fill="url(#clBed)" />
      <path d="M0 292Q260 270 520 292" fill="none" stroke="#8FB8F0" strokeWidth="1.500" opacity=".35" />
      {[60, 150, 240, 330, 420].map((x) => <path key={x} d={`M${x} 304L${x + 16} 360`} stroke="#8FB8F0" strokeWidth="1" opacity=".12" />)}
    </svg>
  )
}

export function ClawHub() {
  return (
    <svg className="rk-hub" viewBox="0 0 64 32" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="clHub" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".35" stopColor="#c3cfdf" /><stop offset="1" stopColor="#56657b" /></linearGradient>
        <radialGradient id="clBolt" cx="35%" cy="30%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#6c7b92" /></radialGradient>
      </defs>
      <rect x="22" y="0" width="20" height="7" rx="2.500" fill="#56657b" />
      <rect x="12" y="4" width="40" height="19" rx="9.500" fill="url(#clHub)" stroke="#44546b" strokeWidth="1" />
      <rect x="17" y="7" width="30" height="3" rx="1.500" fill="#fff" opacity=".6" />
      {[19, 32, 45].map((x) => <circle key={x} cx={x} cy="17" r="2" fill="url(#clBolt)" stroke="#44546b" strokeWidth=".6" />)}
      <rect x="26" y="21" width="12" height="7" rx="3" fill="#56657b" />
    </svg>
  )
}

export function Joystick() {
  return (
    <svg className="rk-joy" viewBox="0 0 90 70" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="clBall" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#ffd0d8" /><stop offset=".4" stopColor="#d94f5c" /><stop offset="1" stopColor="#7a1f2c" /></radialGradient>
        <radialGradient id="clBtnY" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#fff3c4" /><stop offset=".5" stopColor="#e6b422" /><stop offset="1" stopColor="#8c6b1a" /></radialGradient>
        <radialGradient id="clBtnB" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#d0e6ff" /><stop offset=".5" stopColor="#4682DC" /><stop offset="1" stopColor="#1d3f78" /></radialGradient>
        <linearGradient id="clDeck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a5a8c" /><stop offset="1" stopColor="#0c1c36" /></linearGradient>
      </defs>
      <path d="M2 38Q45 28 88 38V68H2Z" fill="url(#clDeck)" stroke="#B08D57" strokeWidth="1.500" />
      <ellipse cx="30" cy="48" rx="14" ry="5" fill="#050d18" />
      <g className="cl-stick"><rect x="28" y="20" width="4" height="30" rx="2" fill="#aebbd0" /><circle cx="30" cy="16" r="10" fill="url(#clBall)" /><ellipse cx="26.500" cy="12" rx="3.500" ry="2.200" fill="#fff" opacity=".7" /></g>
      <g className="cl-press"><ellipse cx="62" cy="53" rx="8" ry="4" fill="#050d18" /><circle cx="62" cy="49" r="7" fill="url(#clBtnY)" /><ellipse cx="60" cy="46.500" rx="3" ry="1.800" fill="#fff" opacity=".6" /></g>
      <circle cx="78" cy="52" r="5.500" fill="url(#clBtnB)" /><ellipse cx="76.500" cy="50" rx="2" ry="1.200" fill="#fff" opacity=".6" />
    </svg>
  )
}
