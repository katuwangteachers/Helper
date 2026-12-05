// avatar A4: what Dong says (no React, no database). The English text is the translation key; Filipino is in lib/lang.js. Tested in test/dongLines.test.js.
// Voice (plan.md section 6): warm, short, never blames the teacher, no clock puns when something is wrong. Numbers always come from the caller.
import { fill } from './today.js'

export const NAME = 'Dong'
export const PAPERS_MANY = 10   // more papers than this: no "Only ... almost there"

// Each kind: lines = variants, rotated by seed. A variant is 'text' or ['for many', 'for exactly one'].
// count = the placeholder that picks the singular. button = the label of the main button. tone 'warn' = red edge, no puns.
export const LINES = {
  'notice.sheets': { count: 'n', button: 'Check them', lines: [
    ['{n} sheets are waiting to be checked. Shall we start?', '1 sheet is waiting to be checked. Shall we start?'],
    ['You have {n} sheets to check. I can help!', 'You have 1 sheet to check. I can help!'] ] },
  'notice.papers': { count: 'n', button: 'Finish it', lines: [
    ['Only {n} papers left to check in {test}. Almost there!', 'Only 1 paper left to check in {test}. Almost there!'],
    ['{test} has {n} papers to go. Want to finish them?', '{test} has 1 paper to go. Want to finish it?'] ] },
  'notice.papersMany': { count: 'n', button: 'Finish it', lines: [
    ["{n} papers still to check in {test}. One at a time. We'll get there.", "1 paper still to check in {test}. We'll get there."],
    ['Next up is {test}, with {n} papers. Shall we start?', 'Next up is {test}, with 1 paper. Shall we start?'] ] },
  'notice.noneLeft': { lines: ['Nothing left to check! Time for a coffee. You earned it.', 'All checked! Time for a little break.'] },
  'notice.backup': { count: 'n', button: 'Back up now', lines: [
    ['Your last backup is {n} days old. Want to save a copy now?', 'Your last backup is 1 day old. Want to save a copy now?'],
    ['It has been {n} days since your last backup. Shall we make one?', 'It has been 1 day since your last backup. Shall we make one?'] ] },
  'notice.backupNone': { button: 'Back up now', lines: ['No backup yet. Want to save a first copy now?', 'Your records have no backup yet. Shall we make one?'] },
  'success.export': { button: 'Open file', lines: ["Ta-da! Your class record is ready. That's hours saved.", 'Your class record is ready. Nicely done!'] },
  'success.saved': { lines: ['Saved! Your work is safe.', 'All saved, safe and sound.'] },
  'success.milestone': { count: 'n', lines: [
    ["{n} sheets checked already. You're on a roll!", "Your first sheet is checked. You're on your way!"],
    ["That's {n} sheets checked. Look at you go!", "That's 1 sheet checked. A good start!"] ] },
  'success.milestone100': { lines: ['100 sheets checked! My clock hands are not even tired.'] },
  // progress lines have one variant each: a ticker that changes its wording while it counts is hard to read
  'progress.start': { count: 'n', lines: [["Let's go! {n} sheets to check.", "Let's go! 1 sheet to check."]] },
  'progress.running': { lines: ['Sheet {a} of {b} checked. {left} to go.'] },
  'progress.quarter': { lines: ['A quarter done. Good start!'] },
  'progress.halfway': { lines: ['Halfway there! About {m} min left.'] },
  'progress.halfwayNoTime': { lines: ['Halfway there!'] },
  'progress.threeQuarters': { lines: ['Three quarters done. Almost there!'] },
  'progress.flagged': { tone: 'warn', button: 'Show it', lines: ['Sheet {a} needs your attention.'] },
  'progress.done': { count: 'b', button: 'See results', lines: [['All {b} checked in {time}. See the results?', 'Your sheet is checked in {time}. See the result?']] },
  'progress.failed': { tone: 'warn', count: 'n', button: 'Show them', oneButton: 'Show it', lines: [
    ["I couldn't read {n} sheets. Not your fault. Want to see which ones?", "I couldn't read 1 sheet. Not your fault. Want to see which one?"] ] },
  'busy': { lines: ['Checking the answers. My clock hands are spinning!', 'Working on it. My clock hands are moving!'] },
  'error': { tone: 'warn', button: 'Try again', lines: ["Oops, that didn't work. Not your fault. Let's try again.", 'Something went wrong. Not your fault. Try once more?'] },
  'warn.license': { tone: 'warn', count: 'n', button: 'Renew', lines: [
    ['{n} days left on your license. Renew to keep Premium.', '1 day left on your license. Renew to keep Premium.'] ] },
  'warn.licenseToday': { tone: 'warn', button: 'Renew', lines: ['Your license ends today. Renew to keep Premium.'] },
  'warn.licenseGrace': { tone: 'warn', count: 'n', button: 'Renew', lines: [
    ['Your license has ended. Premium stays for {n} more days. Renew to keep it.', 'Your license has ended. Premium stays for 1 more day. Renew to keep it.'] ] },
  'warn.licenseGraceEnd': { tone: 'warn', button: 'Renew', lines: ['Your license has ended and Premium stops very soon. Renew to keep it.'] },
  'hello.morning': { lines: ["Good morning, Teacher! I'll keep time while you work."] },
  'hello.afternoon': { lines: ["Good afternoon, Teacher! I'm here if you need me."] },
  'hello.evening': { lines: ["Good evening, Teacher. I'm here if you need me."] },
  'hello.click': { lines: ['Ding dong! Need anything?'] },
  'hello.empty': { button: 'Make a test', lines: ["No tests yet. Make your first one and I'll hold the stopwatch."] },
}

export const helloKind = (hour) => (hour < 12 ? 'hello.morning' : hour < 18 ? 'hello.afternoon' : 'hello.evening')
export const papersKind = (n) => (n > PAPERS_MANY ? 'notice.papersMany' : 'notice.papers')
// Which license line fits a license status. The same days as lib/license.js noticeText. Ask noticeDue first.
export const licenseLine = (st) => {
  if (st.state === 'grace') { const n = st.graceDays + st.daysLeft; return n > 0 ? { kind: 'warn.licenseGrace', vars: { n } } : { kind: 'warn.licenseGraceEnd', vars: {} } }
  return st.daysLeft > 0 ? { kind: 'warn.license', vars: { n: st.daysLeft } } : { kind: 'warn.licenseToday', vars: {} }
}

// The line to show: { text, button, tone }, translated with t and filled. null = say nothing:
// unknown kind, a count of 0, or a missing value (a bubble must never show "{n}" or a made-up number).
export const dongLine = (kind, vars = {}, { seed = 0, t = (s) => s } = {}) => {
  const k = LINES[kind]
  if (!k) return null
  const v = k.lines[Math.abs(Math.floor(Number(seed) || 0)) % k.lines.length]
  const one = !!k.count && Number(vars[k.count]) === 1
  if (k.count && !(Number(vars[k.count]) > 0)) return null
  const key = Array.isArray(v) ? v[one ? 1 : 0] : v
  if ([...key.matchAll(/\{(\w+)\}/g)].some(([, name]) => vars[name] === undefined || vars[name] === null || vars[name] === '')) return null
  const button = one && k.oneButton ? k.oneButton : k.button
  return { text: fill(t(key), vars), button: button ? t(button) : '', tone: k.tone || '' }
}
