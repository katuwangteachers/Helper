// picker S9a: what Dong says on the stage (pure; no React, no DOM, no Dong picture).
// English text is the key; Filipino goes in lib/lang.js. Warm, short, never blames, at most 2 lines per comment.
// Rules: volume (on / important / off), M mutes, no spoilers before the reveal, at most 2 comments per draw, variants rotate by a seed.

export const MAX_PER_DRAW = 2

// event -> { important, mood, lines[] }. {item} {n} {size} {round} {rounds} are filled by sayLine().
export const EVENTS = {
  ready:       { important: false, mood: 'hello',  lines: ['Ready when you are.', 'Whenever you like.', 'All set. Press pick.'] },
  empty:       { important: true,  mood: 'worry',  lines: ['The list is empty. Add some items first.', 'Nothing to pick from yet. Try Edit list.'] },
  few:         { important: true,  mood: 'worry',  lines: ['I need at least {n} items switched on.', 'Switch on at least {n} items, please.'] },
  drawing:     { important: false, mood: 'busy',   lines: ['Hmm... who will it be?', 'Let me think...', 'Round and round we go...'] },
  almost:      { important: false, mood: 'busy',   lines: ['Almost there...', 'Just a moment...'] },
  result:      { important: true,  mood: 'happy',  lines: ["And it's {item}!", '{item}! There we are.', 'The pick is {item}.'] },
  last:        { important: false, mood: 'happy',  lines: ['That was the last one. Fresh round!', 'Everyone has had a turn. Starting over.'] },
  repeats:     { important: false, mood: 'point',  lines: ['Repeats are on, so anyone can come up again.'] },
  putBack:     { important: false, mood: 'hello',  lines: ['Put back. It can be picked again.', 'Back in the pile it goes.'] },
  groupsDealt: { important: true,  mood: 'happy',  lines: ['{n} groups of {size}. Neat!', '{n} groups, {size} each. All done!'] },
  groupsUneven: { important: true, mood: 'happy', lines: ['{n} groups of {small} or {size}. Neat!'] },
  dealing:     { important: false, mood: 'busy',   lines: ['Round {round} of {rounds}'] },
  swapped:     { important: false, mood: 'point',  lines: ['Swapped!', 'Done. They traded places.'] },
  dups:        { important: false, mood: 'point',  lines: ['Some items are the same. Remove duplicates?', 'I see the same item more than once.'] },
  phone:       { important: false, mood: 'hello',  lines: ['Phone connected.', 'Your phone is linked.'] },
}

// S22c: what Dong cheers while a skin plays. Never the picked name or a person (no spoilers). Rotated by a counter, shown only at volume On and not muted.
export const CHEER = {
  pick: ['Spin it, spin it!', 'Ooh, who will it be?', 'Here it comes!', 'Go, go, go!'],
  pickDone: ['Woohoo!', 'There we are!', 'What a pick!'],
  groups: ['Teams are filling up!', 'Wow, look at them go!', 'Dealing, dealing, dealing!'],
  groupsDone: ['Yay! All done!', 'Look at those teams!'],
  // per skin (S22d): the lines fit what the skin shows. Key 'pick:<skin>' / 'pickDone:<skin>' / 'groups:<style>' / 'groupsDone:<style>'. Still never the picked name.
  'pick:slot': ['Pull the lever!', 'The reels are spinning...', 'Come on, lucky pick!'],
  'pickDone:slot': ['Jackpot!', 'Ding, ding, ding!'],
  'pick:roulette': ['Round and round it goes...', 'Where will the ball land?', 'Place your bets!'],
  'pickDone:roulette': ['The ball has landed!', 'Right on the pocket!'],
  'pick:card': ['Shuffling the cards...', 'Which card will it be?', 'Pick a card, any card!'],
  'pickDone:card': ['Flip! The card is revealed!', 'Card turned! Look!'],
  'pick:gacha': ['Turn the crank!', 'The capsules are tumbling...', 'What is inside?'],
  'pickDone:gacha': ['Pop! Open the capsule!', 'A capsule for you!'],
  'pick:claw': ['Steady... steady...', 'Reach for it, claw!', 'Don\'t drop it!'],
  'pickDone:claw': ['Got it! Prize time!', 'The claw did it!'],
  'pick:scratch': ['Scratch, scratch, scratch!', 'Something is hiding under there...', 'Almost scratched off!'],
  'pickDone:scratch': ['All scratched off!', 'Look what was hiding!'],
  'pick:balls': ['The balls are bouncing!', 'Mix them up!', 'Which ball will roll out?'],
  'pickDone:balls': ['Out rolls the lucky ball!', 'A ball rolled out!'],
  'pick:spotlight': ['The spotlight is searching...', 'Who is in the light?', 'Slowing down...'],
  'pickDone:spotlight': ['Right in the spotlight!', 'The light stops here!'],
  'pick:chest': ['Follow the chest!', 'Keep your eyes open!', 'Which chest has it?'],
  'pickDone:chest': ['Open sesame! Treasure!', 'The chest is open!'],
  'pick:race': ['And they are off!', 'Look at them run!', 'Who will cross the line first?'],
  'pickDone:race': ['We have a winner!', 'What a finish!'],
  'pick:balloon': ['Pop, pop, pop!', 'The balloons are bursting!', 'Only one is left...'],
  'pickDone:balloon': ['The last balloon burst!', 'POP! There it is!'],
  'groups:deal': ['Dealing the cards!', 'One card for every team!', 'Shuffle, shuffle, deal!'],
  'groupsDone:deal': ['All the cards are dealt!', 'Every team has its cards!'],
  'groups:pool': ['Stirring the pool...', 'Pulling names out!', 'Splash! Another one out!'],
  'groupsDone:pool': ['The pool is empty!', 'Everyone is in a team!'],
  'groups:fireworks': ['Lighting the fuses!', 'Boom! Look at the sky!', 'Sparkle, sparkle!'],
  'groupsDone:fireworks': ['What a show! Teams ready!', 'The grand finale!'],
}
export const cheerShows = (volume = 'on') => volume !== 'off'   // Off hides Dong in the skin; Only important shows him without a bubble
// The key for a skin: 'pick:slot', 'pickDone:claw', 'groups:pool'... A skin with no lines of its own uses the general ones ('pick', 'groupsDone').
export const cheerKey = (base, skin) => (skin && CHEER[`${base}:${skin}`] ? `${base}:${skin}` : base)
export function cheerLine(kind, { volume = 'on', muted = false } = {}, { n = 0, tr = (x) => x } = {}) {
  const l = CHEER[kind]
  if (!l || muted || volume !== 'on') return null
  return tr(l[Math.abs(Math.trunc(n)) % l.length])
}

// Events that would name the picked item. They may only be said after the reveal.
const NAMES_ITEM = new Set(['result'])
// A line must never carry the item before the reveal: the {item} slot is refused while drawing.
export const hasItemSlot = (event) => (EVENTS[event]?.lines || []).some((l) => l.includes('{item}'))

export const VOLUMES = ['on', 'important', 'off']

// Should Dong speak now? state = { volume, muted, phase: 'idle'|'drawing'|'revealed', spoken: comments so far in this draw }
export function mayTalk(event, state = {}) {
  const e = EVENTS[event]
  if (!e) return false
  const { volume = 'on', muted = false, phase = 'idle', spoken = 0 } = state
  if (muted || volume === 'off') return false
  if (volume === 'important' && !e.important) return false
  if (NAMES_ITEM.has(event) && phase !== 'revealed') return false      // no spoilers
  if (phase === 'drawing' && !['drawing', 'almost', 'dealing'].includes(event)) return false // only show comments during the show
  if (spoken >= MAX_PER_DRAW && event !== 'result' && event !== 'groupsDealt') return false  // the result is always allowed
  return true
}

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? '' : String(v[k])))

// The text and mood for an event, or null when Dong keeps quiet. `seed` rotates the variants (e.g. the minute).
// `tr` is the app's translate function (English key -> Filipino); default keeps English.
export function sayLine(event, state = {}, { seed = 0, vars = {}, tr = (x) => x } = {}) {
  if (!mayTalk(event, state)) return null
  const e = EVENTS[event]
  if (hasItemSlot(event) && (vars.item === undefined || String(vars.item).trim() === '')) return null
  const line = e.lines[Math.abs(Math.trunc(seed)) % e.lines.length]
  const v = { ...vars }
  if (v.item !== undefined) v.item = String(v.item).slice(0, 40)
  return { event, mood: e.mood, text: fill(tr(line), v) }
}

// Which problem to voice for the current list (the same words as the stage message).
export function problemEvent({ mode, total, on }) {
  if (!total) return { event: 'empty', vars: {} }
  const need = mode === 'groups' ? 2 : 1
  if (on < need) return { event: 'few', vars: { n: need } }
  return null
}

// Every English line a translator must cover (for lang.js and the Filipino test).
export const allKeys = () => [...Object.values(EVENTS).flatMap((e) => e.lines), ...Object.values(CHEER).flat()]

// What he says when nothing is happening: the problem if there is one, else "ready".
export const baseEvent = (s) => problemEvent(s) || { event: 'ready', vars: {} }

// The M key mutes or wakes him, but never while typing in a field, with Ctrl/Alt/Meta held, or with a pop-up open.
export function muteKeyOk(e, dialogOpen = false) {
  if (!e || (e.key !== 'm' && e.key !== 'M') || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing || dialogOpen) return false
  const el = e.target
  return !(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName || '')))
}
