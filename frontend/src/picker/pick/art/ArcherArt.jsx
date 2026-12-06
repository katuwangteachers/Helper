// Archer for the Balloon pop skin (plan "skins", S4b): a hooded archer drawn in SVG, and a bow arm that turns toward the balloon it aims at.
// Both are drawn in em units (1 unit = 1 em) so the CSS can place them. The bow group turns around the shoulder; arrows are CSS shapes (see recitation.css).
export function ArcherArt() {
  return (
    <svg className="rk-archer-art" viewBox="0 0 12 13" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="arTunic" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#276b3f" /><stop offset=".5" stopColor="#3f9a5d" /><stop offset="1" stopColor="#1f5733" /></linearGradient>
      </defs>
      <ellipse cx="6" cy="12.5" rx="3.8" ry="0.5" fill="#000" opacity=".35" />
      <g transform="rotate(16 8.8 7)">
        <rect x="8.1" y="3.8" width="1.6" height="5.2" rx=".45" fill="#8a5a2e" stroke="#3a2210" strokeWidth=".12" />
        {[8.5, 8.9, 9.3].map((x) => <g key={x}><line x1={x} y1="3.8" x2={x} y2="2.5" stroke="#e8d9b0" strokeWidth=".14" /><path d={`M${x - 0.28} 2.7L${x} 1.9L${x + 0.28} 2.7Z`} fill="#c0392b" /></g>)}
      </g>
      <rect x="4.55" y="9.4" width="1.3" height="2.8" rx=".4" fill="#4a2f18" /><rect x="6.15" y="9.4" width="1.3" height="2.8" rx=".4" fill="#4a2f18" />
      <ellipse cx="5.1" cy="12.25" rx=".95" ry=".45" fill="#2a190c" /><ellipse cx="6.9" cy="12.25" rx=".95" ry=".45" fill="#2a190c" />
      <path d="M3.5 5.5Q6 4.6 8.5 5.5L9.2 10.2H2.8Z" fill="url(#arTunic)" stroke="#143d24" strokeWidth=".15" />
      <rect x="3" y="7.7" width="6" height=".55" fill="#B08D57" /><rect x="5.65" y="7.6" width=".7" height=".75" rx=".1" fill="#F3DFB5" stroke="#6F5430" strokeWidth=".08" />
      <path d="M3.6 5.6Q6 6.4 8.4 5.6L8.2 6.2Q6 6.9 3.8 6.2Z" fill="#F3DFB5" opacity=".8" />
      <circle cx="6" cy="3.7" r="1.35" fill="#f1c9a0" stroke="#7a5a3a" strokeWidth=".1" />
      <circle cx="5.45" cy="3.75" r=".13" fill="#1d1008" /><circle cx="6.55" cy="3.75" r=".13" fill="#1d1008" />
      <path d="M5.5 4.3Q6 4.75 6.5 4.3" fill="none" stroke="#8a4a3a" strokeWidth=".12" strokeLinecap="round" />
      <path d="M4.5 3.6Q4.5 1.2 6.3 1.1Q8 1.25 7.7 3.5Q6.3 2.5 4.5 3.6Z" fill="#2f7d4b" stroke="#143d24" strokeWidth=".12" />
      <path d="M7.4 1.5Q8.8 0.2 9.6 0.6Q8.9 1.6 7.5 1.9Z" fill="#c0392b" stroke="#7a1d12" strokeWidth=".08" />
    </svg>
  )
}
export function BowArt() {
  return (
    <svg className="rk-bow-art" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M6 9L6 3.8" stroke="#2f7d4b" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M2.7 3.6Q6 -1.6 9.3 3.6" fill="none" stroke="#6b3f1c" strokeWidth=".55" strokeLinecap="round" />
      <path d="M3 3.2Q6 -1 9 3.2" fill="none" stroke="#c48a4a" strokeWidth=".14" strokeLinecap="round" />
      <circle cx="6" cy="3.6" r=".62" fill="#f1c9a0" stroke="#7a5a3a" strokeWidth=".08" />
      <line className="rk-bs-rest" x1="2.7" y1="3.6" x2="9.3" y2="3.6" stroke="#F3DFB5" strokeWidth=".1" />
      <g className="rk-bs-draw">
        <path d="M2.7 3.6L6 6.2L9.3 3.6" fill="none" stroke="#F3DFB5" strokeWidth=".1" />
        <line x1="6" y1="6.4" x2="6" y2="-0.2" stroke="#d9c08a" strokeWidth=".16" />
        <path d="M5.7 0.3L6 -0.7L6.3 0.3Z" fill="#cfd8e6" /><path d="M5.7 6.4L6 5.6L6.3 6.4Z" fill="#c0392b" />
      </g>
    </svg>
  )
}
