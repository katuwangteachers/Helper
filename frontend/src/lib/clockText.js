// lively L2: everything the sign-in clock says, as pure functions (no React, no database, no storage).
// The sign-in page runs BEFORE sign-in, so it may use only the language, the theme and the computer's clock.

export const MOODS = ['dawn', 'day', 'golden', 'night']

// The sky mood from the hour: dawn 5-8, day 8-16, golden hour 16-18, night 18-5.
export const moodOf = (date) => {
  const h = date.getHours()
  if (h >= 5 && h < 8) return 'dawn'
  if (h >= 8 && h < 16) return 'day'
  if (h >= 16 && h < 18) return 'golden'
  return 'night'
}

// Greeting key (English text, translated with t()): morning 5-12, afternoon 12-18, evening 18-5.
export const greetingOf = (date) => {
  const h = date.getHours()
  if (h >= 5 && h < 12) return 'Good morning'
  if (h >= 12 && h < 18) return 'Good afternoon'
  return 'Good evening'
}

// { h, m, suffix }: 12-hour shows 12:05 PM style (no leading zero on the hour), 24-hour shows 00:05.
export const timeParts = (date, hour24 = false) => {
  const H = date.getHours()
  const m = String(date.getMinutes()).padStart(2, '0')
  if (hour24) return { h: String(H).padStart(2, '0'), m, suffix: '' }
  return { h: String(H % 12 === 0 ? 12 : H % 12), m, suffix: H < 12 ? 'AM' : 'PM' }
}
export const timeText = (date, hour24 = false) => {
  const p = timeParts(date, hour24)
  return `${p.h}:${p.m}${p.suffix ? ' ' + p.suffix : ''}`
}

const DAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  fil: ['Linggo', 'Lunes', 'Martes', 'Miyerkules', 'Huwebes', 'Biyernes', 'Sabado'],
}
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  fil: ['Enero', 'Pebrero', 'Marso', 'Abril', 'Mayo', 'Hunyo', 'Hulyo', 'Agosto', 'Setyembre', 'Oktubre', 'Nobyembre', 'Disyembre'],
}
// "Wednesday, December 2, 2026" / "Miyerkules, Disyembre 2, 2026". Own name tables, so it does not depend on the PC's locale data.
export const dateText = (date, lang = 'en') => {
  const L = lang === 'fil' ? 'fil' : 'en'
  return `${DAYS[L][date.getDay()]}, ${MONTHS[L][date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
}

// Milliseconds until the minute changes (1 to 60000), so the clock wakes once a minute, exactly on time.
export const msToNextMinute = (date) => 60000 - (date.getSeconds() * 1000 + date.getMilliseconds())

// The 24-hour choice kept in this browser: only the text '1' means 24-hour.
export const CLOCK24_KEY = 'katuwang.clock24'
export const cleanClock24 = (v) => v === '1' || v === true

// lively L4b: the school flag follows the school week. Up from the Monday flag raising to the Friday flag retreat,
// down all weekend (Saturday and Sunday) and on Monday until the raising. Tuesday to Thursday it stays up.
// Change the two times here and nothing else.
export const FLAG_RAISE = { h: 7, m: 0 }      // Monday morning: flag raising
export const FLAG_RETREAT = { h: 16, m: 30 }  // Friday afternoon: flag retreat (lowering)
export const flagUp = (date) => {
  const at = ((date.getDay() + 6) % 7) * 1440 + date.getHours() * 60 + date.getMinutes() // minutes since Monday 00:00
  return at >= FLAG_RAISE.h * 60 + FLAG_RAISE.m && at < 4 * 1440 + FLAG_RETREAT.h * 60 + FLAG_RETREAT.m
}
