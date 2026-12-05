// lively L5: the welcome line under the sign-in card. A fixed list of product lines (no names, no counts, no school data):
// the sign-in page runs before sign-in, so it may only use the language, the theme and the computer's clock.
// The English text is the key; the Filipino line is in lib/lang.js and a test checks that every one has it.
export const WELCOME = [
  'Type your key once. Katuwang does the rest.',
  'Your partner in making teaching work easier.',
  'Print the sheet, scan the answers, see the scores.',
  'Everything stays on this computer.',
  'One test, many sets: A, B, C and D.',
  'Item analysis and MPS, ready when the checking is done.',
]
export const WELCOME_EVERY_MIN = 3   // the line changes every 3 minutes, on the stage's own minute tick (no timer of its own)

// Which line for this moment: fixed by the clock, so a test always gets the same answer and two windows agree.
export const welcomeIndex = (date) => Math.floor(Math.floor(date.getTime() / 60000) / WELCOME_EVERY_MIN) % WELCOME.length
export const welcomeLine = (date) => WELCOME[welcomeIndex(date)]
