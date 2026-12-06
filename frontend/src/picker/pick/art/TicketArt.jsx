// Ticket art (Spotlight tiles): a theatre ticket with notched sides, a perforation line and a star on the stub. The colours come from --tk-a (paper) and --tk-edge (outline) on the tile.
export default function TicketArt() {
  return (
    <svg className="rk-tk-art" viewBox="0 0 52 32" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs><linearGradient id="tkSheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient></defs>
      <path className="rk-tk-body" d="M4 1H48a3 3 0 0 1 3 3V12.5a3.5 3.5 0 0 0 0 7V28a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V19.5a3.5 3.5 0 0 0 0-7V4a3 3 0 0 1 3-3Z" />
      <path d="M4 1H48a3 3 0 0 1 3 3V12.5a3.5 3.5 0 0 0 0 7V28a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V19.5a3.5 3.5 0 0 0 0-7V4a3 3 0 0 1 3-3Z" fill="url(#tkSheen)" />
      <path className="rk-tk-edge" d="M4 1H48a3 3 0 0 1 3 3V12.5a3.5 3.5 0 0 0 0 7V28a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V19.5a3.5 3.5 0 0 0 0-7V4a3 3 0 0 1 3-3Z" fill="none" strokeWidth="1.2" />
      <path d="M41 4V28" stroke="#fff3c4" strokeOpacity=".55" strokeWidth=".8" strokeDasharray="1.6 1.8" />
      <path d="M46.2 12.2l1.1 2.4 2.6.3-1.9 1.8.5 2.6-2.3-1.3-2.3 1.3.5-2.6-1.9-1.8 2.6-.3Z" fill="#fff3c4" fillOpacity=".7" />
      <path d="M5 3H46" stroke="#fff" strokeOpacity=".35" strokeWidth=".8" strokeLinecap="round" />
    </svg>
  )
}
