// Balloon art (Balloon pop): a glossy balloon with a knot and a curly string, drawn in SVG. The colour comes from --c on the parent.
// The body is 80 x 96 units (0.1em per unit), so the balloon is 8em wide and 9.6em tall, the string hangs another 3.4em below it.
export default function BalloonArt() {
  return (
    <svg className="rk-bln-art" viewBox="0 0 80 130" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="blShade" cx="34%" cy="28%" r="85%">
          <stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#0a1a30" stopOpacity=".42" />
        </radialGradient>
      </defs>
      <path className="rk-bln-str" d="M40 101q-7 7 0 13t0 14" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M40 2C66 2 78 24 78 46C78 72 58 91 44 95L47 101H33L36 95C22 91 2 72 2 46C2 24 14 2 40 2Z" style={{ fill: 'var(--c)' }} stroke="#0a1a30" strokeOpacity=".35" strokeWidth="1" />
      <path d="M40 2C66 2 78 24 78 46C78 72 58 91 44 95L47 101H33L36 95C22 91 2 72 2 46C2 24 14 2 40 2Z" fill="url(#blShade)" />
      <ellipse cx="23" cy="27" rx="7" ry="15" transform="rotate(24 23 27)" fill="#fff" opacity=".5" />
      <circle cx="31" cy="11" r="2.6" fill="#fff" opacity=".7" />
    </svg>
  )
}
