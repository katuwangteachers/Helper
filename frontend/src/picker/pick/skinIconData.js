// SVG icons for the draw styles (recitation skins). Pure data, no React, so they are easy to test and preview.
// Every icon is drawn on a 24x24 grid. Outlines use `currentColor`, so they follow the chip text colour (navy on a white chip,
// cream on the selected navy chip); fills use fixed accent colours that read on both backgrounds.
// The markup is static and trusted (never built from user input).

const K = {
  red: '#E5484D', pink: '#EC6A9C', brass: '#E0A83E', gold: '#F5CF6B', cream: '#FFF3D0', white: '#FFFFFF',
  blue: '#3B7DD8', sky: '#8FC1FF', wood: '#B97A3C', woodL: '#D39A55', slate: '#2B3A55', silver: '#C5CCD8', green: '#2EA05A',
};

// Black and white squares of the race flag (4 columns x 3 rows).
const flagSquares = () => {
  let out = '';
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 4; c += 1) {
    if ((r + c) % 2 === 0) out += `<rect x="${6.5 + c * 3.25}" y="${4.5 + r * 3}" width="3.25" height="3" fill="${K.slate}" stroke="none"/>`;
  }
  return out;
};

export const SKIN_ICONS = {
  // Instant: a price tag with a spark
  instant: `<path d="M3.5 5v6.2c0 .4.2.8.5 1.1l7.9 7.9c.6.6 1.6.6 2.2 0l6-6c.6-.6.6-1.6 0-2.2L12.2 4.1c-.3-.3-.7-.5-1.1-.5H4.9c-.8 0-1.4.6-1.4 1.4z" fill="${K.brass}"/><circle cx="8" cy="8.2" r="1.5" fill="${K.cream}"/><path d="M14.2 11.3l2.5 2.5" stroke="${K.cream}"/>`,

  // Slot machine: cabinet, three reels, lever
  slot: `<rect x="3" y="5" width="15" height="15" rx="2.5" fill="${K.red}"/><rect x="5.5" y="9" width="10" height="6" rx="1" fill="${K.white}"/><path d="M8.8 9v6M12.2 9v6"/><circle cx="7.1" cy="12" r="1" fill="${K.red}" stroke="none"/><circle cx="10.5" cy="12" r="1" fill="${K.blue}" stroke="none"/><circle cx="13.9" cy="12" r="1" fill="${K.brass}" stroke="none"/><path d="M18 10h2.2V6.3"/><circle cx="20.2" cy="5" r="1.6" fill="${K.gold}"/><path d="M7 17.6h7" stroke="${K.cream}"/>`,

  // Classic roulette: wheel with pockets and a ball
  roulette: `<circle cx="12" cy="12" r="9" fill="${K.red}"/><circle cx="12" cy="12" r="5.6" fill="${K.slate}"/><path d="M12 6.4v2.4M12 15.2v2.4M6.4 12h2.4M15.2 12h2.4M8 8l1.7 1.7M14.3 14.3L16 16M16 8l-1.7 1.7M9.7 14.3L8 16" stroke="${K.cream}" stroke-width="1.1"/><circle cx="12" cy="12" r="2" fill="${K.brass}"/><circle cx="17.2" cy="6.8" r="1.3" fill="${K.white}"/>`,

  // Card flip: two fanned cards, a heart on the front one
  card: `<g transform="rotate(-14 9 13)"><rect x="3.5" y="5.5" width="10" height="14" rx="1.8" fill="${K.blue}"/><path d="M6.5 9.5l4 6M10.5 9.5l-4 6" stroke="${K.sky}" stroke-width="1.1"/></g><g transform="rotate(10 15.5 12)"><rect x="10.5" y="4.5" width="10" height="14" rx="1.8" fill="${K.white}"/><path d="M15.5 14.8s-3.1-1.9-3.1-4a1.7 1.7 0 0 1 3.1-.9 1.7 1.7 0 0 1 3.1.9c0 2.1-3.1 4-3.1 4z" fill="${K.red}" stroke="none"/></g>`,

  // Gacha capsule: two-tone ball split down the middle
  gacha: `<path d="M3.5 12a8.5 8.5 0 0 1 17 0z" fill="${K.pink}"/><path d="M3.5 12a8.5 8.5 0 0 0 17 0z" fill="${K.cream}"/><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M7 8.2a6 6 0 0 1 3-2" stroke="${K.white}" stroke-width="1.5"/><circle cx="12" cy="12" r="1.7" fill="${K.brass}"/>`,

  // Claw machine: rail, cable, three prongs, a prize below
  claw: `<path d="M4 3.5h16" stroke-width="2"/><path d="M12 3.5v5"/><rect x="9.8" y="8.5" width="4.4" height="2.2" rx="1" fill="${K.brass}"/><path d="M10.2 10.7C7.4 11.6 6.6 14.5 8 16.8M13.8 10.7c2.8.9 3.6 3.8 2.2 6.1M12 10.7v6"/><circle cx="12" cy="19.3" r="2.5" fill="${K.pink}"/><path d="M11 18.6a1.6 1.6 0 0 1 1.1-.7" stroke="${K.white}" stroke-width="1"/>`,

  // Scratch card: ticket with half-scratched foil
  scratch: `<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4z" fill="${K.pink}"/><rect x="7" y="9.3" width="10" height="5.4" rx="1" fill="${K.silver}"/><path d="M9 13.2l3-2.6M12 13.8l3.6-3.2" stroke="${K.white}" stroke-width="1.2"/><path d="M5.6 9v6" stroke="${K.cream}" stroke-dasharray="1 1.6" stroke-width="1.1"/>`,

  // Lottery balls: a numbered ball with a second ball behind it
  balls: `<circle cx="16.5" cy="8" r="4.5" fill="${K.brass}"/><circle cx="10.5" cy="13.5" r="7.5" fill="${K.slate}"/><circle cx="10.5" cy="13.5" r="3.5" fill="${K.white}" stroke="none"/><circle cx="10.5" cy="12.2" r="1" fill="none" stroke="${K.slate}" stroke-width="1.1"/><circle cx="10.5" cy="14.7" r="1.3" fill="none" stroke="${K.slate}" stroke-width="1.1"/>`,

  // Spotlight: lamp, beam, lit circle on the floor
  spotlight: `<path d="M10 7.5L5 19.5h14L14 7.5z" fill="${K.gold}" fill-opacity=".7" stroke="none"/><ellipse cx="12" cy="19.7" rx="7" ry="1.9" fill="${K.brass}"/><path d="M8.8 4.5h6.4l-1.2 3.3h-4z" fill="${K.silver}"/><path d="M12 2.5v2"/>`,

  // Treasure chest: wooden chest with a gold lock
  chest: `<rect x="3.5" y="11" width="17" height="8.5" rx="1.3" fill="${K.wood}"/><path d="M3.5 11V9.2A4.7 4.7 0 0 1 8.2 4.5h7.6a4.7 4.7 0 0 1 4.7 4.7V11z" fill="${K.woodL}"/><path d="M8 4.7V19.5M16 4.7V19.5" stroke-width="1.1"/><rect x="10.2" y="9.8" width="3.6" height="4.4" rx=".9" fill="${K.gold}"/><circle cx="12" cy="11.8" r=".7" fill="${K.slate}" stroke="none"/>`,

  // Race: chequered flag on a pole
  race: `<path d="M5 3v18" stroke-width="1.8"/><rect x="6.5" y="4.5" width="13" height="9" fill="${K.white}"/>${flagSquares()}<rect x="6.5" y="4.5" width="13" height="9" fill="none"/>`,

  // Balloon pop: balloon with knot, string and a highlight
  balloon: `<path d="M12 2.8c3.6 0 6 2.8 6 6.2 0 3.7-2.8 6.6-6 7.6-3.2-1-6-3.9-6-7.6 0-3.4 2.4-6.2 6-6.2z" fill="${K.red}"/><path d="M12 16.6l-1.5 1.8h3z" fill="${K.red}"/><path d="M12 18.4c-1.6 1.1 1.6 2 0 3.3"/><path d="M8.6 7.3c.4-1.3 1.3-2.1 2.5-2.4" stroke="${K.white}" stroke-width="1.5"/>`,
};

export const skinIconBody = (id) => SKIN_ICONS[id] || SKIN_ICONS.instant;
