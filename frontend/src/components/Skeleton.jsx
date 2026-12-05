import './skeleton.css'

// brandtheme S6: a calm placeholder with a soft gold light sweep, instead of the bare word "Loading...".
// `label` is what screen readers get (give it the translated "Loading..."). `lines` rows of text, or `block` for a picture-sized box.
export default function Skeleton({ label, lines = 3, block = false }) {
  return (
    <div className="skeleton" role="status" aria-busy="true" aria-live="polite">
      <span className="skel-label">{label}</span>
      {block
        ? <span className="skel skel-block" aria-hidden="true" />
        : Array.from({ length: lines }, (_, i) => <span key={i} className="skel skel-line" style={{ width: `${i === lines - 1 ? 55 : 100 - (i % 2) * 12}%` }} aria-hidden="true" />)}
    </div>
  )
}
