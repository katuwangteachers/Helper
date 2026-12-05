import BrandLogo from './BrandLogo.jsx'
import { BRAND } from '../brand.js'
import './brandLockup.css'

// The name and the emblem as ONE piece (brandtheme S2).
//   variant 'full'    emblem + KATUWANG + TEACHER'S COMPANION, emblem as tall as the whole name block (Home hero)
//   variant 'compact' same, smaller (side panel)
//   variant 'icon'    emblem only (collapsed panel, phone top bar)
// motion: 'loop' | 'intro' | 'none' | 'work' (clock runs fast while heavy work is going on)
// size = emblem height in px; every text size follows it, so the pieces always keep the same proportions.
export default function BrandLockup({ variant = 'full', size, motion = 'loop', className = '' }) {
  const s = size || (variant === 'full' ? 92 : variant === 'compact' ? 34 : 26)
  const label = `${BRAND.name}, ${BRAND.subtitle}`
  return (
    <span className={`kw-lockup kw-l-${variant} kw-lm-${motion} ${className}`} style={{ '--s': `${s}px` }} role="img" aria-label={label}>
      <BrandLogo size={s} motion={motion} title="" />
      {variant !== 'icon' && (
        <span className="kw-text brand-name" aria-hidden="true">
          <span className="kw-word">{BRAND.wordmark}</span>
          <span className="kw-sub">{[...BRAND.subtitle].map((ch, i) => (ch === ' ' ? <i key={i} className="sp" /> : <i key={i}>{ch}</i>))}</span>
        </span>
      )}
    </span>
  )
}
