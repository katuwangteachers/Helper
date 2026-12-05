// avatar A6: the pure rules behind Dong's progress teller (no React, no timers, no database). Tested in test/dongProgress.test.js.
// A task reports real numbers (done of total); Dong only shows them. Nothing here guesses a number the task did not give.

export const KIND = 'check'           // the only job kind with lines so far (sheets); A7 adds the others
export const MILESTONES = [25, 50, 75]
export const MILESTONE_MIN_TOTAL = 8  // fewer items than this: no "a quarter done", the count is enough
export const ETA_MIN_DONE = 5         // no time estimate before this many items have finished (plan.md section 5a)
export const THROTTLE_MS = 250        // the ticker changes at most 4 times a second
export const FLASH_MS = 3000          // a milestone or a flagged sheet stays in the bubble this long, then the count comes back

const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0)
const clampTo = (v, total) => Math.min(whole(v), whole(total))

// 0 to 100, never more than the real share. 3 of 40 is 7, not 8: the ring must not run ahead of the work.
export const percent = (done, total) => (whole(total) > 0 ? Math.floor((clampTo(done, total) * 100) / whole(total)) : 0)
// Where the marker on the ring sits: top = 0, a full lap = 360 (the last step is 360, not 0, so the marker finishes the lap).
export const markerDeg = (done, total) => (whole(total) > 0 ? Number(((clampTo(done, total) * 360) / whole(total)).toFixed(1)) : 0)

// 0 = update now, otherwise how many ms to wait. lastAt = when the ticker last changed (null = never).
export const throttleMs = (lastAt, now) => (lastAt === null || lastAt === undefined ? 0 : Math.min(THROTTLE_MS, Math.max(0, THROTTLE_MS - (now - lastAt))))   // capped: a clock set back never means a long wait

// Whole minutes left (at least 1), from the real pace so far. null before ETA_MIN_DONE items are finished, when nothing is left to wait for,
// or when less than ETA_MIN_MS is left: "about 1 min" for 5 seconds would be wrong, and the line then simply has no time.
export const ETA_MIN_MS = 30000
export const estimateMin = (done, total, elapsedMs) => {
  const d = clampTo(done, total)
  if (d < ETA_MIN_DONE || d >= whole(total) || !(elapsedMs > 0)) return null
  const left = (elapsedMs / d) * (whole(total) - d)
  return left < ETA_MIN_MS ? null : Math.max(1, Math.round(left / 60000))
}

// "45 s", "2 min 5 s", "1 h 5 min". Same in English and Filipino, so nothing to translate.
export const timeText = (ms) => {
  const s = Math.max(1, Math.round(whole(ms) / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`
  const m = Math.round((s % 3600) / 60)
  return m ? `${Math.floor(s / 3600)} h ${m} min` : `${s / 3600} h`
}

// The milestone just crossed by going from prevDone to done, if it is a new one (above `fired`). A jump over two keeps only the later.
export const milestoneAt = (prevDone, done, total, fired = 0) => {
  if (whole(total) < MILESTONE_MIN_TOTAL) return null
  const before = percent(prevDone, total)
  const after = percent(done, total)
  const crossed = MILESTONES.filter((m) => m > before && m <= after && m > fired)
  return crossed.length ? crossed[crossed.length - 1] : null
}

// ---- one job, as a small state machine ----

// A job is { id, kind, total, done, startedAt, endedAt, status: 'running' | 'done' | 'failed', failed, mile, mileAt, mileMin, flagged, flaggedAt, go }.
// Returns null when there is nothing to count (no such kind, or a total under 1).
export const startJob = ({ id, kind, total, now, go = null }) => {
  if (kind !== KIND || whole(total) < 1) return null
  return { id, kind, total: whole(total), done: 0, startedAt: now, endedAt: null, status: 'running', failed: 0, mile: 0, mileAt: 0, mileMin: null, flagged: 0, flaggedAt: 0, go, hidden: false }
}

// Actions: { type: 'step', id, done, flagged, now } | { type: 'finish', id, failed, go, now } | { type: 'fail', id, go, now } | { type: 'hide', id }
// An action for another job (an old handle) changes nothing. Progress never goes backwards.
export const reduceJob = (job, a) => {
  if (!job || a.id !== job.id) return job
  if (a.type === 'hide') return job.hidden ? job : { ...job, hidden: true }
  if (job.status !== 'running') return job
  if (a.type === 'step') {
    const done = Math.max(job.done, clampTo(a.done, job.total))
    const mile = milestoneAt(job.done, done, job.total, job.mile)
    const sheet = whole(a.flagged)
    return {
      ...job, done,
      ...(mile ? { mile, mileAt: a.now, mileMin: estimateMin(done, job.total, a.now - job.startedAt) } : {}),
      ...(sheet >= 1 && sheet <= job.total ? { flagged: sheet, flaggedAt: a.now } : {}),
    }
  }
  if (a.type === 'finish') return { ...job, status: 'done', done: job.total, failed: Math.min(whole(a.failed), job.total), endedAt: a.now, go: a.go ?? job.go }
  if (a.type === 'fail') return { ...job, status: 'failed', endedAt: a.now, go: a.go ?? job.go }
  return job
}

// What the bubble says now: { kind, vars } for dongLine(), or null. Derived from the job and the clock, so it never disagrees with the numbers.
export const tickerFor = (job, now) => {
  if (!job) return null
  if (job.status === 'failed') return { kind: 'error', vars: {} }
  if (job.status === 'done') {
    return job.failed > 0
      ? { kind: 'progress.failed', vars: { n: job.failed } }
      : { kind: 'progress.done', vars: { b: job.total, time: timeText(job.endedAt - job.startedAt) } }
  }
  if (job.flagged && now - job.flaggedAt < FLASH_MS) return { kind: 'progress.flagged', vars: { a: job.flagged } }
  if (job.mile && now - job.mileAt < FLASH_MS) {
    if (job.mile === 25) return { kind: 'progress.quarter', vars: {} }
    if (job.mile === 75) return { kind: 'progress.threeQuarters', vars: {} }
    return job.mileMin ? { kind: 'progress.halfway', vars: { m: job.mileMin } } : { kind: 'progress.halfwayNoTime', vars: {} }
  }
  if (job.done === 0) return { kind: 'progress.start', vars: { n: job.total } }
  return { kind: 'progress.running', vars: { a: job.done, b: job.total, left: job.total - job.done } }
}

// How Dong stands and where the marker sits for a ticker.
export const lookForJob = (job, ticker) => {
  const type = job.status === 'done' && job.failed === 0 ? 'happy' : job.status === 'running' && ticker?.kind !== 'progress.flagged' ? 'busy' : 'worry'
  return { mood: type, deg: job.status === 'done' ? 360 : markerDeg(job.done, job.total) }
}

// A screen reader hears the start, each milestone, a flagged sheet and the end, not every count: that would be a new sentence several times a second.
export const announces = (ticker) => !!ticker && ticker.kind !== 'progress.running'

// Only the end of a job leaves by itself, and only when it brings good news: a failure stays until the teacher answers.
export const leavesByItself = (job) => job.status === 'done' && job.failed === 0
