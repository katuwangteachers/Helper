import Modal from '../../components/Modal.jsx'
import { useT } from '../../components/LangContext.jsx'
import { KEYS } from './keys.js'

// The "?" list: every key, by screen. The app's own Modal (Esc or a click outside closes it).
export default function KeyHelp({ onClose }) {
  const tr = useT()
  const part = (scope, title) => (
    <section className="pk-keyhelp-part" key={scope}>
      <h4>{title}</h4>
      <dl>
        {KEYS.filter((k) => k.scope === scope).map((k) => (
          <div key={k.id}><dt><kbd>{k.show}</kbd></dt><dd>{tr(k.id === 'leave' ? 'Close the open panel, then leave full screen' : k.text)}</dd></div>
        ))}
      </dl>
    </section>
  )
  return (
    <Modal title={tr('Keys')} onClose={onClose}>
      {part('page', tr('On the page'))}
      {part('pick', tr('Pick one'))}
      {part('groups', tr('Make groups'))}
      <p className="muted">{tr('No key works while you type in a box or a pop-up is open.')}</p>
    </Modal>
  )
}
