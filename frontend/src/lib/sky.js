// sky S4/S6: where the sun and the moon are, and the moon's phase, from the date and place alone. Pure maths, no React, no network.
// Sun: the NOAA solar position method (good to a small fraction of a degree). Moon: a short low-precision series (good to about half a degree),
// which is plenty for a picture; phase is right to within about half a day. The internet (S8) may later replace the phase with an official one.
const RAD = Math.PI / 180
const DAY_MS = 86400000
const J2000 = 2451545
const sin = (d) => Math.sin(d * RAD)
const cos = (d) => Math.cos(d * RAD)
const mod = (a, n) => ((a % n) + n) % n

export const PLACE = { name: 'Manila', lat: 14.6, lon: 121.0 } // default; the sign-in page runs before sign-in, so it cannot read the school's own place
export const SYNODIC_DAYS = 29.530588
export const SUN_HORIZON = -0.833 // degrees: the upper edge of the sun with refraction
export const MOON_HORIZON = 0.133 // degrees: the usual moonrise/moonset limit

const julianDay = (t) => t / DAY_MS + 2440587.5
const daysSince2000 = (t) => julianDay(t) - J2000

// ---------- the sun (NOAA) ----------
const sunCoords = (t) => {
  const T = (julianDay(t) - J2000) / 36525
  const L0 = mod(280.46646 + T * (36000.76983 + T * 0.0003032), 360)
  const M = mod(357.52911 + T * (35999.05029 - 0.0001537 * T), 360)
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const C = sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289
  const om = 125.04 - 1934.136 * T
  const lam = L0 + C - 0.00569 - 0.00478 * sin(om)
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * cos(om)
  const decl = Math.asin(sin(eps) * sin(lam)) / RAD
  const y = Math.tan((eps / 2) * RAD) ** 2
  const eqTime = 4 * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0) - 0.5 * y * y * sin(4 * L0) - 1.25 * e * e * sin(2 * M)) / RAD
  return { decl, eqTime } // eqTime in minutes
}

// altitude of the sun above the horizon in degrees (no refraction), and whether it is still climbing (morning)
export const sunAltitude = (t, lat = PLACE.lat, lon = PLACE.lon) => {
  const { decl, eqTime } = sunCoords(t)
  const utcMin = mod(t / 60000, 1440)
  const H = mod(utcMin + eqTime + 4 * lon, 1440) / 4 - 180 // hour angle, degrees (negative = morning)
  return Math.asin(sin(lat) * sin(decl) + cos(lat) * cos(decl) * cos(H)) / RAD
}

// ---------- the moon (low precision series) and the phase ----------
const OBLIQ = 23.4397
const moonCoords = (t) => {
  const d = daysSince2000(t)
  const L = 218.316 + 13.176396 * d
  const M = 134.963 + 13.064993 * d
  const F = 93.272 + 13.22935 * d
  const l = L + 6.289 * sin(M)
  const b = 5.128 * sin(F)
  const ra = Math.atan2(sin(l) * cos(OBLIQ) - Math.tan(b * RAD) * sin(OBLIQ), cos(l)) / RAD
  const dec = Math.asin(sin(b) * cos(OBLIQ) + cos(b) * sin(OBLIQ) * sin(l)) / RAD
  return { ra, dec, dist: 385001 - 20905 * cos(M), d }
}
const sunEquatorial = (t) => { // simple form, used only for the phase
  const d = daysSince2000(t)
  const M = 357.5291 + 0.98560028 * d
  const C = 1.9148 * sin(M) + 0.02 * sin(2 * M) + 0.0003 * sin(3 * M)
  const L = M + C + 102.9372 + 180
  return { ra: Math.atan2(sin(L) * cos(OBLIQ), cos(L)) / RAD, dec: Math.asin(sin(OBLIQ) * sin(L)) / RAD, dist: 149598000 }
}

export const moonAltitude = (t, lat = PLACE.lat, lon = PLACE.lon) => {
  const m = moonCoords(t)
  const sidereal = 280.16 + 360.9856235 * m.d + lon
  const H = sidereal - m.ra
  return Math.asin(sin(lat) * sin(m.dec) + cos(lat) * cos(m.dec) * cos(H)) / RAD
}

// phase 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter; fraction = how much of the disc is lit (0 to 1)
export const moonPhase = (date) => {
  const t = +date
  const s = sunEquatorial(t)
  const m = moonCoords(t)
  const dra = s.ra - m.ra
  const phi = Math.acos(Math.min(1, Math.max(-1, sin(s.dec) * sin(m.dec) + cos(s.dec) * cos(m.dec) * cos(dra))))
  const inc = Math.atan2(s.dist * Math.sin(phi), m.dist - s.dist * Math.cos(phi))
  const angle = Math.atan2(cos(s.dec) * sin(dra), sin(s.dec) * cos(m.dec) - cos(s.dec) * sin(m.dec) * cos(dra))
  const phase = 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI
  return { phase, fraction: (1 + Math.cos(inc)) / 2, waxing: phase < 0.5, ageDays: phase * SYNODIC_DAYS }
}

// ---------- rise and set by scanning ----------
const STEP_MS = 5 * 60000
// The time when f changes sign, searching from t forwards (dir = 1) or backwards (dir = -1) for up to maxMs. null when it does not.
const scan = (f, t, dir, maxMs = 30 * 3600000) => {
  let a = f(t)
  let tp = t
  for (let dt = STEP_MS; dt <= maxMs; dt += STEP_MS) {
    const tt = t + dir * dt
    const b = f(tt)
    if ((a > 0) !== (b > 0)) return tp + dir * STEP_MS * (a / (a - b))
    a = b; tp = tt
  }
  return null
}
const riseSet = (alt, h0, date, lat, lon) => {
  const t = +date
  const f = (x) => alt(x, lat, lon) - h0
  const up = f(t) > 0
  // up: the last rise was behind us and the next set is ahead; down: the next rise is ahead and the last set was behind
  const prev = scan(f, t, -1)
  const next = scan(f, t, 1)
  return up ? { up, rise: prev, set: next } : { up, rise: next, set: prev }
}
export const sunTimes = (date, lat = PLACE.lat, lon = PLACE.lon) => riseSet(sunAltitude, SUN_HORIZON, date, lat, lon)
export const moonTimes = (date, lat = PLACE.lat, lon = PLACE.lon) => riseSet(moonAltitude, MOON_HORIZON, date, lat, lon)

// The sunrise and sunset of the local day of `date` (the day is the 24 hours around the sun's lowest point to the next), as Dates or null.
// Used by tests and by anything that wants "today's sunrise"; the sky scene itself uses riseSet around now.
export const sunRiseSetOfDay = (date, lat = PLACE.lat, lon = PLACE.lon) => {
  const noon = new Date(Math.floor((+date + (lon / 15) * 3600000) / DAY_MS) * DAY_MS + 12 * 3600000 - (lon / 15) * 3600000) // about local solar noon
  const r = riseSet(sunAltitude, SUN_HORIZON, noon, lat, lon)
  return { sunrise: r.rise == null ? null : new Date(r.rise), sunset: r.set == null ? null : new Date(r.set) }
}
