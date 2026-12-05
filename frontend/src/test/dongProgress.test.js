// avatar A6: Dong's progress teller.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ETA_MIN_DONE, FLASH_MS, KIND, THROTTLE_MS, announces, estimateMin, leavesByItself, lookForJob, markerDeg, milestoneAt, percent, reduceJob, startJob, throttleMs, tickerFor, timeText } from '../lib/dongProgress.js'
import { LINES, dongLine } from '../lib/dongLines.js'
import { FIL } from '../lib/lang.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const begin = (total = 40, now = 0) => startJob({ id: 1, kind: KIND, total, now })
const step = (j, done, now, flagged) => reduceJob(j, { type: 'step', id: j.id, done, flagged, now })
const say = (j, now) => { const k = tickerFor(j, now); return { ...k, text: dongLine(k.kind, k.vars).text } }

test('percent and the marker angle come from the real numbers and never run ahead', () => {
  assert.equal(percent(0, 40), 0)
  assert.equal(percent(3, 40), 7)                 // 7.5 rounds down: the ring must not be ahead of the work
  assert.equal(percent(40, 40), 100)
  assert.equal(percent(99, 40), 100)              // never over 100
  assert.equal(percent(5, 0), 0)
  assert.equal(percent(NaN, 40), 0)
  assert.equal(markerDeg(0, 40), 0)
  assert.equal(markerDeg(10, 40), 90)
  assert.equal(markerDeg(40, 40), 360)            // a full lap, so the marker ends where it started after going all the way round
  assert.equal(markerDeg(-3, 40), 0)
  assert.equal(markerDeg(7, 0), 0)
})

test('no time estimate before 5 items are finished; then about, whole minutes, at least 1', () => {
  for (const d of [0, 1, 4]) assert.equal(estimateMin(d, 40, 60000 * d), null)
  assert.equal(ETA_MIN_DONE, 5)
  assert.equal(estimateMin(5, 40, 50000), 6)      // 10 s each, 35 left = 350 s = 5.8 min
  assert.equal(estimateMin(20, 40, 20000), null)  // 20 s left: no "about 1 min", the line has no time
  assert.equal(estimateMin(20, 40, 40000), 1)     // 40 s left is about 1 min, never 0
  assert.equal(estimateMin(40, 40, 99999), null)  // nothing left to wait for
  assert.equal(estimateMin(10, 40, 0), null)      // no clock reading, no guess
})

test('time text is short and the same in both languages', () => {
  assert.equal(timeText(400), '1 s')
  assert.equal(timeText(45000), '45 s')
  assert.equal(timeText(60000), '1 min')
  assert.equal(timeText(125000), '2 min 5 s')
  assert.equal(timeText(3600000), '1 h')
  assert.equal(timeText(3900000), '1 h 5 min')
})

test('milestones fire once each, a jump over two keeps the later, and small jobs have none', () => {
  let j = begin(40)
  const seen = []
  for (let d = 1; d <= 40; d += 1) { j = step(j, d, d * 1000); if (!seen.length || seen[seen.length - 1] !== j.mile) seen.push(j.mile) }
  assert.deepEqual(seen, [0, 25, 50, 75])
  assert.equal(milestoneAt(9, 10, 40), 25)
  assert.equal(milestoneAt(10, 11, 40, 25), null)  // already told
  assert.equal(milestoneAt(5, 32, 40), 75)         // 25, 50 and 75 in one step: only the last is told
  assert.equal(milestoneAt(0, 7, 7), null)         // under 8 items: no milestones
  assert.equal(milestoneAt(2, 4, 8), 50)
  const jump = step(begin(40), 32, 1000)
  assert.equal(jump.mile, 75)
})

test('the ticker follows the numbers: start, running, milestone, flagged, done', () => {
  let j = begin(40, 0)
  assert.equal(say(j, 0).text, "Let's go! 40 sheets to check.")
  j = step(j, 9, 9000)
  assert.equal(say(j, 9000).text, 'Sheet 9 of 40 checked. 31 to go.')
  j = step(j, 20, 20000)                                    // 50%
  assert.equal(say(j, 20500).kind, 'progress.halfwayNoTime')
  assert.equal(say(j, 20500).text, 'Halfway there!')         // 20 s left: too little to name a time
  const slow = step(step(begin(40, 0), 10, 100000), 20, 200000)  // 10 s an item, 20 left: about 3 min
  assert.equal(say(slow, 200500).text, 'Halfway there! About 3 min left.')
  j = step(j, 21, 21000)
  assert.equal(say(j, 21000).kind, 'progress.halfwayNoTime') // still within the 3 s the milestone stays
  assert.equal(say(j, 20000 + FLASH_MS).kind, 'progress.running')       // then the count comes back
  j = step(j, 30, 30000, 29)
  assert.equal(say(j, 30500).text, 'Sheet 29 needs your attention.')
  assert.equal(tickerFor(j, 30500).kind, 'progress.flagged')
  assert.equal(tickerFor(j, 30000 + FLASH_MS).kind, 'progress.running')
  j = reduceJob(j, { type: 'finish', id: 1, now: 75000 })
  assert.equal(say(j, 75000).text, 'All 40 checked in 1 min 15 s. See the results?')
})

test('halfway says no time when fewer than 5 items have finished', () => {
  const j = step(begin(8), 4, 4000)                         // 50% of 8 is 4 items
  assert.equal(tickerFor(j, 4100).kind, 'progress.halfwayNoTime')
  assert.equal(dongLine('progress.halfwayNoTime', {}).text, 'Halfway there!')
})

test('a failed read is reported with its real count, a failed job as an error, nothing in between is invented', () => {
  let j = step(begin(10), 10, 5000)
  const some = reduceJob(j, { type: 'finish', id: 1, failed: 3, now: 6000 })
  assert.equal(say(some, 6000).text, "I couldn't read 3 sheets. Not your fault. Want to see which ones?")
  const one = reduceJob(j, { type: 'finish', id: 1, failed: 1, now: 6000 })
  assert.equal(say(one, 6000).text, "I couldn't read 1 sheet. Not your fault. Want to see which one?")
  assert.equal(dongLine('progress.failed', { n: 1 }).button, 'Show it')
  assert.equal(dongLine('progress.failed', { n: 3 }).button, 'Show them')
  const broke = reduceJob(begin(10), { type: 'fail', id: 1, now: 100 })
  assert.equal(tickerFor(broke, 100).kind, 'error')
  assert.equal(reduceJob(reduceJob(j, { type: 'finish', id: 1, now: 1 }), { type: 'fail', id: 1, now: 2 }).status, 'done')   // an ended job stays ended
})

test('one sheet, one paper of grammar: singular and plural', () => {
  assert.equal(say(begin(1), 0).text, "Let's go! 1 sheet to check.")
  const j = reduceJob(begin(1), { type: 'finish', id: 1, now: 2000 })
  assert.equal(say(j, 2000).text, 'Your sheet is checked in 2 s. See the result?')
})

test('progress never goes backwards, never past the total, and an old handle changes nothing', () => {
  let j = step(begin(10), 6, 100)
  assert.equal(step(j, 4, 200).done, 6)
  assert.equal(step(j, 99, 200).done, 10)
  assert.equal(step(j, 'x', 200).done, 6)
  assert.equal(reduceJob(j, { type: 'step', id: 2, done: 9, now: 300 }), j)
  assert.equal(step(j, 7, 200, 99).flagged, 0)               // a sheet number that does not exist is not "flagged"
  assert.equal(startJob({ id: 1, kind: 'other', total: 5, now: 0 }), null)
  assert.equal(startJob({ id: 1, kind: KIND, total: 0, now: 0 }), null)
})

test('the ticker changes at most 4 times a second, so a fast 40-item job shows only a few of them', () => {
  assert.equal(THROTTLE_MS, 250)
  assert.equal(throttleMs(null, 5), 0)
  assert.equal(throttleMs(1000, 1100), 150)
  assert.equal(throttleMs(1000, 1250), 0)
  assert.equal(throttleMs(1000, 900), THROTTLE_MS)           // the clock was set back: still at most one quarter second
  // 40 items at 50 ms each (2 s): the same loop the context runs, without a React.
  let shownAt = null
  let shown = 0
  let wait = 0
  for (let i = 1; i <= 40; i += 1) {
    const now = i * 50
    if (throttleMs(shownAt, now) === 0) { shownAt = now; shown += 1 } else wait += 1
  }
  assert.ok(shown <= 9, `shown ${shown}`)                    // 2 s at 4 a second, plus the first
  assert.ok(wait > 30)
})

test('which look and which words: busy while it works, worry on a flagged sheet or a failure, happy at a clean end', () => {
  let j = step(begin(10), 5, 100)
  assert.deepEqual(lookForJob(j, tickerFor(j, 100)), { mood: 'busy', deg: 180 })
  const f = step(j, 6, 200, 6)
  assert.equal(lookForJob(f, tickerFor(f, 250)).mood, 'worry')
  const ok = reduceJob(j, { type: 'finish', id: 1, now: 300 })
  assert.deepEqual(lookForJob(ok, tickerFor(ok, 300)), { mood: 'happy', deg: 360 })
  const bad = reduceJob(j, { type: 'finish', id: 1, failed: 2, now: 300 })
  assert.equal(lookForJob(bad, tickerFor(bad, 300)).mood, 'worry')
  assert.equal(leavesByItself(ok), true)
  assert.equal(leavesByItself(bad), false)
  assert.equal(leavesByItself(j), false)
})

test('a screen reader hears the start, milestones and the end, not every count', () => {
  assert.equal(announces({ kind: 'progress.running' }), false)
  for (const k of ['progress.start', 'progress.halfway', 'progress.flagged', 'progress.done', 'progress.failed', 'error']) assert.equal(announces({ kind: k }), true, k)
  assert.equal(announces(null), false)
})

test('every progress line is there for every state, has Filipino, and the words fit', () => {
  const kinds = Object.keys(LINES).filter((k) => k.startsWith('progress.'))
  const sample = { n: 40, a: 12, b: 40, left: 28, m: 12, time: '12 min 59 s' }
  for (const k of kinds) {
    const en = dongLine(k, sample)
    assert.ok(en && en.text && !/[{}]/.test(en.text), k)
    assert.ok(en.text.length <= 90, `${k} English ${en.text.length}`)
    const fil = dongLine(k, sample, { t: (s) => FIL[s] ?? `MISSING ${s}` })
    assert.ok(!fil.text.includes('MISSING'), `${k} has no Filipino`)
    assert.ok(fil.text.length <= 100, `${k} Filipino ${fil.text.length}`)
  }
  assert.ok(FIL.Hide)
})

test('no extra timers: one throttle timeout, no interval, nothing when the window is hidden, Off clears the job', () => {
  const ctx = read('components/DongContext.jsx')
  const ui = read('components/DongProgress.jsx')
  assert.equal((ctx.match(/setTimeout\(/g) || []).length, 1)
  assert.doesNotMatch(ctx + ui, /setInterval|requestAnimationFrame/)
  assert.match(ctx, /!document\.hidden/)
  assert.match(ctx, /clearTimeout\(last\.current\.timer\)/)
  assert.match(ctx, /queue\.mode === 'off'/)
  assert.match(ctx, /modeRef\.current === 'off'\) return INERT/)
  // the only timer in the progress view is the 12 s leave of a good ending
  assert.equal((ui.match(/setTimeout\(/g) || []).length, 1)
})

test('the progress view is part of the host, below pop-ups, never takes focus, and the ordinary popups wait while it is on', () => {
  const host = read('components/DongHost.jsx')
  assert.match(host, /import DongProgress/)
  assert.match(host, /<DongProgress onGo=\{onGo\} \/>/)
  assert.match(host, /screenBusy \|\| \(!!job && !job\.hidden\)/)
  const ui = read('components/DongProgress.jsx')
  assert.doesNotMatch(ui, /\.focus\(\)/)                       // only hands focus back to the page, never takes it
  assert.match(ui, /markerDeg=\{look\.deg\}/)
  assert.match(ui, /live=\{false\}/)
})
