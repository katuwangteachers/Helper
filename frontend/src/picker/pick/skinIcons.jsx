// The reference's colour icons for the draw styles (picker S19) and its group style icons (S20).
// The markup is static and trusted (never built from user input).
import { SKIN_ICONS, skinIconBody } from './skinIconData.js'

const GROUP = {
  deal: '<rect x="3" y="7" width="10" height="13" rx="1.5"/><rect x="8" y="4" width="10" height="13" rx="1.5"/><path d="M19 10l2 2-2 2M12 10.5h5"/>',
  pool: '<circle cx="8" cy="15" r="5"/><path d="M8 10V3M5 6l3-3 3 3"/><circle cx="18" cy="17" r="2.5"/><circle cx="19" cy="9" r="1.8"/>',
  fireworks: '<path d="M12 21v-7"/><path d="M12 10V3M12 10l-5-5M12 10l5-5M12 10H5M12 10h7M12 10l-4 4M12 10l4 4"/><circle cx="12" cy="10" r="1"/>',
}
export default function SkinIcon({ id }) {
  const body = GROUP[id] || skinIconBody(SKIN_ICONS[id] ? id : 'instant')
  return <svg className="pk-skin-icon rk-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true" dangerouslySetInnerHTML={{ __html: body }} />
}
