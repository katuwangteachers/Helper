// sky S5/S7: turns the real sky (lib/sky.js) into what the sign-in scene draws. Pure; the stage passes the result down as css variables and props.
// Scene space is the 1600 x 900 drawing in LoginScene.jsx. Hills hide anything lower than about y = 600.
import { PLACE, sunAltitude, moonAltitude, moonPhase, sunTimes, moonTimes } from './sky.js'

export const ARC = { x0: 250, x1: 1400, base: 640, rise: 470 } // east end, west end, y at the horizon, how high the top of the arc is above it
export const MOON_R = 54
export const CIVIL = -6     // sun below this = night
export const DAY_ALT = 15   // sun above this = full day; between is dawn (morning) or golden hour (evening)

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const r1 = (v) => Math.round(v * 10) / 10

// 'dawn' | 'day' | 'golden' | 'night' from the sun's height (and whether it is still climbing)
export const skyMood = (alt, morning) => {
  if (alt < CIVIL) return 'night'
  if (alt >= DAY_ALT) return 'day'
  return morning ? 'dawn' : 'golden'
}

// where on the arc: g = 0 at rise, 1 at set (null when the body is not up). Returns { x, y } in scene units.
export const arcPoint = (g) => ({ x: r1(ARC.x0 + g * (ARC.x1 - ARC.x0)), y: r1(ARC.base - ARC.rise * Math.sin(Math.PI * g)) })

// The terminator path of the lit part of the moon for a phase 0..1 (0 new, 0.5 full): a half circle on the lit side and half an ellipse.
// Waxing (phase under 0.5) is lit on the right, waning on the left (as seen from the northern hemisphere); `flip` mirrors it.
export const moonShape = (phase, r = MOON_R) => {
  const p = ((phase % 1) + 1) % 1
  const q = p <= 0.5 ? p : 1 - p            // 0 new ... 0.5 full, as if waxing
  const rx = r * Math.abs(Math.cos(2 * Math.PI * q))
  const gibbous = q > 0.25
  const d = `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${r1(rx)} ${r} 0 0 ${gibbous ? 1 : 0} 0 ${-r}Z`
  return { d, flip: p > 0.5, new: q < 0.01 }
}

// Everything the stage needs for one instant. `offset` (S8) is the small shift, in phase units (0..1 is one whole month), that the internet
// anchor measured between the almanac and our calculation; the moon still moves by the hour because the calculation keeps running.
export const skyAt = (date, place = PLACE, offset = 0) => {
  const t = +date
  const { lat, lon } = place
  const alt = sunAltitude(t, lat, lon)
  const morning = sunAltitude(t + 60000, lat, lon) > alt
  const mood = skyMood(alt, morning)

  // sun
  let sun
  if (alt > -0.833) {
    const st = sunTimes(t, lat, lon)
    const g = st.rise != null && st.set != null ? clamp((t - st.rise) / (st.set - st.rise), 0, 1) : 0.5
    sun = { up: true, ...arcPoint(g) }
  } else {
    sun = { up: false, x: morning ? ARC.x0 : ARC.x1, y: ARC.base } // just behind the hills, so dawn and dusk glow at the right side
  }

  // moon
  const mAlt = moonAltitude(t, lat, lon)
  const ph = moonPhase(t)
  const off = Number.isFinite(offset) ? offset : 0
  const phase = (((ph.phase + off) % 1) + 1) % 1
  const fraction = off === 0 ? ph.fraction : r1(((1 - Math.cos(2 * Math.PI * phase)) / 2) * 1000) / 1000
  let moon
  if (mAlt > 0) {
    const mt = moonTimes(t, lat, lon)
    const g = mt.rise != null && mt.set != null ? clamp((t - mt.rise) / (mt.set - mt.rise), 0, 1) : 0.5
    const fade = clamp(mAlt / 6, 0, 1)           // it fades in over the first 6 degrees
    moon = { up: true, ...arcPoint(g), opacity: r1((mood === 'night' ? 1 : 0.55) * fade * 100) / 100 }
  } else {
    const rising = moonAltitude(t + 60000, lat, lon) > mAlt
    moon = { up: false, x: rising ? ARC.x0 : ARC.x1, y: ARC.base, opacity: 0 } // parked behind the hills on the side it comes from or goes to, so nothing streaks across
  }
  return { mood, morning, sun: { ...sun, alt: r1(alt) }, moon: { ...moon, alt: r1(mAlt), phase, fraction, shape: moonShape(phase) } }
}

// css variables for the stage (they override the per-mood positions in loginScene.css; the palettes stay there)
export const skyVars = (sky) => ({
  '--scene-sun-x': `${sky.sun.x}px`, '--scene-sun-y': `${sky.sun.y}px`,
  '--scene-moon-x': `${sky.moon.x}px`, '--scene-moon-y': `${sky.moon.y}px`, '--scene-moon-o': String(sky.moon.opacity),
})
