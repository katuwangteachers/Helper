import { useId } from 'react'
import { useT } from './LangContext.jsx'
import './premiumEmblem.css'

// The Premium crest: a crown and a star on a gold shield with a slate outline. Drawn from the brand gold tokens, reads at 16, 24 and 48 px.
export default function PremiumEmblem({ size = 24, title }) {
  const t = useT()
  const id = useId().replace(/:/g, '')
  const label = title || t('Premium')
  return (
    <svg className="prem-emblem" width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--gold-hi)" />
          <stop offset=".55" stopColor="var(--gold)" />
          <stop offset="1" stopColor="var(--gold-lo)" />
        </linearGradient>
      </defs>
      <path className="pe-shield" d="M24 3 6 9v14c0 11 7.5 18.5 18 22 10.5-3.5 18-11 18-22V9z" fill={`url(#g${id})`} />
      <path className="pe-crown" d="M13 29 11.5 18l7 5.5L24 14l5.5 9.5 7-5.5L35 29z" />
      <path className="pe-base" d="M13 32h22v3H13z" />
      <path className="pe-star" d="M24 5.5l1.5 2.9 2.9 1.5-2.9 1.5L24 14.3l-1.5-2.9-2.9-1.5 2.9-1.5z" />
    </svg>
  )
}
