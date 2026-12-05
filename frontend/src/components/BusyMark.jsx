import BrandLogo from './BrandLogo.jsx'
import './busyMark.css'

// brandtheme S6: the busy mark. The emblem with its clock running fast ("less time on heavy work") next to a short line of text,
// used while the app is scanning, making a file or doing other heavy work. Static (no motion) for reduced motion and print, text stays.
export default function BusyMark({ label, size = 24, className = '' }) {
  return (
    <span className={`busy-mark ${className}`} role={label ? 'status' : undefined} aria-hidden={label ? undefined : 'true'}>
      <BrandLogo size={size} motion="work" title="" />
      {label ? <span>{label}</span> : null}
    </span>
  )
}
