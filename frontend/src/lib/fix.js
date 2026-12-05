// s19: which bubble did the teacher tap? Bubbles are in mm on the straightened sheet (already moved by the sheet's shift).
// Gives the nearest bubble if the tap is within `reach` times its radius (so a tap between rows does nothing), else null.
export function nearestBubble(bubbles, x, y, reach = 1.9) {
  let best = null, bestD = Infinity
  for (const b of bubbles) {
    const d = Math.hypot(b.x - x, b.y - y)
    if (d < bestD) { best = b; bestD = d }
  }
  return best && bestD <= best.r * reach ? best : null
}
