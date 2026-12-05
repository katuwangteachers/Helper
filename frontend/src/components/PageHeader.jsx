import { toolOf } from '../nav.js'
import Stepper from './Stepper.jsx'

// Since s29f the breadcrumb, title and subtitle live in the fixed top header (TopTitle, in App.jsx).
// What is left here: the optional right-side note and the step bar of tool pages. Nothing else, so nothing is drawn when both are missing.
export default function PageHeader({ id, onGo, aside, hints }) {
  const tool = toolOf(id)
  const bar = tool && !tool.noStepBar
  if (!bar && !aside) return null
  return (
    <header className="page-head">
      {aside && <div className="title-row head-aside">{aside}</div>}
      {bar && <Stepper tool={tool} current={id} onGo={onGo} hints={hints} />}
    </header>
  )
}
