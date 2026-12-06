// Race humor (plan "skins", Race v2, RC7): what the commentators say, which bubbles pop over the animals, the funny signs in the crowd,
// the start-gate gag, the "WHEEE" of the snail's leap and the photo finish. Pure and seeded: it only READS the field (the events `ev` that RC1 wrote
// on every racer, the ride of RC6, the samples), so no other draw of the race changes. Times are sample numbers (0 to FIELD.N), like the racers.
// Texts are English keys for `lib/lang.js` (Filipino there); `{n}` is the racer's number. Humor is never cruel: no animal is "the loser".
import { FIELD } from './raceField.js'

export const EMOTE = { nap: '\u{1F4A4}', snack: '\u{1F34E}', selfie: '\u{1F4F8}', peel: '\u{1F34C}', dizzy: '\u{1F4AB}', wrong: '\u2753', turbo: '\u{1F955}', tail: '\u{1F4A8}' }
export const LINES = {
  nap: 'Number {n} is taking a nap. Unbelievable!', snack: 'Number {n} stops for a snack. Lunch first!', selfie: 'Number {n} is taking a selfie with the crowd.',
  peel: 'A banana peel! Number {n} slips!', dizzy: 'Number {n} is spinning round and round.', wrong: 'Number {n} took a wrong turn!',
  turbo: 'A turbo carrot for number {n}!', tail: 'A tailwind pushes number {n} forward!', taxi: 'The snail has found a taxi!',
}
export const TEXT = { off: 'And they are off!', win: 'And number {n} wins!', photoWin: "It's a photo finish! Number {n} wins!", photo: 'PHOTO FINISH', whee: 'WHEEE!' }
export const GATES = [{ e: '\u{1F986}', t: 'A duck quacks at the gate!' }, { e: '\u{1F45F}', t: 'Wait, my shoe!' }, { e: '\u{1F40C}', t: 'Someone is stuck in the gate!' }]
export const SIGNS = ['GO GO GO!', 'I BET LUNCH ON #{n}', 'SNACKS?', 'NOT AGAIN', 'THAT ONE IS MY COUSIN', 'SLOW AND PROUD']
export const ALL_TEXTS = [...Object.values(LINES), ...Object.values(TEXT), ...GATES.map((g) => g.t), ...SIGNS]

export const SAY = { GAP: 2, LEN: 28, OFF: 14, MAX: 3, EMOTES: 7, PHOTO: 6 }        // a line stays LEN samples (the start line OFF), lines are GAP samples apart; how many lines and emotes; "close" in em

const pickN = (list, n, rnd) => { const a = list.slice(); const out = []; while (a.length && out.length < n) out.push(a.splice(Math.floor(rnd() * a.length), 1)[0]); return out }
const kAt = (r, x) => { const k = r.x.findIndex((v) => v >= x); return k < 0 ? FIELD.N : k }

export function humorOf(f, rnd) {
  const { N } = FIELD
  // Emote bubbles: one per event (shown from the sample where the animal enters the stretch, 8 to 16 samples).
  const all = []
  f.racers.forEach((r) => (r.ev || []).forEach((e) => {
    if (!EMOTE[e.id]) return
    const k0 = Math.max(2, kAt(r, e.x0)); if (k0 > N - 10) return
    all.push({ i: r.i, id: e.id, k0, k1: Math.min(N - 2, k0 + Math.max(8, Math.min(16, kAt(r, e.x1) - k0))) })
  }))
  const emotes = pickN(all, SAY.EMOTES, rnd).sort((a, b) => a.k0 - b.k0 || a.i - b.i).map((e, j) => ({ ...e, j, e: EMOTE[e.id] }))
  // Commentator lines: the ride first (it is the best joke), then events at random, never closer than GAP samples; the first one is the start.
  const cand = []
  if (f.ride && f.ride.k0 != null) cand.push({ type: 'taxi', k: Math.min(N - SAY.LEN - 1, Math.min(Math.max(f.ride.k0 + 2, 3 + SAY.OFF + SAY.GAP), Math.max(f.ride.k0 + 2, (f.ride.k1 || N) - 6))), n: 0 })
  pickN(all, all.length, rnd).forEach((e) => cand.push({ type: e.id, k: Math.min(N - SAY.LEN - 1, e.k0), n: e.i + 1 }))
  const lines = [{ type: 'off', k0: 3, k1: 3 + SAY.OFF, n: 0 }]
  for (const c of cand) {
    if (lines.length > SAY.MAX) break
    if (lines.some((l) => c.k < l.k1 + SAY.GAP && c.k + SAY.LEN > l.k0 - SAY.GAP)) continue          // two bubbles never overlap in time
    lines.push({ type: c.type, k0: c.k, k1: c.k + SAY.LEN, n: c.n })
  }
  lines.sort((a, b) => a.k0 - b.k0); lines.forEach((l, j) => { l.j = j; l.who = j % 2 ? 'parrot' : 'owl'; l.key = l.type === 'off' ? 'off' : l.type })
  // The snail's leap: "WHEEE" over the snail from the leap to a little after the landing.
  const wheee = f.ride && f.ride.k1 != null ? { k0: f.ride.k1, k1: Math.min(N - 1, f.ride.k1 + 12), i: f.ride.snail } : null
  // Photo finish: the top two are within PHOTO em at the line.
  const ends = f.racers.map((r) => r.x[N]); const win = f.racers[f.winner] ? f.racers[f.winner].x[N] : 0
  const second = Math.max(...ends.filter((_, i) => i !== f.winner), -Infinity)
  const photo = Number.isFinite(second) && win - second <= SAY.PHOTO
  const gate = GATES[Math.floor(rnd() * GATES.length)]
  const signs = pickN(SIGNS, 3, rnd).map((t) => ({ t, n: 1 + Math.floor(rnd() * f.racers.length) }))
  return { emotes, lines, wheee, photo, gate, signs, win: f.winner + 1 }
}

// The keyframes (opacity and transform only). One per bubble, named in the element's inline style; they run on the same clock as the race (`rc-anim`).
export function humorCss(h) {
  const { N } = FIELD; const pc = (k) => ((k * 100) / N).toFixed(2)
  const kf = (name, a, b) => `@keyframes ${name}{0%,${pc(a)}%{opacity:0;transform:translateY(0.4em) scale(0.85)}${pc(a + 1.5)}%,${pc(b - 1.5)}%{opacity:1;transform:none}${pc(b)}%,100%{opacity:0;transform:translateY(-0.3em) scale(0.95)}}`
  const out = h.lines.map((l) => kf(`rchl${l.j}`, l.k0, l.k1))
  h.emotes.forEach((e) => out.push(kf(`rche${e.j}`, e.k0, e.k1)))
  if (h.wheee) out.push(kf('rchw', h.wheee.k0, h.wheee.k1))
  return out.join('')
}
export const signWidth = (txt) => Math.min(88, Math.round(txt.length * 4.2 + 9))
