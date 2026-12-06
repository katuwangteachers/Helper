// The stage background (S21): a soft gold glow, turning light rays and rising sparks, in the colours of Light or Dark mode.
// Make groups also shows empty dotted group cards. Decorative only (aria-hidden); all motion is transform/opacity and stops when `still`.
const SPARKS = Array.from({ length: 16 }, (_x, n) => ({ left: `${(n * 37 + 8) % 100}%`, width: 4 + (n % 4) * 3, height: 4 + (n % 4) * 3, animationDuration: `${9 + (n % 5) * 2}s`, animationDelay: `${-n * 1.4}s`, '--dx': `${(n % 2 ? 1 : -1) * (14 + (n % 3) * 12)}px` }))

export default function WaitingBackground({ mode, still, groups, groupWord }) {
  return (
    <div className={`pk-bg${still ? ' still' : ''}`} aria-hidden="true">
      <i className="pk-glow" />
      <i className="pk-rays" />
      {SPARKS.map((s, i) => <i key={i} className="pk-spark" style={s} />)}
      {mode === 'groups' && groups > 0 && (
        <div className="pk-groups">{Array.from({ length: groups }, (_, i) => <span key={i} className="pk-gcard">{groupWord} {i + 1}</span>)}</div>
      )}
    </div>
  )
}
