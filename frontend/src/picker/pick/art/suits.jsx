// Playing-card suits as small SVG shapes (24 x 24 box). Used by the card art and the table scene (plan "skins", S2).
export const SUITS = ['spade', 'heart', 'club', 'diamond']
export const SUIT_RED = { heart: true, diamond: true }
export function Suit({ s, x = 0, y = 0, size = 24, fill = 'currentColor', opacity, rot = 0 }) {
  const k = size / 24
  const t = `translate(${x} ${y}) scale(${k})${rot ? ` rotate(${rot} 12 12)` : ''}`
  return (
    <g transform={t} fill={fill} opacity={opacity}>
      {s === 'heart' && <path d="M12 21.5C5 15.6 2 11.6 2 8 2 5 4.3 2.8 7 2.8c2 0 4 1.1 5 3 1-1.9 3-3 5-3 2.7 0 5 2.2 5 5.2 0 3.6-3 7.6-10 13.5z" />}
      {s === 'diamond' && <path d="M12 1.5 21 12l-9 10.5L3 12z" />}
      {s === 'spade' && <path d="M12 1.5S3 9 3 14c0 3 2.5 5 5 5 1.6 0 2.8-.7 3.4-1.8-.2 2.4-1.2 3.8-2.9 5.3h7c-1.7-1.5-2.7-2.9-2.9-5.3.6 1.1 1.8 1.8 3.4 1.8 2.5 0 5-2 5-5 0-5-9-12.5-9-12.5z" />}
      {s === 'club' && <g><circle cx="12" cy="7" r="4.7" /><circle cx="6.5" cy="14.3" r="4.7" /><circle cx="17.5" cy="14.3" r="4.7" /><path d="M12 11c0 5.5-1 8.5-3.5 11.5h7C13 19.5 12 16.5 12 11z" /></g>}
    </g>
  )
}
