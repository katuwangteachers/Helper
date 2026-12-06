// picker S17, S20: the group skins, the pure part (no React, no DOM). The deal is already decided by groupTools.js; a skin only shows it.
// Show rules and timing are the reference ones (groupDrawTools.js).

export const GSKINS = [
  { id: 'instant', name: 'Instant' },
  { id: 'deal', name: 'Card deal' },
  { id: 'pool', name: 'Pool pull' },
  { id: 'fireworks', name: 'Fireworks' },
]
export const DEFAULT_GSKIN = 'instant'
export const cleanGskin = (v) => (GSKINS.some((s) => s.id === v) ? v : DEFAULT_GSKIN)
export const effectiveGskin = (skin, still) => (still ? 'instant' : cleanGskin(skin))

// One colour per group, so a group is recognised from across the room. Dark enough for white text on it.
export const GROUP_HUES = ['#B3263E', '#2563B8', '#1F8A5B', '#A66A00', '#7A4FB5', '#0E7C8A', '#B83A78', '#C2532A']
export const groupHue = (id) => GROUP_HUES[(Math.max(1, Math.floor(Number(id)) || 1) - 1) % GROUP_HUES.length]

// The shape the show needs: [{ id, name, members: [{ lrn (a unique key), name }] }] from arrays of texts.
export const showGroups = (groups, word) => (groups || []).map((g, gi) => ({ id: gi + 1, name: `${word} ${gi + 1}`, members: g.map((name, mi) => ({ lrn: `${gi}-${mi}`, name })) }))

// How many rounds the show has: as many as the biggest group has members.
export const roundCount = (groups) => Math.max(0, ...(groups || []).map((g) => g.members.length))

// Where a slot is in the show: 'wait' (its round is not here yet), 'fly' (its card is on its way), 'done' (landed). round -1 = the opening shuffle.
export const slotState = (mi, round) => (mi < round ? 'done' : mi === round ? 'fly' : 'wait');

// A learner is out of the pool as soon as their card sets off.
export const inPool = (mi, round) => mi > round;

// Layout of the group cards: [columns, rows].
export function groupGrid(n) {
  if (n <= 1) return [1, 1];
  if (n <= 3) return [n, 1];
  const cols = n <= 6 ? 3 : n <= 8 ? 4 : n <= 10 ? 5 : 6;
  return [cols, Math.ceil(n / cols)];
}

// Timing (milliseconds, at speed 1x). The whole show is held to a few seconds per round so a class of 8 groups never takes minutes.
export const INTRO_MS = 1500;
export const HOLD_MS = 2400;
export const FLIGHT_MS = 1200;
export const STAGGER_MS = 90;       // each group's card sets off a little after the one before it
export const STAGGER_CAP_MS = 640;
export function roundMs(rounds, speed = 1) {
  const sp = Number(speed) > 0 ? Number(speed) : 1;
  const base = Math.max(1300, Math.min(2300, 18000 / Math.max(1, rounds)));
  return Math.round(base / sp);
}
export const staggerMs = (gi) => Math.min(STAGGER_CAP_MS, gi * STAGGER_MS);
export const totalMs = (rounds, speed = 1) => Math.round(INTRO_MS / (Number(speed) > 0 ? Number(speed) : 1)) + rounds * roundMs(rounds, speed);

// A sample deal for Preview: the current plan with names from the list, at most 6 groups of 4.
export function sampleGroups(names, sizes) {
  const pool = names.length ? names : ['A', 'B', 'C', 'D']
  let k = 0
  return (sizes || []).slice(0, 6).map((s) => Array.from({ length: Math.min(4, s) }, () => pool[k++ % pool.length]))
}

export const GSKIN_TEXTS = [...GSKINS.map((s) => s.name), 'The groups are ready', 'Stirring the pool', 'Lighting the fuses', 'Shuffling the deck', 'Round {round} of {rounds}', '{n} items in {g} groups', 'Dealing the groups...', 'Skip', 'Continue']
