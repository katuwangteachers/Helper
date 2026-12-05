import { useT } from './LangContext.jsx'
import { DISCLAIMER } from '../brand.js'

// One line, same words everywhere (brand.js DISCLAIMER). Plain text, no link, so it also reads well in a narrow window.
export default function Disclaimer({ className = '' }) {
  const t = useT()
  return <p className={`disclaimer ${className}`.trim()}>{t(DISCLAIMER)}</p>
}
