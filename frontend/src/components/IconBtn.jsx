import { Icon } from './Icons.jsx'

// Round icon button (the pencil / bin look of the learner rows). The label is the tooltip and the screen-reader name, so pass the
// already translated text. variant: '' dark, 'gold' (main action: edit, add), 'danger' (turns red on hover). sm = smaller, for use inside lines of text.
export default function IconBtn({ icon, label, variant = '', sm = false, badge = 0, className = '', ...rest }) {
  return (
    <button type="button" className={`rbtn ${variant} ${sm ? 'sm' : ''} ${className}`.replace(/\s+/g, ' ').trim()} title={label} aria-label={label} {...rest}>
      <Icon name={icon} size={sm ? 14 : 17} />
      {badge > 0 && <span className="rbtn-badge" aria-hidden="true">{badge}</span>}
    </button>
  )
}
