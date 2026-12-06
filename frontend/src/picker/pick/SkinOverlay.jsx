// Pick one skins and their full-screen overlay (picker S19): ported from the reference RecitationOverlay.jsx.
// The pick is already decided by draw.js; a skin only plays a show that lands on it. Layouts are seeded from the text and the play key.
// Two phases: 'play' and 'reveal'. Skip / Space / Enter / Esc / a click jumps to the reveal, a second one closes.
import SkinDong from '../dong/SkinDong.jsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../../components/useDialogFocus.js'
import { useT } from '../../components/LangContext.jsx'
import SkinIcon from './skinIcons.jsx'
import RaceView from './RaceView.jsx'
import Scene, { hasPlace } from './scenes/Scene.jsx'
import { DomeArt, BodyArt, Knob } from './art/CapsuleArt.jsx'
import { CabinetArt, ClawHub, Joystick } from './art/ClawArt.jsx'
import ScratchArt from './art/ScratchArt.jsx'
import { DrumArt, PipeArt, TrayArt } from './art/BallsArt.jsx'
import LampArt from './art/LampArt.jsx'
import TicketArt from './art/TicketArt.jsx'
import { BoxArt, LidArt, HeapArt, LockArt } from './art/ChestArt.jsx'
import BalloonArt from './art/BalloonArt.jsx'
import SlotArt from './art/SlotArt.jsx'
import { CardBackArt, CardFaceArt } from './art/CardArt.jsx'
import useLeave from './useLeave.js'
import {
  SKINS, holdMs, leadMs, confettiPieces, hashSeed, hopPath, lineup, makeBalls, mark, reelStrip, seeded, shellSwaps,
  shuffled, slots, speedFactor, stepBalls, wheelEnd, wheelSlots,
} from './skins.js'
import './recitation.css'
import './race.css'
import './leave.css'
import './art/art.css'
import './art/art4.css'

const PAL = ['#B08D57', '#F3DFB5', '#4682DC', '#2E62AA', '#8FB8F0', '#8C6B3E', '#2EA05A', '#E8C98A'];
const pal = (name) => PAL[hashSeed(name) % PAL.length];
const first = (n) => String(n || '').split(/\s+/)[0];
const rng = (seq, name, tag) => seeded(hashSeed(`${seq}|${name}|${tag}`));
const tag = (n, i) => (n ? mark(n) : String(i + 1));
const em = (v) => `${Math.round(v * 100) / 100}em`;

/* ---------------------------------------------------------------- shared reveal effects */
function Confetti({ name, seq }) {
  const bits = useMemo(() => confettiPieces(54, rng(seq, name, 'confetti')), [name, seq]);
  return (
    <div className="rk-confetti" aria-hidden="true">
      {bits.map((b) => (
        <i key={b.i} className={`rk-cf s${b.shape}`} style={{ '--x': `${b.x}vw`, '--up': `${b.up}vh`, '--spin': `${b.spin}deg`, '--d': `${b.d}ms`, '--t': `${b.t}ms`, '--w': `${b.w}em`, '--h': `${b.h}em`, '--c': PAL[b.i % PAL.length] }} />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- 1. slot machine */
const SYMS = ['★', '♛', '♦', '✦', '●', '♣'];
function Slot({ name, people, seq, phase }) {
  const tr = useT();
  const lay = useMemo(() => {
    const r = rng(seq, name, 'slot');
    const strip = reelStrip(people, name, 26, r);
    const side = () => {
      const list = [];
      for (let i = 0; i < 16; i += 1) {
        let s = SYMS[Math.floor(r() * SYMS.length)];
        if (s === list[list.length - 1]) s = SYMS[(SYMS.indexOf(s) + 1) % SYMS.length];
        list.push(s);
      }
      list[13] = SYMS[0];                         // the middle row ends on the star on both sides
      return list;
    };
    return { strip, left: side(), right: side() };
  }, [people, name, seq]);
  return (
    <div className="rk-slot">
      <SlotArt />
      <div className="rk-slot-top">{tr('LUCKY PICK')}</div>
      <div className="rk-slot-lights" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
      <div className="rk-slot-reels">
        <div className="rk-reel side"><div className="rk-strip fx" style={{ '--w': 13, '--f': 0.72 }}>{lay.left.map((s, i) => <div key={i} className="rk-row"><span>{s}</span></div>)}</div></div>
        <div className="rk-reel mid"><div className="rk-strip fx" style={{ '--w': lay.strip.w, '--f': 0.94 }}>{lay.strip.list.map((n, i) => <div key={i} className="rk-row"><span>{n}</span></div>)}</div></div>
        <div className="rk-reel side"><div className="rk-strip fx" style={{ '--w': 13, '--f': 0.84 }}>{lay.right.map((s, i) => <div key={i} className="rk-row"><span>{s}</span></div>)}</div></div>
        <b className="rk-slot-line" aria-hidden="true" />
        <i className="rk-slot-glass" aria-hidden="true" />
      </div>
      <div className="rk-slot-lever fx" aria-hidden="true"><i /></div>
      <div className="rk-slot-tray" aria-hidden="true"><span /><span /><span /></div>
      {phase === 'reveal' && <b className="rk-slot-slip" aria-hidden="true"><em>{mark(name)}</em></b>}
      {phase === 'reveal' && <span className="rk-coins rk-slot-coins" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--x': `${((i * 37) % 29) - 14}em`, '--up': `${4 + ((i * 7) % 6)}em`, '--d': `${(i % 8) * 70}ms`, '--s': 0.8 + (i % 4) * 0.12 }} />)}</span>}
    </div>
  );
}

/* ---------------------------------------------------------------- 2. classic roulette */
const CX = 200;
const polar = (r, deg) => { const a = ((deg - 90) * Math.PI) / 180; return [CX + r * Math.cos(a), CX + r * Math.sin(a)]; };
const wedge = (i, n, r1, r2) => {
  const a0 = (i * 360) / n; const a1 = ((i + 1) * 360) / n;
  const [x1, y1] = polar(r2, a0); const [x2, y2] = polar(r2, a1); const [x3, y3] = polar(r1, a1); const [x4, y4] = polar(r1, a0);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r2} ${r2} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}L${x3.toFixed(2)} ${y3.toFixed(2)}A${r1} ${r1} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)}Z`;
};
function Roulette({ name, people, seq, phase }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'roul');
    const { list, w } = wheelSlots(people, name, r);
    return { list, w, turns: 6 + Math.floor(r() * 2) };
  }, [people, name, seq]);
  const n = lay.list.length;
  const end = wheelEnd(n, lay.w, lay.turns);
  const win = phase === 'reveal';
  return (
    <div className={`rk-rl${win ? ' is-win' : ''}`} style={{ '--wend': `${end}deg`, '--oend': `${-360 * (lay.turns + 3)}deg` }} aria-hidden="true">
      <svg aria-hidden="true" className="rk-rl-bowl" viewBox="0 0 400 400">
        <defs>
          <radialGradient id="rkBowl" cx="50%" cy="50%" r="50%"><stop offset="86%" stopColor="#0A1A30" /><stop offset="93%" stopColor="#173A5E" /><stop offset="100%" stopColor="#0A1A30" /></radialGradient>
          <radialGradient id="rkWood" cx="50%" cy="50%" r="50%"><stop offset="86%" stopColor="#5b3a1e" /><stop offset="94%" stopColor="#8a5a2e" /><stop offset="100%" stopColor="#3b2412" /></radialGradient>
          <linearGradient id="rkBrass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFB5" /><stop offset="0.45" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></linearGradient>
        </defs>
        <circle cx="200" cy="200" r="199" fill="url(#rkBrass)" />
        <circle cx="200" cy="200" r="190" fill="url(#rkWood)" />
        {Array.from({ length: 48 }, (_, i) => { const [x1, y1] = polar(173, i * 7.5); const [x2, y2] = polar(189, i * 7.5 + 3); return <path key={`g${i}`} d={`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`} stroke="#000" strokeWidth="1.2" opacity=".22" />; })}
        <circle cx="200" cy="200" r="181" fill="none" stroke="url(#rkBrass)" strokeWidth="2" opacity=".9" />
        {[0, 90, 180, 270].map((a) => { const [x, y] = polar(180, a + 45); return <path key={`d${a}`} d="M0 -9L5 0L0 9L-5 0Z" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a + 45})`} fill="url(#rkBrass)" stroke="#6F5430" strokeWidth="1" />; })}
        <path d="M60 110A150 150 0 0 1 150 52" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".16" />
        <circle cx="200" cy="200" r="172" fill="none" stroke="rgba(243,223,181,.35)" strokeWidth="1.5" />
        {Array.from({ length: 36 }, (_, i) => { const [x, y] = polar(195, i * 10); return <circle key={i} cx={x} cy={y} r="2.1" fill="#F3DFB5" opacity="0.85" />; })}
      </svg>
      <svg aria-hidden="true" className="rk-rl-wheel fx" viewBox="0 0 400 400">
        <defs>
          <radialGradient id="rkTurret" cx="38%" cy="32%" r="80%"><stop offset="0" stopColor="#F3DFB5" /><stop offset="0.55" stopColor="#B08D57" /><stop offset="1" stopColor="#6F5430" /></radialGradient>
        </defs>
        <circle cx="200" cy="200" r="170" fill="#0A1A30" />
        {lay.list.map((nm, i) => (
          <path key={i} d={wedge(i, n, 104, 168)} className={`rk-rl-pocket ${i % 2 ? 'b' : 'a'}${win && i === lay.w ? ' is-win' : ''}`} />
        ))}
        {lay.list.map((nm, i) => {
          const c = ((i + 0.5) * 360) / n; const [x, y] = polar(138, c);
          return <text key={`t${i}`} x={x} y={y} transform={`rotate(${c} ${x} ${y})`} textAnchor="middle" dominantBaseline="central" className={`rk-rl-txt ${i % 2 ? 'b' : 'a'}${win && i === lay.w ? ' is-win' : ''}`} fontSize={n > 18 ? 14 : 16.5}>{tag(nm, i)}</text>;
        })}
        {lay.list.map((nm, i) => { const [x1, y1] = polar(104, (i * 360) / n); const [x2, y2] = polar(168, (i * 360) / n); return <line key={`l${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#B08D57" strokeWidth="1.6" />; })}
        <circle cx="200" cy="200" r="168" fill="none" stroke="url(#rkTurret)" strokeWidth="5" />
        <circle cx="200" cy="200" r="104" fill="url(#rkTurret)" stroke="#6F5430" strokeWidth="2" />
        <circle cx="200" cy="200" r="86" fill="none" stroke="rgba(15,36,64,.28)" strokeWidth="1.5" />
        {[0, 90, 180, 270].map((a) => { const [x1, y1] = polar(30, a); const [x2, y2] = polar(84, a); const [bx, by] = polar(84, a); return (<g key={a}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#F3DFB5" strokeWidth="7" strokeLinecap="round" /><circle cx={bx} cy={by} r="8" fill="#0F2440" stroke="#F3DFB5" strokeWidth="2.5" /></g>); })}
        <circle cx="200" cy="200" r="26" fill="#0F2440" stroke="#F3DFB5" strokeWidth="4" />
        <circle cx="200" cy="200" r="10" fill="url(#rkTurret)" />
      </svg>
      <div className="rk-rl-orbit fx"><i className="rk-rl-ball fx" /></div>
      <svg aria-hidden="true" className="rk-rl-pointer" viewBox="0 0 40 40"><path d="M20 38 L6 6 Q20 -2 34 6 Z" fill="url(#rkBrass)" stroke="#0F2440" strokeWidth="2" /></svg>
    </div>
  );
}

/* ---------------------------------------------------------------- 3. card flip */
function Cards({ name, people, seq, phase }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'cards');
    const { list, w } = lineup(people, name, 5, r);
    return { list, w, mv: list.map(() => [Math.round((r() * 2 - 1) * 16), Math.round((r() * 2 - 1) * 16)]), spin: list.map(() => Math.round((r() * 2 - 1) * 30)) };
  }, [people, name, seq]);
  const mid = (lay.list.length - 1) / 2;
  return (
    <div className="rk-cards" aria-hidden="true">
      {lay.list.map((n, i) => (
        <div key={i} className={`rk-card${phase === 'reveal' ? (i === lay.w ? ' is-win' : ' is-dim') : ''}`} style={{ '--i': i, '--cx': em((mid - i) * 10.6), '--dx': em(lay.mv[i][0]), '--dx2': em(lay.mv[i][1]), '--r0': `${lay.spin[i]}deg` }}>
          <div className="rk-card-in">
            <div className="rk-card-back"><CardBackArt /></div>
            <div className="rk-card-front"><CardFaceArt i={i} /><span>{mark(n)}</span><small>{first(n)}</small></div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- 4. gacha capsule */
function Capsule({ name, seq, phase }) {
  const bits = useMemo(() => {
    const r = rng(seq, name, 'cap');
    return Array.from({ length: 16 }, (_, i) => ({ x: 12 + r() * 64, y: 30 + r() * 52, c: PAL[i % PAL.length], d: -r() * 2, t: 0.5 + r() * 0.8, a: Math.round(r() * 360), dx: Math.round((r() * 2 - 1) * 30) / 10, dy: -(2 + r() * 4) }));
  }, [name, seq]);
  return (
    <div className="rk-cap" aria-hidden="true">
      <div className="rk-dome fx"><div className="rk-dome-in">
        {bits.map((b, i) => <i key={i} className="rk-pill" style={{ left: `${b.x}%`, top: `${b.y}%`, '--c': b.c, '--d': `${b.d}s`, '--t': `${b.t}s`, '--a': `${b.a}deg`, '--dx': em(b.dx), '--dy': em(b.dy) }} />)}
        <i className="rk-pill pick fx" style={{ '--c': pal(name) }} />
      </div><DomeArt /></div>
      <div className="rk-cap-body">
        <BodyArt />
        <span className="rk-crank"><Knob /></span><span className="rk-coinslot" />
        <span className="rk-chute"><i className="rk-flap" /></span>
      </div>
      <div className="rk-cap-base" />
      {phase === 'reveal' && (
        <div className="rk-cap-out" style={{ '--c': pal(name) }}>
          <i className="rk-co-top" /><i className="rk-co-bot" /><i className="rk-co-flash" />
          <span className="rk-co-sparks">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--a': `${i * 30}deg` }} />)}</span>
          <b className="rk-slip"><em>{mark(name)}</em></b>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- 5. claw machine */
function Claw({ name, people, seq }) {
  const tr = useT();
  const lay = useMemo(() => {
    const r = rng(seq, name, 'claw');
    const { list, w } = lineup(people, name, 7, r);
    return { list, w, tilt: list.map(() => Math.round((r() * 2 - 1) * 12)), lift: list.map(() => Math.round(r() * 14) / 10) };
  }, [people, name, seq]);
  const at = (i) => (lay.list.length > 1 ? 23 + (i / (lay.list.length - 1)) * 53 : 50);
  return (
    <div className="rk-claw-box" style={{ '--wx': `${at(lay.w)}%`, '--jd': at(lay.w) >= 50 ? 1 : -1 }} aria-hidden="true">
      <CabinetArt />
      <div className="rk-claw-led">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
      <div className="rk-rail" />
      <i className="rk-claw-shadow" />
      <div className="rk-claw fx">
        <i className="rk-rope fx" />
        <div className="rk-head">
          <ClawHub />
          <i className="rk-arm m"><u /></i><i className="rk-arm l fx"><u /></i><i className="rk-arm r fx"><u /></i>
          <b className={`rk-held fx k${lay.w % 3}`}><em>{mark(name)}</em></b>
        </div>
      </div>
      <div className="rk-pile">
        {lay.list.map((n, i) => <b key={i} className={`rk-tag k${i % 3}${i === lay.w ? ' is-win fx' : ''}`} style={{ left: `${at(i)}%`, '--tilt': `${lay.tilt[i]}deg`, '--lift': em(lay.lift[i]) }}><em>{mark(n)}</em></b>)}
      </div>
      <i className="rk-claw-glass" />
      <div className="rk-claw-chute"><span>{tr('PRIZE')}</span></div>
      <div className="rk-deck"><Joystick /></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 6. scratch card */
// The full item name sits under the foil, letter by letter; the coin scratches one letter at a time, left to right, line by line.
export function wrapName(text, max = 12) {
  const chars = [...String(text || '').trim()]
  const t = chars.length > 48 ? `${chars.slice(0, 47).join('')}…` : chars.join('')
  const lines = []
  let cur = ''
  t.split(/\s+/).filter(Boolean).forEach((w) => {
    if (cur && [...cur].length + 1 + [...w].length > max) { lines.push(cur); cur = w } else cur = cur ? `${cur} ${w}` : w
  })
  if (cur) lines.push(cur)
  const longest = Math.max(1, ...lines.map((l) => [...l].length))
  const size = Math.max(2.2, Math.min(8, 40 / (longest * 0.64), 15 / (Math.max(1, lines.length) * 1.12)))
  return { lines, size: Math.round(size * 100) / 100 }
}
function Scratch({ name, seq, phase, ms, hold }) {
  const tr = useT();
  const here = tr('SCRATCH HERE');
  const cv = useRef(null);
  const coin = useRef(null);
  const flk = useRef(null);
  const nameEl = useRef(null);
  const live = useRef(true);
  const { lines, size } = useMemo(() => wrapName(name), [name]);
  useEffect(() => {
    const c = cv.current;
    if (!c) return undefined;
    live.current = true;
    const end = hold ? hold() : () => {};                                               // the reveal waits until the last letter is scratched
    const W = 880; const H = 520;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const r = rng(seq, name, 'foil');
    const gr = g.createLinearGradient(0, 0, W, H);
    ['#7f97b4', '#dfe8f3', '#a9bbd1', '#eef3fa', '#8aa1bd', '#cfdbea', '#7f97b4'].forEach((col, i, a) => gr.addColorStop(i / (a.length - 1), col));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const hol = g.createLinearGradient(0, H, W, 0);                                   // a faint rainbow sheen, like holographic foil
    ['rgba(255,120,160,.13)', 'rgba(255,220,120,.12)', 'rgba(120,220,200,.13)', 'rgba(120,160,255,.13)', 'rgba(200,140,255,.12)', 'rgba(255,120,160,.1)'].forEach((col, i, a) => hol.addColorStop(i / (a.length - 1), col));
    g.fillStyle = hol; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1700; i += 1) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.12 + r() * 0.3})` : `rgba(15,36,64,${0.04 + r() * 0.1})`; g.fillRect(r() * W, r() * H, 2 + r() * 4, 2 + r() * 4); }
    for (let i = 0; i < 90; i += 1) { const x = r() * W; const y = r() * H; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x - 5, y - 0.8, 10, 1.6); g.fillRect(x - 0.8, y - 5, 1.6, 10); }   // glints
    g.lineWidth = 8; g.strokeStyle = 'rgba(255,255,255,.55)'; g.strokeRect(4, 4, W - 8, H - 8);   // bevelled edge
    g.lineWidth = 8; g.strokeStyle = 'rgba(15,36,64,.18)'; g.strokeRect(12, 12, W - 24, H - 24);
    g.strokeStyle = 'rgba(15,36,64,0.10)'; g.lineWidth = 3;
    for (let x = -H; x < W; x += 46) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); }
    g.fillStyle = 'rgba(15,36,64,0.5)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 74px Georgia, serif';
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(here, W / 2 - 2, H / 2 - 12, W - 60);    // embossed: light edge, dark edge, then the text
    g.fillStyle = 'rgba(15,36,64,.22)'; g.fillText(here, W / 2 + 2, H / 2 - 8, W - 60);
    g.fillStyle = 'rgba(15,36,64,0.5)'; g.fillText(here, W / 2, H / 2 - 10, W - 60);
    g.font = '600 34px system-ui, sans-serif'; g.fillText('✦  ✦  ✦', W / 2, H / 2 + 62);
    g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.fillStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round';
    // one box per letter, in canvas pixels (layout offsets: the card's entry animation does not change them)
    const face = c.parentElement && c.parentElement.querySelector('.rk-scr-face');
    const scale = face && face.clientWidth ? W / face.clientWidth : 1;
    const boxes = Array.from((nameEl.current && nameEl.current.querySelectorAll('b:not(.sp)')) || []).map((el) => {
      let x = 0; let y = 0; let o = el;
      while (o && o !== face) { x += o.offsetLeft; y += o.offsetTop; o = o.offsetParent; }
      return { x: x * scale, y: y * scale, w: el.offsetWidth * scale, h: el.offsetHeight * scale };
    });
    const n = boxes.length;
    const clip = (b) => { g.save(); g.beginPath(); g.rect(b.x - 3, b.y - 10, b.w + 6, b.h + 20); g.clip(); };
    const P = (b, f) => { const v = 1 - Math.abs(1 - 2 * ((f * 2.5) % 1)); return [b.x - 8 + (b.w + 16) * f, b.y - 4 + (b.h + 8) * v]; };
    const total = Math.max(300, ms * 0.9);
    const t0 = performance.now();
    let done = 0; let lf = 0; let raf = 0;
    const frame = (now) => {
      if (!live.current || !n) return;
      const t = Math.max(0, Math.min(1, (now - t0) / total));
      const pos = t * n; const k = Math.min(n - 1, Math.floor(pos)); const f = t >= 1 ? 1 : pos - k;
      while (done < k) { clip(boxes[done]); g.fillRect(boxes[done].x - 6, boxes[done].y - 12, boxes[done].w + 12, boxes[done].h + 24); g.restore(); done += 1; lf = 0; }
      const b = boxes[k];
      clip(b); g.lineWidth = Math.max(34, b.h * 0.55); g.beginPath();
      const [sx, sy] = P(b, lf); g.moveTo(sx, sy);
      for (let s = lf; s < f; s += 0.03) { const [x, y] = P(b, s); g.lineTo(x, y); }
      const [ex, ey] = P(b, f); g.lineTo(ex, ey); g.stroke();
      if (t >= 1) g.fillRect(b.x - 6, b.y - 12, b.w + 12, b.h + 24);
      g.restore();
      lf = f;
      if (flk.current) { flk.current.style.left = `${(ex / W) * 100}%`; flk.current.style.top = `${(ey / H) * 100}%`; }
      if (coin.current) { coin.current.style.left = `${(ex / W) * 100}%`; coin.current.style.top = `${(ey / H) * 100}%`; coin.current.style.transform = `translate(-50%, -50%) rotate(${Math.sin(t * 90) * 14}deg)`; }
      if (t < 1) raf = requestAnimationFrame(frame); else end();
    };
    raf = requestAnimationFrame(frame);
    return () => { live.current = false; cancelAnimationFrame(raf); end(); };
  }, [name, seq, ms, here, hold]);
  useEffect(() => { if (phase === 'reveal') live.current = false; }, [phase]);
  return (
    <div className="rk-scratch" aria-hidden="true">
      <i className="rk-scr-glow" />
      <div className="rk-scr-card">
        <ScratchArt serial={String(100000 + (hashSeed(`${seq}|${name}`) % 900000))} />
        <div className="rk-scr-face">
          <small>{tr('SCRATCH & WIN')}</small>
          <p ref={nameEl} className="rk-scr-name" style={{ fontSize: `${size}em` }}>
            {lines.map((ln, li) => <span key={li} className="rk-scr-line">{[...ln].map((ch, ci) => (ch === ' ' ? <b key={ci} className="sp">{'\u00a0'}</b> : <b key={ci}>{ch}</b>))}</span>)}
          </p>
          <em>{'✦ ✦ ✦'}</em>
        </div>
        <canvas ref={cv} className="rk-scr-foil" />
        <span ref={flk} className="rk-flakes">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--fx': `${((i * 5) % 9) - 4}em`, '--d': `${-(i * 0.17).toFixed(2)}s`, '--t': `${0.9 + (i % 3) * 0.25}s` }} />)}</span>
        <i ref={coin} className="rk-coin" />
        <i className="rk-scr-shine" />
      </div>
      {phase === 'reveal' && <span className="rk-foil-burst">{Array.from({ length: 20 }, (_, i) => <i key={i} style={{ '--a': `${i * 18 + (i % 3) * 5}deg`, '--r': `${8 + (i % 4) * 3}em`, '--d': `${(i % 5) * 40}ms` }} />)}</span>}
    </div>
  );
}

/* ---------------------------------------------------------------- 7. lottery balls */
const DR = 13;           // drum radius (em)
const BR = 2.45;         // ball radius (em)
function Balls({ name, people, seq, phase }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'balls');
    const { list, w } = slots(people, name, 12, 8, r);
    return { list, w, c: list.map((_, i) => PAL[i % PAL.length]) };
  }, [people, name, seq]);
  const els = useRef([]);
  const sim = useRef(null);
  const live = useRef(true);
  const [out, setOut] = useState(null);
  useEffect(() => {
    live.current = true;
    const r = rng(seq, name, 'phys');
    const balls = makeBalls(lay.list.length, DR, BR, r);
    sim.current = balls;
    const draw = () => balls.forEach((b, i) => { const el = els.current[i]; if (el) el.style.transform = `translate(${b.x.toFixed(2)}em, ${b.y.toFixed(2)}em) rotate(${b.a.toFixed(0)}deg)`; });
    draw();
    let last = performance.now(); let raf = 0;
    const frame = (now) => {
      if (!live.current) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      stepBalls(balls, dt, DR, BR, r);
      draw();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { live.current = false; cancelAnimationFrame(raf); };
  }, [lay, name, seq]);
  useEffect(() => {
    if (phase !== 'reveal') return;
    live.current = false;
    const b = sim.current && sim.current[lay.w];
    setOut({ x: b ? b.x : 0, y: b ? b.y : 0 });
  }, [phase, lay.w]);
  return (
    <div className={`rk-balls${out ? ' is-out' : ''}`} aria-hidden="true">
      <div className="rk-drum-wrap">
        <div className="rk-drum">
          <div className="rk-cage fx" />
          <div className="rk-jets">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ '--i': i }} />)}</div>
          {lay.list.map((n, i) => (
            <b key={i} ref={(el) => { els.current[i] = el; }} className={`rk-ball${out && i === lay.w ? ' is-gone' : ''}`} style={{ '--c': lay.c[i] }}><em>{tag(n, i)}</em></b>
          ))}
          <DrumArt />
          <i className="rk-drum-shine" />
        </div>
        <div className="rk-pipe"><PipeArt /></div>
      </div>
      <div className="rk-tray"><TrayArt /></div>
      {out && <b className="rk-ball-out" style={{ '--c': pal(name), '--sx': em(out.x), '--sy': em(out.y) }}><em>{mark(name)}</em></b>}
    </div>
  );
}

/* ---------------------------------------------------------------- 8. spotlight */
function Spotlight({ name, people, seq, phase, ms, hold }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'spot');
    const { list, w } = lineup(people, name, 40, r);
    return { list, w, path: hopPath(list.length, w, 22, r) };
  }, [people, name, seq]);
  const [hist, setHist] = useState([-1, -1, -1]);
  const box = useRef(null);
  const tiles = useRef([]);
  const [aim, setAim] = useState({ a: 0, s: 0.6 });
  useEffect(() => {                                        // the lamp swings to the lit tile: angle and cone length (transform only)
    const el = tiles.current[hist[0]]; const b = box.current;
    if (!el || !b) return;
    const em = parseFloat(getComputedStyle(b).fontSize) || 16;
    const lx = b.clientWidth / 2;                           // the lamp hangs from the pole and swings about its top (0, 0), the lens and the cone sit on the same axis, so aim that axis at the tile
    const dx = el.offsetLeft + el.offsetWidth / 2 - lx; const dy = el.offsetTop + el.offsetHeight / 2;
    setAim({ a: Math.round((Math.atan2(dx, dy) * 180) / Math.PI * 10) / 10, s: Math.max(0.2, Math.min(1.6, (Math.hypot(dx, dy) - 7 * em) / (60 * em))) });   // the cone starts 7em down the axis
  }, [hist]);
  useEffect(() => {
    if (phase === 'reveal') { setHist([lay.w, -1, -1]); return undefined; }
    const end = hold ? hold() : () => {};                    // the reveal waits for the lamp to land on the last tile
    let i = 0; let t;
    const slow = ms / 3600;                                  // 1 at normal speed
    const step = () => {
      const k = lay.path[i];
      setHist((h) => [k, h[0], h[1]]);
      i += 1;
      if (i < lay.path.length) t = setTimeout(step, (50 + (i / lay.path.length) ** 2.2 * 230) * slow); else t = setTimeout(end, 350 * slow);
    };
    step();
    return () => { clearTimeout(t); end(); };
  }, [phase, lay, ms, hold]);
  return (
    <div ref={box} className="rk-spot" aria-hidden="true" style={{ '--aim': `${aim.a}deg`, '--len': aim.s }}>
      <div className="rk-lamp"><LampArt /><i className="rk-lamp-cone" /></div>
      {lay.list.map((n, i) => (
        <div key={i} ref={(el) => { tiles.current[i] = el; }} className={`rk-tile${hist[0] === i ? ' is-hot' : hist[1] === i ? ' is-t1' : hist[2] === i ? ' is-t2' : ''}${phase === 'reveal' ? (i === lay.w ? ' is-win' : ' is-dim') : ''}`}>
          <span><TicketArt /><em>{mark(n)}</em></span><small>{first(n)}</small>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- 9. treasure chest (shell game) */
const SLOT_EM = 20;
function Chest({ name, seq, phase }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'chest');
    const w = Math.floor(r() * 3);
    const pos = shellSwaps(3, 6, r);
    const vars = pos.map((p, c) => {
      const o = {};
      for (let j = 0; j <= 12; j += 1) {
        const sw = Math.floor(j / 2);                          // even j = arrived after swap sw, odd j = halfway through swap sw + 1
        const here = (p[sw] - c) * SLOT_EM;
        const nxt = (p[Math.min(6, sw + 1)] - c) * SLOT_EM;
        const half = j % 2 === 1;
        const moving = half && nxt !== here;
        o[`--x${j}`] = em(half ? (here + nxt) / 2 : here);
        o[`--y${j}`] = moving ? (nxt > here ? em(-5) : em(1.2)) : '0em';
        o[`--s${j}`] = moving ? (nxt > here ? 1.06 : 0.92) : 1;
      }
      return o;
    });
    return { w, vars, coins: Array.from({ length: 16 }, () => ({ x: Math.round((r() * 2 - 1) * 90) / 10, up: 8 + Math.round(r() * 80) / 10, d: Math.round(r() * 200), s: 0.7 + r() * 0.5 })) };
  }, [name, seq]);
  return (
    <div className="rk-chests" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className={`rk-chest fx${phase === 'reveal' ? (i === lay.w ? ' is-win' : ' is-dim') : ''}`} style={{ '--i': i, ...lay.vars[i] }}>
          {i === lay.w && <i className="rk-beam" />}
          {i === lay.w && <b className="rk-scroll"><em>{mark(name)}</em></b>}
          {i === lay.w && phase === 'reveal' && <span className="rk-coins">{lay.coins.map((c, k) => <i key={k} style={{ '--x': em(c.x), '--up': em(c.up), '--d': `${c.d}ms`, '--s': c.s }} />)}</span>}
          <div className="rk-chest-in fx">
            {i === lay.w && <i className="rk-inside" />}
            <div className="rk-box"><BoxArt /><i className="rk-lock"><LockArt /></i></div>
            <HeapArt />
            <div className="rk-lid"><LidArt /></div>
          </div>
          <i className="rk-chest-shadow" />
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- 10. race: see RaceView.jsx */
const Race = RaceView

/* ---------------------------------------------------------------- 11. balloon pop */
// Nine balloons rise and bob. Then they pop one by one, faster and faster (each one swells and wobbles, then bursts into bits), until a single balloon is left.
// That one swells and shakes, and at the reveal it bursts and the name drops out. The box is 60 x 42 em. POP_FROM..POP_TO is the share of the run the pops take.
const POP_FROM = 0.36; const POP_TO = 0.8; const BITS = 8
function Balloon({ name, seq, phase }) {
  const lay = useMemo(() => {
    const r = rng(seq, name, 'bln');
    const pts = Array.from({ length: 9 }, (_, i) => ({
      x: 9 + (i % 5) * 19 + (i >= 5 ? 9.5 : 0) + (r() * 6 - 3), y: 20 + Math.floor(i / 5) * 40 + (r() * 8 - 4),
      c: PAL[i % PAL.length], d: -r() * 2, t: 1.4 + r() * 1.2,
    }));
    const w = Math.floor(r() * pts.length);
    const order = shuffled(pts.map((_, i) => i).filter((i) => i !== w), r);   // who pops first ... last
    const f = {};
    order.forEach((i, k) => { f[i] = Math.round((POP_FROM + (POP_TO - POP_FROM) * (1 - (1 - k / (order.length - 1)) ** 1.15)) * 1000) / 1000; });
    return { pts, w, f };
  }, [name, seq]);
  const win = lay.pts[lay.w];
  return (
    <div className="rk-bln-box" style={{ '--wx': `${win.x}%`, '--wy': `${win.y}%` }} aria-hidden="true">
      {lay.pts.map((p, i) => (
        <div key={i} className={`rk-bln${phase === 'reveal' ? (i === lay.w ? ' is-pop' : ' is-dim') : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%`, '--i': i, '--c': p.c }}>
          <div className="rk-bln-rise fx">
            <div className={`rk-bln-fate fx${i === lay.w ? ' last' : ''}`} style={{ '--f': i === lay.w ? 1 : lay.f[i] }}>
              <div className="rk-bln-in" style={{ '--d': `${p.d}s`, '--t': `${p.t}s` }}><BalloonArt /><span>?</span></div>
            </div>
            {i !== lay.w && (
              <>
                <i className="rk-bln-ring fx" style={{ '--f': lay.f[i] }} />
                <span className="rk-bln-bits" style={{ '--f': lay.f[i] }}>{Array.from({ length: BITS }, (_, j) => <i key={j} className="fx" style={{ '--a': `${j * (360 / BITS) + (i % 3) * 9}deg` }} />)}</span>
              </>
            )}
          </div>
        </div>
      ))}
      {phase === 'reveal' && (
        <>
          <i className="rk-shock" />
          <span className="rk-burst">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--a': `${i * (360 / 14)}deg`, '--c': PAL[i % PAL.length] }} />)}</span>
          <b className="rk-pop-word">POP!</b>
          <b className="rk-bslip"><em>{mark(name)}</em></b>
        </>
      )}
    </div>
  );
}

const SKIN_VIEW = { slot: Slot, roulette: Roulette, cards: Cards, capsule: Capsule, claw: Claw, scratch: Scratch, balls: Balls, spotlight: Spotlight, chest: Chest, race: Race, balloon: Balloon };

const SKIN_VIEWS = { slot: Slot, roulette: Roulette, card: Cards, gacha: Capsule, claw: Claw, scratch: Scratch, balls: Balls, spotlight: Spotlight, chest: Chest, race: Race, balloon: Balloon };

// `play` = { skin, ms, speed, winner, items: string[], animal, key }. `onDone` is called once, when the overlay closes.
export default function SkinOverlay({ play, onDone, muted = false }) {
  const tr = useT()
  // In browser full screen only the full screen element is painted, so the overlay goes inside it. Chosen once, so the show never restarts.
  const [host] = useState(() => document.fullscreenElement || document.body)
  return createPortal(<Show key={play.key} play={play} onDone={onDone} tr={tr} muted={muted} />, host)
}

function Show({ play, onDone, tr, muted }) {
  const box = useRef(null)
  const done = useRef(onDone)
  const fired = useRef(false)
  done.current = onDone
  const [phase, setPhase] = useState('play')
  const [shown, setShown] = useState(false)           // the name plate, confetti and Dong's cheer: only after the skin's own ending has played
  const waits = useRef([])                            // promises of JS-driven skins (scratch, spotlight) that must finish before the reveal
  const hold = useCallback(() => { let r = () => {}; waits.current.push(new Promise((res) => { r = res })); return r }, [])
  const [fast, setFast] = useState(false)          // skipped while playing: the unfinished animations jump to their end
  useDialogFocus(box)
  const leave = useLeave(box, { k: speedFactor(play.speed), onDone: () => done.current() })
  const { start: startLeave } = leave
  const finish = useCallback(() => { if (fired.current) return; fired.current = true; startLeave() }, [startLeave])
  const advance = useCallback(() => {
    if (phase === 'play') { setFast(true); setPhase('reveal') } else finish()
  }, [phase, finish])

  useEffect(() => {
    if (phase !== 'play') return undefined
    // The reveal waits for the skin to really finish: on a slow computer an animation can start late, so a timer alone would reveal the name
    // while the reels still turn. Every finite animation inside the stage (and the scripted ones: scratch, spotlight) must be over. At most 6 s of waiting.
    // Race only waits for its camera (its crowd and decor loop on their own).
    let off = false; let cap = 0
    const t = setTimeout(() => {
      const root = box.current
      const all = root && root.getAnimations ? root.getAnimations({ subtree: true }) : []
      const live = all.filter((a) => a.playState === 'running' && a.effect && a.effect.target && !('transitionProperty' in a)
        && (play.skin === 'race' ? a.effect.target.classList.contains('rc-cam') : a.effect.target.closest && a.effect.target.closest('.rk-stage') && (a.effect.getComputedTiming().iterations !== Infinity)))
      const pend = waits.current.splice(0)
      const go = () => { if (!off) setPhase('reveal') }
      if (!live.length && !pend.length) { go(); return }
      cap = setTimeout(go, 6000)
      Promise.all([...live.map((a) => a.finished.catch(() => null)), ...pend]).then(() => { clearTimeout(cap); go() })
    }, play.ms)
    return () => { off = true; clearTimeout(t); clearTimeout(cap) }
  }, [phase, play.ms, play.skin])
  useEffect(() => {                                   // then the skin's own ending plays (lid opens, slip lands...) and only then the plate comes out
    if (phase !== 'reveal') return undefined
    const t = setTimeout(() => setShown(true), leadMs(play.skin, play.speed, fast))
    return () => clearTimeout(t)
  }, [phase, play.skin, play.speed, fast])
  useEffect(() => {
    if (!shown) return undefined
    const t = setTimeout(finish, holdMs(play.speed))
    return () => clearTimeout(t)
  }, [shown, finish, play.speed])
  useEffect(() => {
    const onKey = (e) => {
      if (![' ', 'Enter', 'Escape', 'n', 'N'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault(); e.stopPropagation()       // the page keys (Space = Pick) must not fire behind the overlay
      if (!e.repeat) advance()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [advance])

  const def = SKINS.find((s) => s.id === play.skin)
  const View = SKIN_VIEWS[play.skin]
  if (!def || !View) return null
  const name = play.winner
  return (
    <div ref={box} tabIndex={-1} className={`rk-ov rk-${def.id}-ov${hasPlace(def.id) ? ' has-place' : ''}`} style={{ '--ms': `${play.ms}ms`, '--k': speedFactor(play.speed) }} data-phase={phase} data-shown={shown ? '' : undefined} data-skin={def.id} data-fast={fast ? '' : undefined} data-leave={leave.leaving ? '' : undefined} role="dialog" aria-modal="true" aria-label={tr(def.name)} onClick={advance}>
      <Scene skin={def.id} phase={phase} />
      <div className="rk-bg" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37 + 9) % 100}%`, '--s': `${3 + (i % 4) * 2}px`, '--t': `${7 + (i % 5) * 2}s`, '--dl': `${-i * 1.1}s` }} />)}</div>
      <div className="rk-rays" aria-hidden="true" />
      <p className="rk-title"><SkinIcon id={def.id} /> {tr(def.name)}</p>
      <div className="rk-stage" aria-hidden="true"><View name={name} people={play.items} seq={play.key} phase={phase} ms={play.ms} hold={hold} animal={play.animal} twist={play.twist} racers={play.racers} /></div>
      <div className="rk-plate" aria-hidden="true">
        <p className="rk-name">{name}</p>
      </div>
      {shown && <Confetti name={name} seq={play.key} />}
      <SkinDong kind="pick" skin={def.id} phase={shown ? 'reveal' : 'play'} muted={muted} />
      <p className="dong-said" role="status">{shown ? `${tr('Picked:')} ${name}` : tr('Choosing...')}</p>
      <button type="button" className="rk-btn" onClick={(e) => { e.stopPropagation(); advance() }}>{tr(phase === 'play' ? 'Skip' : 'Continue')} <kbd>Space</kbd></button>
    </div>
  )
}
