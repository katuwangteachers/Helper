// avatar A5: what Dong remembers on this computer: the mode, and what was put off for today. Tested in test/dongQueue.test.js.
import { readPref, writePref } from './auth.js'
import { cleanMode } from './dongQueue.js'

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// only today's entries matter: older ones are dropped on reading
export const cleanHidden = (text, today) => {
  try { return Object.fromEntries(Object.entries(JSON.parse(text) || {}).filter(([, day]) => day === today)) } catch { return {} }
}
export const readMode = () => cleanMode(readPref('dongMode'))
export const writeMode = (mode) => writePref('dongMode', cleanMode(mode))
export const readHidden = (today = dayKey()) => cleanHidden(readPref('dongHidden'), today)
export const writeHidden = (hidden) => writePref('dongHidden', JSON.stringify(hidden))
