// avatar A1: the pure data behind Dong, the Katuwang clock companion (no React, no database). Tested in test/dong.test.js.
// Dong is the BrandLogo emblem (same 120x120 drawing, colours and ticks) with a face, two arms and two feet.
// Moods say which face and which arm poses to draw. Motion comes later (A2); nothing here moves.

export const VIEW = { x: -32, y: -8, w: 196, h: 148 }   // the emblem sits at 0..120; arms and feet need the extra room
export const SIZES = { sm: 96, md: 128, lg: 160 }       // width in px; the height follows VIEW
export const sizePx = (s) => (typeof s === 'number' && s >= 48 ? Math.round(s) : SIZES[s] || SIZES.md)
export const heightPx = (w) => Math.round((w * VIEW.h) / VIEW.w)

export const SLATE = '#1E262C'
export const CHEEK = '#E5806C'

// Clock bezel ticks: same rule as BrandLogo (12 ticks, the 12, 3, 6 and 9 are longer).
export const pt = (deg, r) => `${(60 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(60 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`
export const TICKS = Array.from({ length: 12 }, (_, i) => { const big = i % 3 === 0; return `M${pt(i * 30, big ? 48.6 : 49.4)}L${pt(i * 30, big ? 52.4 : 51.6)}` }).join('')

// K2 as clock hands, same two paths as BrandLogo. Dong wears it small on the belly.
export const LETTERS = ['M30 38V82M30 60L51 40M30 60L53 82', 'M64 47L70 41H82L88 47V54L64 81H90']

// Arm poses: the arm path and where the white glove sits (x, y).
export const ARMS = {
  left: {
    rest: { d: 'M8 68 Q-5 76 -3 90', x: -3, y: 92 },
    point: { d: 'M8 66 Q-8 62 -20 64', x: -23, y: 64 },   // toward the speech bubble on its left
    up: { d: 'M8 68 Q-8 56 -6 36', x: -6, y: 31 },
  },
  right: {
    rest: { d: 'M112 68 Q125 76 123 90', x: 123, y: 92 },
    wave: { d: 'M112 68 Q130 62 128 40', x: 128, y: 36 },
    up: { d: 'M112 68 Q128 56 126 36', x: 126, y: 31 },
  },
}

export const EYES = ['open', 'happy', 'closed']
export const MOUTHS = {
  smile: 'M51 54 Q60 63 69 54',
  big: 'M49 52 Q60 69 71 52',
  focus: 'M53 56 Q60 60 67 56',
  worry: 'M52 60 Q60 54 68 60',
  sleepy: 'M55 57 Q60 59 65 57',
}

// look: where the pupils face (A2 moves it; here it is fixed). sheet: holds a small answer sheet (the stamp comes in A6).
export const MOODS = {
  hello: { eyes: 'open', mouth: 'smile', left: 'rest', right: 'wave', look: [0, 0], brows: false, sheet: false },
  point: { eyes: 'open', mouth: 'smile', left: 'point', right: 'rest', look: [-2, 0], brows: false, sheet: false },
  happy: { eyes: 'happy', mouth: 'big', left: 'up', right: 'up', look: [0, 0], brows: false, sheet: false },
  busy: { eyes: 'open', mouth: 'focus', left: 'rest', right: 'wave', look: [2.2, 2], brows: false, sheet: true },
  worry: { eyes: 'open', mouth: 'worry', left: 'rest', right: 'rest', look: [0, 0], brows: true, sheet: false },
  sleepy: { eyes: 'closed', mouth: 'sleepy', left: 'rest', right: 'rest', look: [0, 0], brows: false, sheet: false },
}
export const MOOD_NAMES = Object.keys(MOODS)
export const cleanMood = (v) => (MOODS[v] ? v : 'hello')
