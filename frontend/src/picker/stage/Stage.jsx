import { useT } from '../../components/LangContext.jsx'
import WaitingBackground from './WaitingBackground.jsx'
import useStill from './useStill.js'
import PickerDong from '../dong/PickerDong.jsx'
import usePickerDong from '../dong/usePickerDong.js'
import useEffects from '../../components/useEffects.js'
import { groupOutlines, stageMessage, stageState } from './waiting.js'
import './stage.css'

// The Random Picker stage: the waiting background, Dong (S9) and what is missing (Pick and Make groups in S10+).
// `dong` comes from usePickerDong in the page, so the page can also make him speak later. `picker-stage` makes the popup Dong wait (DongHost).
// Full screen (S11): the page puts the stage and the Pick button in one layer that fills the screen; `chrome` is the corner button or the bar.
export default function Stage({ items, mode, total, on, dong, plate, full = false, chrome = null, overlay = null, board = null, groupCount = 0, groupWord = 'Group', markerDeg }) {
  const tr = useT()
  const { level } = useEffects()
  const still = useStill(level)
  const state = stageState({ mode, total, on })
  const msg = stageMessage(state, mode)
  const groups = mode === 'groups' ? (board ? 0 : groupOutlines(on, { count: groupCount })) : 0
  return (
    <div className={`pk-stage picker-stage${still ? ' still' : ''}${plate && mode === 'pick' ? ` ${plate.props.phase}` : ''}`} role="region" aria-label={tr('Stage')}>
      <WaitingBackground mode={mode} still={still} groups={groups} groupWord={tr(groupWord)} />
      <PickerDong line={dong.line} size={full ? 76 : 64} markerDeg={markerDeg} />
      <div className="pk-front">
        {state === 'ready' && mode === 'pick' && plate && <div className="pk-center">{plate}</div>}
        {msg
          ? <p className="pk-msg" role="status">{tr(msg)}</p>
          : (mode === 'pick' && plate) || (mode === 'groups' && board) ? null : <p className="pk-msg soft">{tr(mode === 'pick' ? 'Picking comes in the next sessions.' : 'Press Deal groups to split the list.')}</p>}
        {state === 'ready' && mode === 'groups' && board}
      </div>
      {overlay}
      {chrome}
    </div>
  )
}
