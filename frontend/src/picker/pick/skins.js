// picker S12: the skin framework, the pure part (no React, no DOM). Plan section 4.2.
// A skin only shows the draw; the result is already decided by draw.js. Reduced motion, Calm and Effects Off always give the Instant plate.

export const SKINS = [
  { id: 'instant', name: 'Instant', ms: 0 },
  { id: 'slot', name: 'Slot machine', ms: 3400 },
  { id: 'roulette', name: 'Classic roulette', ms: 5600 },
  { id: 'card', name: 'Card flip', ms: 4800 },
  { id: 'gacha', name: 'Gacha capsule', ms: 3400 },
  { id: 'claw', name: 'Claw machine', ms: 4400 },
  { id: 'scratch', name: 'Scratch card', ms: 3600 },
  { id: 'balls', name: 'Lottery balls', ms: 4200 },
  { id: 'spotlight', name: 'Spotlight', ms: 3600 },
  { id: 'chest', name: 'Treasure chest', ms: 4000 },
  { id: 'race', name: 'Race', ms: 15000 },
  { id: 'balloon', name: 'Balloon pop', ms: 3600 },
]
export const SPEEDS = [
  { id: 'slow', name: 'Slow', ms: 6000, factor: 1.5, hold: 4000 },
  { id: 'normal', name: 'Normal', ms: 4000, factor: 1, hold: 3200 },
  { id: 'fast', name: 'Fast', ms: 2500, factor: 0.65, hold: 2600 },
]
export const DEFAULT_SKIN = 'instant'
export const DEFAULT_SPEED = 'normal'
export const REVEAL_MS = 3200       // Pick one: how long the revealed name stays up before the overlay closes by itself

export const cleanSkin = (v) => (SKINS.some((s) => s.id === v) ? v : DEFAULT_SKIN)
export const cleanSpeed = (v) => (SPEEDS.some((s) => s.id === v) ? v : DEFAULT_SPEED)
export const speedMs = (v) => SPEEDS.find((s) => s.id === cleanSpeed(v)).ms

// The skin that really plays: Instant when motion is not allowed.
export const effectiveSkin = (skin, still) => (still ? 'instant' : cleanSkin(skin))

// How long the revealed name stays up at the chosen speed (never under 2.6 s, so a name can be read).
export const holdMs = (v) => SPEEDS.find((s) => s.id === cleanSpeed(v)).hold

// How long a skin plays at the chosen speed, and the factor every CSS duration is multiplied by (--k).
export const speedFactor = (v) => SPEEDS.find((s) => s.id === cleanSpeed(v)).factor
// How long (seconds at Normal speed) a skin's OWN ending takes after the reveal starts: the capsule opens, the slip lands, the lid lifts...
// The name plate, the confetti and Dong's cheer wait for it, so the name comes out of the skin and never ahead of it.
export const REVEAL_LEAD = { slot: 1.5, roulette: 0.8, card: 0.9, gacha: 2.2, claw: 1.3, scratch: 0.8, balls: 1.5, spotlight: 0.6, chest: 2.1, race: 0.6, balloon: 1.3 }
export const leadMs = (skin, speed, skipped = false) => Math.round((REVEAL_LEAD[skin] || 0) * 1000 * speedFactor(speed) * (skipped ? 0.35 : 1))
export const playMs = (skin, speed) => Math.round(SKINS.find((s) => s.id === cleanSkin(skin)).ms * speedFactor(speed))

// ---- seeded randomness (visual layout only) ---------------------------------------------------------------------
export function hashSeed(text) {
  let h = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const otherNames = (people, name) => Array.from(new Set((people || []).filter((n) => n && n !== name)));

// `n` names for the picture (cards, claw tags, race lanes): the called learner once, the rest are classmates. Fewer than n when the
// class is small. `w` = where the called learner sits in the list.
export function lineup(people, name, n, rnd) {
  const others = shuffled(otherNames(people, name), rnd).slice(0, Math.max(0, n - 1));
  const w = Math.floor(rnd() * (others.length + 1));
  return { list: [...others.slice(0, w), name, ...others.slice(w)], w };
}

// The order a spotlight visits the tiles: `steps` hops, never the same tile twice in a row, ending exactly on tile `w`.
export function hopPath(count, w, steps, rnd) {
  if (count <= 1) return [w];
  const out = [];
  let prev = -1;
  for (let i = 0; i < steps - 1; i += 1) {
    let k = prev;
    for (let tries = 0; tries < 20 && (k === prev || (i === steps - 2 && k === w)); tries += 1) k = Math.floor(rnd() * count);
    if (k === prev) k = (prev + 1) % count;
    out.push(k);
    prev = k;
  }
  out.push(w);
  return out;
}


// `max` names for a picture, at least `min` places: the called learner exactly once, classmates once each, and when the class is
// too small the empty places are `null` (the picture shows a number there). `w` = where the called learner sits.
export function slots(people, name, max, min, rnd) {
  const { list, w } = lineup(people, name, max, rnd);
  while (list.length < min) list.push(null);
  return { list, w };
}
export const WHEEL_MIN = 12;
export const WHEEL_MAX = 24;
export const wheelSlots = (people, name, rnd) => slots(people, name, WHEEL_MAX, WHEEL_MIN, rnd);

// Angle (degrees, clockwise) the roulette wheel turns to so that pocket `w` ends exactly under the pointer at the top.
export function wheelEnd(count, w, turns) {
  return turns * 360 - ((w + 0.5) * 360) / count;
}

// A slot reel: `len` names to scroll past, ending so that the called learner sits on the middle row (index len - 3, with two
// names below). No name is next to itself when there are at least two other learners.
export function reelStrip(people, name, len, rnd) {
  const others = shuffled(otherNames(people, name), rnd);
  const out = [];
  let i = 0;
  while (out.length < len - 3) {
    if (!others.length) { out.push(name); continue; }
    let pick = others[i % others.length];
    i += 1;
    if (pick === out[out.length - 1] && others.length > 1) { pick = others[i % others.length]; i += 1; }
    out.push(pick);
  }
  out.push(name);
  for (let k = 0; k < 2; k += 1) {
    if (!others.length) { out.push(name); continue; }
    let pick = others[(i + k) % others.length];
    if (pick === out[out.length - 1] && others.length > 1) pick = others[(i + k + 1) % others.length];
    out.push(pick);
  }
  return { list: out, w: len - 3 };
}

// The route of the shell game: `swaps` swaps of two of `count` chests. pos[c][s] = the slot chest c stands in after swap s
// (s = 0 is the start). Always a permutation, never swaps a slot with itself.
export function shellSwaps(count, swaps, rnd) {
  const pos = Array.from({ length: count }, (_, c) => [c]);
  const at = Array.from({ length: count }, (_, c) => c);          // at[slot] = chest standing there
  for (let s = 0; s < swaps; s += 1) {
    const a = Math.floor(rnd() * count);
    let b = Math.floor(rnd() * (count - 1));
    if (b >= a) b += 1;
    const t = at[a]; at[a] = at[b]; at[b] = t;
    for (let slot = 0; slot < count; slot += 1) pos[at[slot]].push(slot);
  }
  return pos;
}

// ---- lottery blower physics (visual only) ----------------------------------------------------------------------
// Balls live in a circle of radius R (any unit); y grows downwards. A blower under the pile throws them up, gravity pulls them back.
export function makeBalls(count, R, r, rnd) {
  const balls = [];
  let guard = 0;
  while (balls.length < count && guard < 4000) {
    guard += 1;
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * (R - r);
    const x = Math.cos(a) * d; const y = Math.sin(a) * d;
    if (balls.every((b) => (b.x - x) ** 2 + (b.y - y) ** 2 >= (2 * r) ** 2)) balls.push({ x, y, vx: (rnd() * 2 - 1) * 6, vy: (rnd() * 2 - 1) * 6, a: rnd() * 360, va: (rnd() * 2 - 1) * 240 });
  }
  while (balls.length < count) balls.push({ x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0 });
  return balls;
}
export function stepBalls(balls, dt, R, r, rnd) {
  const steps = Math.max(1, Math.ceil(dt / 0.012));
  const h = dt / steps;
  const vmax = R * 2.2;
  for (let s = 0; s < steps; s += 1) {
    for (const b of balls) {
      b.vy += R * 1.5 * h;                                           // gravity
      if (b.y > -R * 0.15) { b.vy -= R * (2.4 + rnd() * 2.2) * h; b.vx += (rnd() * 2 - 1) * R * 3 * h; }   // blower
      b.x += b.vx * h; b.y += b.vy * h; b.a += b.va * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > vmax) { b.vx = (b.vx / sp) * vmax; b.vy = (b.vy / sp) * vmax; }
      const d = Math.hypot(b.x, b.y);
      if (d > R - r) {                                               // wall: bounce back in
        const nx = b.x / d; const ny = b.y / d;
        b.x = nx * (R - r); b.y = ny * (R - r);
        const dot = b.vx * nx + b.vy * ny;
        if (dot > 0) { b.vx -= 1.8 * dot * nx; b.vy -= 1.8 * dot * ny; b.va += (b.vx * ny - b.vy * nx) * 20; }
      }
    }
    for (let i = 0; i < balls.length; i += 1) {
      for (let j = i + 1; j < balls.length; j += 1) {
        const p = balls[i]; const q = balls[j];
        const dx = q.x - p.x; const dy = q.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < 2 * r) {
          const nx = dx / dist; const ny = dy / dist;
          const push = (2 * r - dist) / 2;
          p.x -= nx * push; p.y -= ny * push; q.x += nx * push; q.y += ny * push;
          const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
          if (rel < 0) { p.vx += rel * nx * 0.95; p.vy += rel * ny * 0.95; q.vx -= rel * nx * 0.95; q.vy -= rel * ny * 0.95; }
        }
      }
    }
    for (const b of balls) {                                         // a push between two balls must never carry one through the wall
      const d = Math.hypot(b.x, b.y);
      if (d > R - r) { b.x = (b.x / d) * (R - r); b.y = (b.y / d) * (R - r); }
    }
  }
  return balls;
}

// Seeded confetti for the reveal: every piece's angle, distance, spin and delay.
export function confettiPieces(count, rnd) {
  return Array.from({ length: count }, (_, i) => ({
    i, x: Math.round((rnd() * 2 - 1) * 46), up: Math.round(18 + rnd() * 28), spin: Math.round((rnd() * 2 - 1) * 900),
    d: Math.round(rnd() * 260), t: Math.round(1500 + rnd() * 1300), w: 0.5 + rnd() * 0.6, h: 0.8 + rnd() * 0.9, shape: i % 3,
  }));
}

import { HABITATS, TERRAIN } from './raceField.js'
// Race: the place (habitat) is chosen under the Style row and kept on this device; its animals run in it (see raceField.js).
export { HABITATS, DEFAULT_PLACE, cleanPlace, cleanRacers, TERRAIN } from './raceField.js'

// The short mark on a card, ball or tag: a short item (a number, "Ana") as it is, a longer one by its first and last initials.
export function mark(text) {
  const w = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (!w.length) return '?'
  if (w.length === 1 && Array.from(w[0]).length <= 3) return w[0]
  const one = (s) => Array.from(s)[0].toUpperCase()
  return w.length === 1 ? one(w[0]) : one(w[0]) + one(w[w.length - 1])
}

// Every English text the skins and their controls show (the Filipino test checks them).
export const SKIN_TEXTS = ['LUCKY PICK', 'SCRATCH HERE', 'SCRATCH & WIN', 'PRIZE', 'Continue', 'Picked', 'Who will it be?', 'Choosing...', 'Style', 'Speed', 'Preview', 'Skip', 'Calm and Effects off show the plain name plate.', 'Place', 'Racers', 'Plot twist', ...SKINS.map((s) => s.name), ...SPEEDS.map((s) => s.name), ...HABITATS.map((h) => h.name), ...Object.values(TERRAIN).map((t) => t.name)]
