// Group skins and their full-screen show (picker S20): ported from the reference GroupDealOverlay.jsx.
// The groups are already dealt by groupTools.js; this only shows it. Items are sent out in rounds, one to every group at the same time.
// Skip / Space / Enter / Esc / a click: the first lands everybody, the second closes.
//   deal: cards are flicked off a shuffled deck, turn over and settle into their group.
//   pool: names drift in a pool; each round's names light up, are plucked out and fly to their groups.
//   fireworks: a rocket climbs for every group, bursts in the night strip and a name card flies out of the sparks.
import SkinDong from '../dong/SkinDong.jsx'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../../components/useDialogFocus.js'
import { useT } from '../../components/LangContext.jsx'
import { speedFactor, mark } from '../pick/skins.js'
import { FLIGHT_MS, GSKINS, HOLD_MS, INTRO_MS, groupGrid, groupHue, inPool, roundCount, roundMs, showGroups, slotState, staggerMs } from './groupSkins.js'
import './groupDeal.css'
import '../pick/leave.css'
import Scene, { hasPlace } from '../pick/scenes/Scene.jsx'
import useLeave from '../pick/useLeave.js'

const DECK_LAYERS = 7;
const hash = (n, m) => (Math.imul(n + 1, 2654435761) >>> 0) % m;
const lerp = (a, b, t) => a + (b - a) * t;
const T = (x, y, rz, ry, s) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${rz.toFixed(1)}deg) perspective(900px) rotateY(${ry}deg) scale(${s})`;
const div = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text != null) e.textContent = text; return e; };
const ID_MIN_EM = 10.6;                                   // the narrowest a name card may get (in em of the groups' font) before the groups use fewer columns
const CARD_EM = 3.3;                                      // a name card is this tall (em): the layout search turns that into the biggest readable names

// One item as a name card: a stripe in the group's colour, a round mark (initials) and the text as it was typed. The same element lands in the slot and is cloned into the flying card, so what flies is exactly what lands.
// The text is fitted by fit() (it sets --nf per card so a long name shrinks instead of being cut off).
function IdCard({ person, tag, color }) {
  const hue = [...String(person.name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span className="gd-id" title={`${person.name} - ${tag}`} style={{ '--hue': hue, '--gc': color }}>
      <span className="gd-id-photo"><em>{mark(person.name)}</em></span>
      <span className="gd-id-txt"><strong className="gd-id-first">{person.name}</strong></span>
    </span>
  );
}

function Show({ groups, style, speed, onDone, tr, fmt, muted }) {
  const def = GSKINS.find((s) => s.id === style);
  const label = tr(def.name);
  const pull = def.id === 'pool';
  const fw = def.id === 'fireworks';
  const sp = Number(speed) > 0 ? Number(speed) : 1;
  const k = 1 / sp;
  const rounds = roundCount(groups);
  const stepMs = roundMs(rounds, sp);
  const total = useMemo(() => (groups || []).reduce((n, g) => n + g.members.length, 0), [groups]);
  const [round, setRound] = useState(-1);                 // -1 opening shuffle, 0..rounds-1 a round on its way, rounds = everybody landed
  const [skipped, setSkipped] = useState(false);
  const [left, setLeft] = useState(total);                // cards still in the deck
  const [landed, setLanded] = useState({});               // group index -> cards that have landed (the number in the group's header counts up)
  const doneRef = useRef(onDone); doneRef.current = onDone;
  const fired = useRef(false);
  const cfg = useRef({}); cfg.current = { groups, pull, fw, k };
  const launch = useRef(null);                            // the night strip the fireworks burst in
  const box = useRef(null);
  const { leaving, start: startLeave } = useLeave(box, { k, onDone: () => doneRef.current(), plate: null, aim: null });
  const close = useCallback(() => { if (fired.current) return; fired.current = true; startLeave(); }, [startLeave]);
  const sky = useRef(null);                               // the layer the flying cards live in
  const groupsEl = useRef(null);
  const deck = useRef(null);
  const stack = useRef(null);
  const slots = useRef({});                               // `${gi}-${mi}` -> chip element
  const pool = useRef({});                                // lrn -> pool chip element
  const live = useRef([]);                                // flights on their way: { timer, anims, els }
  const finished = round >= rounds;
  useDialogFocus(box);

  const cancelAll = useCallback(() => {
    live.current.forEach((f) => { clearTimeout(f.timer); f.anims.forEach((a) => { a.onfinish = null; try { a.cancel(); } catch { /* already gone */ } }); f.els.forEach((e) => e.remove()); });
    live.current = [];
  }, []);
  useEffect(() => cancelAll, [cancelAll]);

  useEffect(() => {
    if (finished) return undefined;
    const lastRound = round === rounds - 1;
    // the last round waits for its cards to land before the "ready" state
    const tail = Math.round((FLIGHT_MS * (fw ? 1.25 : 1) + staggerMs(Math.max(0, (groups || []).length - 1)) + (pull ? 450 : 0) + 250) * k);
    const wait = round < 0 ? Math.round(INTRO_MS / sp) : lastRound ? Math.max(stepMs, tail) : stepMs;
    // The "ready" state (green frames, the summary) must come after the LAST card has really landed, not just when the timer says so:
    // on a slow computer a flight can start late. So after the wait, every flight still on its way is awaited (at most 5 s).
    let off = false; let cap = 0; let poll = 0
    const next = () => { if (!off) setRound((r) => r + 1) }
    const t = setTimeout(() => {
      if (!lastRound) { next(); return }
      cap = setTimeout(next, 5000)
      const settle = () => {
        const flights = live.current
        if (flights.some((f) => !f.anims.length)) { poll = setTimeout(settle, 80); return }          // a card has not taken off yet
        const run = flights.flatMap((f) => f.anims).filter((a) => a.playState === 'running' || a.playState === 'pending')
        if (!run.length) { clearTimeout(cap); next(); return }
        Promise.all(run.map((a) => a.finished.catch(() => null))).then(() => { clearTimeout(cap); poll = setTimeout(next, 60) })    // a beat for the landed chips to show
      }
      settle()
    }, wait);
    return () => { off = true; clearTimeout(t); clearTimeout(cap); clearTimeout(poll) };
  }, [round, finished, stepMs, sp, k, rounds, groups, pull, fw]);
  useEffect(() => {
    if (!finished) return undefined;
    const t = setTimeout(close, skipped ? 600 : Math.round(HOLD_MS / sp));
    return () => clearTimeout(t);
  }, [finished, skipped, sp, close]);

  // Make everything fit, with the NAMES as big as the room allows. Every layout is tried: how many groups sit side by side (--cols) and how many name
  // cards sit side by side inside a group (--mc). A name card has a fixed height in em, so for a layout the biggest font that still fits is
  //   fH = the height of the groups area / the height the layout needs at font 1     (everything inside the groups is in em, so it scales together)
  //   fW = the card width in px / the width a name needs (ID_MIN_EM)                  (a card must stay wide enough for its text)
  // and the layout with the biggest min(fH, fW) wins: 5 groups of 7 get one wide card per row (names ~30px on a 1080p screen), 12 groups get smaller ones.
  // Last, every card's text is measured and shrunk (--nf) when a long name would not fit, so nothing is ever cut off.
  const fit = useCallback(() => {
    const ov = box.current; const gr = groupsEl.current;
    if (!ov || !gr || !gr.children.length) return;
    const list = cfg.current.groups || [];
    const n = list.length;
    const total = Math.max(1, list.reduce((t, g) => t + g.members.length, 0));
    const maxMembers = Math.max(1, ...list.map((g) => g.members.length));
    const MIN_F = 0.35; const MAX_F = 2.2;
    const px0 = parseFloat(getComputedStyle(ov).fontSize) || 16;          // the groups' font is px0 * f
    const apply = (f, cols, mc) => { gr.style.setProperty('--gfit', f.toFixed(3)); gr.style.setProperty('--cols', String(cols)); gr.style.setProperty('--mc', String(mc)); };
    const needed = () => {
      const boxes = Array.from(gr.children).map((c) => c.getBoundingClientRect());
      return Math.max(...boxes.map((r) => r.bottom)) - Math.min(...boxes.map((r) => r.top));
    };
    const slotWidth = () => { const el = gr.querySelector('.gd-slot'); return el ? el.getBoundingClientRect().width : 0; };
    const have = gr.clientHeight;
    if (!have) return;

    let best = null;
    for (let cols = 1; cols <= Math.min(n, 6); cols += 1) {
      for (let mc = 1; mc <= Math.min(maxMembers, 3); mc += 1) {
        apply(1, cols, mc);
        const need1 = needed(); if (!need1) continue;
        let f = Math.min(MAX_F, Math.max(MIN_F, (have / need1) * 0.985));       // the biggest font that fits the height
        for (let i = 0; i < 2; i += 1) {                                         // ...kept small enough for the card width (the width depends a little on the font: paddings are in em)
          apply(f, cols, mc);
          const w = slotWidth(); if (!w) break;
          f = Math.max(MIN_F, Math.min(f, w / (ID_MIN_EM * px0)));
        }
        const empty = list.reduce((t, g) => t + Math.ceil(g.members.length / mc) * mc - g.members.length, 0);
        const score = f * (1 - 0.12 * (empty / (empty + total)));                // empty places cost a little: a tidy layout beats a ragged one of the same size
        if (!best || score > best.score) best = { cols, mc, f, score };
      }
    }
    if (!best) { apply(MIN_F, Math.min(n, 3), 1); return; }
    apply(best.f, best.cols, best.mc);
    for (let i = 0; i < 8 && needed() > have + 1 && best.f > MIN_F; i += 1) { best.f = Math.max(MIN_F, best.f * 0.96); apply(best.f, best.cols, best.mc); }    // a last safety margin

    // names: shrink a card's text when its longest line is wider than the room it has
    Array.from(gr.querySelectorAll('.gd-id-txt')).forEach((t) => {
      t.style.removeProperty('--nf'); t.classList.remove('is-wrap');
      const room = t.clientWidth; if (!room) return;
      const wide = Math.max(...Array.from(t.children).map((c) => c.scrollWidth));
      if (wide <= room) return;
      const k = room / wide;
      if (k >= 0.7) t.style.setProperty('--nf', k.toFixed(3));
      else { t.classList.add('is-wrap'); t.style.setProperty('--nf', '0.8'); }          // very long: two lines at 80%
    });
  }, []);
  useLayoutEffect(() => {
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit, groups, pull]);

  // One card leaves for its group. Measured at the moment it sets off (the pool chips are drifting, so a round-start measurement would be stale).
  // The flying card is the learner's ID card at its landing size, scaled down at the start (deck card / pool chip) and up to full size on arrival.
  const takeoff = useCallback((entry, rd, gi, person) => {
    const { pull: isPull, fw: isFw, k: kk } = cfg.current;
    const skyEl = sky.current; const chip = slots.current[`${gi}-${rd}`];
    const src = isPull ? pool.current[person.lrn] : isFw ? launch.current : deck.current;
    const idEl = chip && chip.querySelector('.gd-id');
    if (!skyEl || !chip || !src || !idEl) return;
    const a = src.getBoundingClientRect(); const b = chip.getBoundingClientRect();
    const nG = Math.max(1, (cfg.current.groups || []).length);
    // fireworks: the burst happens in the night strip, above the group's own column (a little off to the side, a little different in height)
    const bx = isFw ? a.left + a.width * ((gi + 0.5) / nG) + (hash(gi + rd * 7, 9) - 4) * 0.012 * a.width : 0;
    const by = isFw ? a.top + a.height * (0.28 + hash(gi * 5 + rd * 3, 40) / 100) : 0;
    const cx = b.left + b.width / 2; const cy = b.top + b.height / 2;
    const dx = (isFw ? bx : a.left + a.width / 2) - cx; const dy = (isFw ? by : a.top + a.height / 2) - cy;
    const dist = Math.hypot(dx, dy);
    const lift = Math.min(170, 50 + dist * 0.16);
    const spin = (((gi * 37) % 21) - 10) * 1.2;
    const dur = Math.round(FLIGHT_MS * (isFw ? 1.25 : 1) * kk);
    const s0 = isPull ? Math.min(0.5, (a.width / b.width) * 0.8) : Math.min(1, a.width / b.width);
    const fwPath = () => [                                // invisible while the rocket climbs, then the card appears at the burst and flies to its slot at its own size
      { offset: 0, transform: T(dx, dy, 0, 0, 1), opacity: 0 },
      { offset: 0.34, transform: T(dx, dy, 0, 0, 1), opacity: 0, easing: 'ease-out' },
      { offset: 0.4, transform: T(dx, dy - 6, spin * 0.3, 0, 1), opacity: 1, easing: 'cubic-bezier(.4,0,.3,1)' },
      { offset: 0.64, transform: T(dx * 0.6, dy * 0.6 - lift * 0.3, spin * 0.6, 0, 1), opacity: 1, easing: 'cubic-bezier(.3,0,.3,1)' },
      { offset: 0.86, transform: T(dx * 0.08, dy * 0.08 - lift * 0.05, -spin * 0.3, 0, 1), opacity: 1, easing: 'ease-out' },
      { offset: 1, transform: T(0, 0, 0, 0, 1), opacity: 1 },
    ];
    const path = (ry, ghost) => {
      const r0 = ghost ? 0 : ry;                          // ghosts are flat: only the card turns over
      const turn = (v) => (ghost ? 0 : v);
      const sc = isPull ? [s0, s0 * 1.5, lerp(s0, 1, 0.5) * 1.4, 1.14, 1] : [1, 1, 1, 1, 1];       // Pool pull grows a chip into a card; Card deal: the card keeps the deck card's size and shape for the whole flight
      return [
        { offset: 0, transform: T(dx, dy, spin * 0.2, r0, sc[0]), easing: 'cubic-bezier(.3,0,.3,1)' },
        { offset: 0.13, transform: T(dx * 0.97, dy * 0.97 - (isPull ? 10 : 14), spin * 0.5, r0, sc[1]), easing: 'cubic-bezier(.4,0,.4,1)' },
        { offset: 0.52, transform: T(dx * 0.42, dy * 0.42 - lift, spin, isPull ? 0 : turn(90), sc[2]), easing: 'cubic-bezier(.3,0,.3,1)' },
        { offset: 0.82, transform: T(dx * 0.05, dy * 0.05 - lift * 0.12, -spin * 0.3, isPull ? 0 : turn(6), sc[3]), easing: 'ease-out' },
        { offset: 1, transform: T(0, 0, 0, 0, sc[4]) },
      ].map((f, i) => ({ ...f, ...(ghost ? { opacity: [0, 0.2, 0.14, 0.05, 0][i] } : isPull ? { opacity: [0, 1, 1, 1, 1][i] } : {}) }));
    };
    const opts = { duration: dur, fill: 'both', easing: 'linear' };
    const els = []; const anims = [];
    const isDeal = !isPull && !isFw;
    const fs = getComputedStyle(chip).fontSize;           // the groups' font size: a flying card (Pool pull, Fireworks) is drawn at the same size as the landed one
    // Card deal: the card that leaves the deck IS a deck card: it keeps the deck card's exact size and shape (and its font size) all the way, so nothing stretches or shrinks on the way.
    const deckFs = isDeal && deck.current ? getComputedStyle(deck.current).fontSize : fs;
    const place = (e) => { e.style.fontSize = isDeal ? deckFs : fs; e.style.left = `${cx}px`; e.style.top = `${cy}px`; e.style.width = `${isDeal ? a.width : b.width}px`; e.style.height = `${isDeal ? a.height : b.height}px`; };

    // a soft trail behind the card
    (isFw ? [] : [1, 2]).forEach((i) => {
      const g = div(`gd-ghost${isPull ? ' is-pull' : ''}`); place(g);
      skyEl.appendChild(g); els.push(g);
      anims.push(g.animate(path(isPull ? 0 : 180, true), { ...opts, delay: Math.round(i * 55 * kk) }));
    });

    const fly = div(`gd-fly ${isPull ? 'is-pull' : isFw ? 'is-fw' : 'is-deal'}`); place(fly);
    if (!isPull && !isFw) fly.appendChild(div('gd-fb gd-cardback'));
    const face = idEl.cloneNode(true); if (isDeal) face.classList.add('is-fly');       // the name side of a deck-shaped card: photo above, name under it
    fly.appendChild(face);
    skyEl.appendChild(fly); els.push(fly);
    if (isDeal) {                                         // the card melts into the landed name card at the end. The fade is on the two FACES, never on .gd-fly: an opacity animation on the flipping element flattens its 3D, and the back would show the name (mirrored) from the start
      Array.from(fly.children).forEach((f) => anims.push(f.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.78 }, { opacity: 0, offset: 1 }], { duration: dur, easing: 'linear', fill: 'both' })));
    }
    const main = fly.animate(isFw ? fwPath() : path(isPull ? 0 : 180, false), opts);
    anims.push(main);
    if (isFw) {
      const hue = (gi * 67 + rd * 29) % 360;
      const col = cfg.current.groups[gi] ? groupHue(cfg.current.groups[gi].id) : '#F3DFB5';
      const rise = Math.max(120, window.innerHeight - by + 30);
      const bd = Math.round(dur * 0.34);
      const rocket = div('gd-rocket'); rocket.style.left = `${bx}px`; rocket.style.top = `${by}px`; rocket.style.fontSize = fs;
      skyEl.appendChild(rocket); els.push(rocket);
      anims.push(rocket.animate([
        { transform: `translate(-50%, 0) translateY(${rise}px)`, opacity: 0, offset: 0 },
        { transform: `translate(-50%, 0) translateY(${rise * 0.88}px)`, opacity: 1, offset: 0.08 },
        { transform: 'translate(-50%, 0) translateY(0)', opacity: 1, offset: 0.92 },
        { transform: 'translate(-50%, 0) translateY(0)', opacity: 0, offset: 1 },
      ], { duration: bd, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'both' }));
      const flash = div('gd-flash'); flash.style.left = `${bx}px`; flash.style.top = `${by}px`; flash.style.fontSize = fs;
      skyEl.appendChild(flash); els.push(flash);
      anims.push(flash.animate([
        { transform: 'translate(-50%,-50%) scale(0.2)', opacity: 0, offset: 0 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.95, offset: 0.25 },
        { transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0, offset: 1 },
      ], { duration: Math.round(dur * 0.4), delay: bd, easing: 'ease-out', fill: 'both' }));
      const colors = ['#FFFFFF', '#F3DFB5', col, `hsl(${hue} 90% 68%)`, `hsl(${(hue + 40) % 360} 95% 62%)`];
      const reach = Math.max(60, Math.min(150, a.height * 1.1));
      const N = 18;
      for (let i = 0; i < N; i += 1) {
        const sp = div('gd-spark'); sp.style.left = `${bx}px`; sp.style.top = `${by}px`; sp.style.fontSize = fs; sp.style.background = colors[i % colors.length]; sp.style.color = colors[i % colors.length];
        skyEl.appendChild(sp); els.push(sp);
        const ang = (i / N) * Math.PI * 2 + hash(i + gi, 7) * 0.05;
        const r = reach * (0.55 + hash(i * 3 + gi + rd, 10) / 18);
        const x = Math.cos(ang) * r; const y = Math.sin(ang) * r;
        anims.push(sp.animate([
          { transform: 'translate(-50%,-50%) translate(0,0) scale(1)', opacity: 0, offset: 0 },
          { transform: `translate(-50%,-50%) translate(${x * 0.6}px,${y * 0.6}px) scale(1)`, opacity: 1, offset: 0.2 },
          { transform: `translate(-50%,-50%) translate(${x}px,${y + reach * 0.45}px) scale(0.2)`, opacity: 0, offset: 1 },
        ], { duration: Math.round(dur * 0.55), delay: bd, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' }));
      }
    }
    if (isPull) {                                         // the name is plucked out of the pool with a ripple and turns into its ID card
      const ring = div('gd-ripple'); ring.style.left = `${a.left + a.width / 2}px`; ring.style.top = `${a.top + a.height / 2}px`;
      skyEl.appendChild(ring); els.push(ring);
      anims.push(ring.animate([{ transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0.9 }, { transform: 'translate(-50%,-50%) scale(3.2)', opacity: 0 }], { duration: Math.round(650 * kk), easing: 'ease-out', fill: 'both' }));
      src.classList.add('is-gone');
    } else if (stack.current) {                           // the deck gives a little when a card is flicked off it
      stack.current.animate([{ transform: 'none' }, { transform: 'translate(0, 0.22em) rotate(-0.8deg)' }, { transform: 'none' }], { duration: Math.round(220 * kk), easing: 'ease-out' });
    }
    setLeft((l) => Math.max(0, l - 1));
    entry.els.push(...els); entry.anims.push(...anims);
    if (isDeal) entry.timer = setTimeout(() => chip.classList.add('is-landed'), Math.round(dur * 0.8));      // the landed card is already there when the flying one has melted away
    main.onfinish = () => { chip.classList.add('is-landed'); els.forEach((e) => e.remove()); setLanded((m) => ({ ...m, [gi]: (m[gi] || 0) + 1 })); };
  }, []);

  // Round starts: queue every group's card (a little after the one before it; Pool pull first lets the chosen names glow for a moment).
  useLayoutEffect(() => {
    if (round < 0 || round >= rounds) return;
    const { groups: gs, pull: isPull, k: kk } = cfg.current;
    const lead = isPull ? 450 * kk : 0;
    (gs || []).forEach((g, gi) => {
      const person = g.members[round]; if (!person) return;
      const entry = { timer: 0, anims: [], els: [] };
      entry.timer = setTimeout(() => takeoff(entry, round, gi, person), Math.round(lead + staggerMs(gi) * kk));
      live.current.push(entry);
    });
  }, [round, rounds, takeoff]);

  const advance = useCallback(() => {
    if (!finished) { cancelAll(); setSkipped(true); setLeft(0); setRound(rounds); } else close();
  }, [finished, rounds, cancelAll, close]);
  useEffect(() => {
    const onKey = (e) => {
      if (![' ', 'Enter', 'Escape', 'n', 'N'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) advance();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advance]);

  const everyone = useMemo(() => (groups || []).flatMap((g) => g.members.map((p, mi) => ({ p, mi }))), [groups]);
  const [cols] = groupGrid((groups || []).length);
  const title = finished ? tr('The groups are ready') : round < 0 ? tr(pull ? 'Stirring the pool' : fw ? 'Lighting the fuses' : 'Shuffling the deck') : fmt('Round {round} of {rounds}', { round: Math.min(round + 1, rounds), rounds });
  const summary = fmt('{n} items in {g} groups', { n: total, g: (groups || []).length });
  const layersShown = left <= 0 ? 0 : Math.max(1, Math.ceil((left / Math.max(1, total)) * DECK_LAYERS));

  return (
    <div ref={box} tabIndex={-1} className={`gd-ov gd-${pull ? 'pull' : def.id}${hasPlace(pull ? 'pool' : fw ? 'fireworks' : 'deal') ? ' has-place' : ''}`} style={{ '--k': k, '--cols': cols }} data-state={finished ? 'done' : round < 0 ? 'intro' : 'deal'} data-leave={leaving ? '' : undefined} role="dialog" aria-modal="true" aria-label={label} onClick={advance}>
      <Scene skin={pull ? 'pool' : fw ? 'fireworks' : 'deal'} phase={finished ? 'reveal' : 'play'} />
      <div className="gd-bg" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37 + 9) % 100}%`, '--s': `${3 + (i % 4) * 2}px`, '--t': `${7 + (i % 5) * 2}s`, '--dl': `${-i * 1.1}s` }} />)}</div>
      <p className="gd-title"><span>{label}</span> {title}</p>

      {fw ? (
        <div className="gd-night" ref={launch} aria-hidden="true">
          {Array.from({ length: 26 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37 + 11) % 100}%`, '--y': `${(i * 53 + 7) % 92}%`, '--d': `${(i % 5) * 0.5}s`, '--z': `${2 + (i % 3)}px` }} />)}
          <p className="gd-sum">{summary}</p>
        </div>
      ) : pull ? (
        <ul className="gd-pool" aria-hidden="true">
          {everyone.map(({ p, mi }, idx) => (
            <li key={p.lrn} ref={(el) => { if (el) pool.current[p.lrn] = el; }}
              className={`gd-pchip${inPool(mi, round) ? '' : ' is-out'}${slotState(mi, round) === 'fly' ? ' is-lit' : ''}${round < 0 ? ' is-stir' : ''}`}
              style={{ '--i': idx % 9, '--dx': `${(hash(idx, 7) - 3) * 0.14}em`, '--dy': `${(hash(idx + 3, 5) - 2) * 0.16}em`, '--dr': `${hash(idx + 5, 7) - 3}deg`, '--dur': `${3.2 + hash(idx + 1, 30) / 10}s` }} title={p.name}>{mark(p.name)}</li>
          ))}
          <li className="gd-sum" aria-hidden="true">{summary}</li>
        </ul>
      ) : (
        <div className={`gd-deck${left <= 0 ? ' is-empty' : ''}`} ref={deck} aria-hidden="true">
          <div className="gd-stack" ref={stack}>
            {Array.from({ length: DECK_LAYERS }, (_, n) => DECK_LAYERS - 1 - n).map((o) => (
              <i key={o} className={`gd-cardback${o >= layersShown ? ' is-gone' : ''}`} style={{ '--o': o, '--sg': o % 2 ? 1 : -1 }} />
            ))}
          </div>
          <b className="gd-deck-n">{left}</b>
          <p className="gd-sum">{summary}</p>
        </div>
      )}

      <div className="gd-groups" ref={groupsEl}>
        {(groups || []).map((g, gi) => (
          <section key={g.id} className={`gd-group${finished || (landed[gi] || 0) >= g.members.length ? ' is-full' : ''}`} aria-label={g.name} style={{ '--gi': gi, '--gc': groupHue(g.id) }}>
            <h3><span>{g.name}</span> <small>{finished ? g.members.length : `${landed[gi] || 0}/${g.members.length}`}</small></h3>
            <ol>
              {g.members.map((p, mi) => (
                <li key={p.lrn} className={`gd-slot is-${slotState(mi, round)}`} style={{ '--mi': mi }}>
                  <span ref={(el) => { if (el) slots.current[`${gi}-${mi}`] = el; }} className="gd-chip">
                    <IdCard person={p} tag={g.name} color={groupHue(g.id)} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <div className="gd-sky" ref={sky} aria-hidden="true" />
      <SkinDong kind="groups" skin={def.id} phase={finished ? 'reveal' : 'play'} muted={muted} />
      <p className="dong-said" role="status">{finished ? tr('The groups are ready') : tr('Dealing the groups...')}</p>
      <button type="button" className="gd-btn" onClick={(e) => { e.stopPropagation(); advance(); }}>{tr(finished ? 'Continue' : 'Skip')} <kbd>Space</kbd></button>
    </div>
  );
}

// `play` = { skin, speed, groups: string[][], word, key }. `onDone` is called once, when the show closes.
export default function GroupSkinOverlay({ play, onDone, muted = false }) {
  const tr = useT()
  // In browser full screen only the full screen element is painted, so the show goes inside it. Chosen once, so it never restarts.
  const [host] = useState(() => document.fullscreenElement || document.body)
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const groups = useMemo(() => showGroups(play.groups, tr(play.word)), [play.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(<Show key={play.key} groups={groups} style={play.skin} speed={1 / speedFactor(play.speed)} onDone={onDone} tr={tr} fmt={fmt} muted={muted} />, host)
}
