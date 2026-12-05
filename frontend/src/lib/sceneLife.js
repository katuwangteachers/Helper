// lively L9: who is on the school grounds, and is the gate open? Pure rules from the PC clock (no React, no storage). Tested in test/sceneLife.test.js.
// Change the times in the three tables below and nothing else.
//   School days (Monday to Friday): pupils walk in at the flag raising, at lunch and at dismissal, and nobody is outside during classes.
//   Weekends: the school is shut (gate closed); at most one neighbour passes in the early morning and late afternoon.
//   Curfew: from CURFEW_FROM to CURFEW_TO the gate is locked, the classroom lights go out and the guard walks his round.
const at = (h, m = 0) => h * 60 + m
export const CURFEW_FROM = at(19, 0)
export const CURFEW_TO = at(5, 30)
export const GATE_OPEN_FROM = at(5, 30)   // school days only
export const GATE_OPEN_TO = at(19, 0)
// [from, to, pupils on the path]
export const WEEKDAY_WALKS = [[at(5, 30), at(6, 30), 1], [at(6, 30), at(7, 30), 3], [at(11, 30), at(13, 0), 2], [at(16, 30), at(17, 30), 3], [at(17, 30), at(18, 0), 1]]
export const WEEKEND_WALKS = [[at(6, 0), at(9, 0), 1], [at(15, 30), at(17, 30), 1]]

const minutes = (d) => d.getHours() * 60 + d.getMinutes()
export const isSchoolDay = (d) => d.getDay() >= 1 && d.getDay() <= 5
export const curfewOn = (d) => { const m = minutes(d); return m >= CURFEW_FROM || m < CURFEW_TO }
export const gateOpen = (d) => { const m = minutes(d); return isSchoolDay(d) && m >= GATE_OPEN_FROM && m < GATE_OPEN_TO }
export const walkersAt = (d) => {
  const m = minutes(d)
  const hit = (isSchoolDay(d) ? WEEKDAY_WALKS : WEEKEND_WALKS).find(([a, b]) => m >= a && m < b)
  return hit ? hit[2] : 0
}
export const sceneLife = (d) => ({ walkers: walkersAt(d), gate: gateOpen(d) ? 'open' : 'closed', curfew: curfewOn(d) })
