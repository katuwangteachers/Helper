import Dong from '../../components/Dong.jsx'
import DongBubble from '../../components/DongBubble.jsx'
import useDongIdle from '../../components/useDongIdle.js'
import useEffects from '../../components/useEffects.js'
import { useTabHidden } from '../../components/useMotion.js'
import { useT } from '../../components/LangContext.jsx'
import { idleMood, motionAllowed } from '../../lib/dongLife.js'

// Dong on the stage, bottom left, inline (not through the popup queue). No bubble when he has nothing to say
// (volume Off, muted, or a quiet moment): he still stands there. No buttons, so he never takes focus.
export default function PickerDong({ line, size = 'sm', markerDeg }) {
  const tr = useT()
  const { level } = useEffects()
  const hidden = useTabHidden()
  const idle = useDongIdle(!!line && motionAllowed({ level, hidden }))
  const mood = idleMood(idle, line ? line.mood : 'hello')
  return (
    <div className="pk-dong">
      {line && <DongBubble key={line.text} live={false} title={tr('Dong')} lines={[line.text]} tone={line.mood === 'worry' ? 'warn' : undefined} tail="down" />}
      <Dong mood={mood} size={size} title={tr('Dong')} fast={idle === 'wrist'} markerDeg={markerDeg} />
      {line && line.mood !== 'worry' && <p className="dong-said" role="status">{line.text}</p>}
    </div>
  )
}
