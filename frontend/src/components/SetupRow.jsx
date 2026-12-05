import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'

// One line of the Test page: a title, what is set so far, and a button that opens the pop-up where it is edited.
export default function SetupRow({ title, optional, status, lines, action, icon = 'edit', onOpen }) {
  const tr = useT()
  return (
    <div className="setup-row">
      <div className="setup-main">
        <h3 className="setup-h">{title}{optional && <span className="muted"> ({optional})</span>}</h3>
        {status && <span className="chip setup-chip">{status}</span>}
        {lines && lines.length > 0 && <ul className="setup-lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      </div>
      <IconBtn icon={icon} variant="gold" className="setup-btn" label={tr(action)} onClick={onOpen} />
    </div>
  )
}
