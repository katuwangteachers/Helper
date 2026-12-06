import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { useT } from '../components/LangContext.jsx'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import ListChooser from './lists/ListChooser.jsx'
import ListEditor from './lists/ListEditor.jsx'
import { MAX_LISTS, addList, emptyLists, loadLists, removeList, saveLists, updateList } from './lists/store.js'
import { NUMBERS, QUICK, counts, defaultKey, keyExists, resolveSource, savedKey, sourceItems } from './lists/source.js'
import Stage from './stage/Stage.jsx'
import usePickerDong from './dong/usePickerDong.js'
import usePick from './pick/usePick.js'
import PickControls, { Plate } from './pick/PickOne.jsx'
import useGroups from './group/useGroups.js'
import GroupSkinOverlay from './group/GroupSkinOverlay.jsx'
import GroupControls, { GroupBoard } from './group/MakeGroups.jsx'
import SkinOverlay from './pick/SkinOverlay.jsx'
import useStyle from './pick/useStyle.js'
import useEffects from '../components/useEffects.js'
import { useTier } from '../components/TierContext.jsx'
import { canDealGroups, pickSkinOpen } from '../lib/tier.js'
import PresentChrome from './stage/PresentChrome.jsx'
import useFullScreen from './stage/useFullScreen.js'
import useIdleBar from './stage/useIdleBar.js'
import { barFades } from './stage/present.js'
import { markerForRound } from './group/groupRun.js'
import usePickerKeys from './keys/usePickerKeys.js'
import KeyHelp from './keys/KeyHelp.jsx'
import './picker.css'

const BLANK = { key: QUICK, kind: 'quick', label: '', texts: [], off: [], editable: true, error: '' }

// Random Picker (plan "picker", S6): the page, the list chooser and the list editor. The stage, Pick one and Make groups come in later sessions.
// Only the app's own parts are used here (PageHeader, Modal, cards, .btn, .seg, tokens).
export default function PickerPage({ school, onGo, mode = 'pick' }) {
  const tr = useT()
  const { st: lic } = useTier()
  const premium = canDealGroups(lic) // Free: Pick One with two styles; Make Groups opens but cannot deal. Locked styles and groups can still be previewed.
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [saved, setSaved] = useState(emptyLists())
  const [loaded, setLoaded] = useState(false)
  const [key, setKey] = useState('')
  const [quick, setQuick] = useState({ text: '', off: [] })
  const [numbers, setNumbers] = useState({ a: 1, b: 30 })
  const [classOff, setClassOff] = useState({})
  const [help, setHelp] = useState(false)
  const [editing, setEditing] = useState('') // '' | 'edit' | 'new'
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      const [c, l, s] = await Promise.all([listClasses(school.schoolYear).catch(() => []), listAllLearners().catch(() => []), loadLists()])
      if (!live) return
      setClasses(c); setLearners(l); setSaved(s); setLoaded(true)
    })()
    return () => { live = false }
  }, [school.schoolYear])

  const ctx = useMemo(() => ({ classes, learners, saved, quick, numbers, classOff }), [classes, learners, saved, quick, numbers, classOff])
  const active = loaded && keyExists(key, ctx) ? key : (loaded ? defaultKey(ctx) : QUICK)
  const src = useMemo(() => resolveSource(active, ctx), [active, ctx])
  const items = useMemo(() => sourceItems(src).items, [src])
  const n = counts(items)

  const persist = useCallback(async (next) => {
    try { await saveLists(next); setSaved(next); setProblem(''); return true } catch { setProblem('The list could not be saved.'); return false }
  }, [])

  const onUse = (d) => {
    if (d.kind === 'class' && editing !== 'new') setClassOff((o) => ({ ...o, [active.slice(6)]: d.off }))
    else if (d.kind === 'numbers') { setNumbers({ a: d.a, b: d.b }); setKey(NUMBERS) }
    else { setQuick({ text: d.texts.join('\n'), off: d.off }); setKey(QUICK) }
    setEditing('')
  }
  const onSave = async (d) => {
    const r = src.kind === 'saved' && editing !== 'new' && !d.asNew
      ? updateList(saved, active.slice(6), { name: d.name, texts: d.texts, off: d.off })
      : addList(saved, { name: d.name, texts: d.texts, off: d.off })
    if (r.error) { setProblem(r.error); return }
    if (await persist(r.data)) {
      const id = src.kind === 'saved' && editing !== 'new' && !d.asNew ? active.slice(6) : r.data.lists[r.data.lists.length - 1].id
      setKey(savedKey(id)); setEditing('')
    }
  }
  const onDelete = async () => {
    const next = removeList(saved, active.slice(6))
    if (await persist(next)) { setKey(''); setEditing('') }
  }

  // Pick One and Make Groups are two links in the side panel; the keys I and G go to the other link. The page keeps its list, so nothing is lost.
  const setMode = useCallback((m) => onGo(m === 'groups' ? 'picker-groups' : 'picker'), [onGo])
  const dong = usePickerDong({ mode, total: n.total, on: n.on })
  const { level } = useEffects()
  const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const still = level !== 'full' || reduced
  const style = useStyle()
  const pk = usePick({ items, listKey: active, still, say: dong.say, skin: style.skin, speed: style.speed, animal: style.animal, twist: style.twist, racers: style.racers })
  const gr = useGroups({ items, still, say: dong.say, gskin: style.gskin, speed: style.speed, active: mode === 'groups' })
  const names = useMemo(() => new Map(items.map((i) => [i.id, i.text])), [items])
  // What Free may do for real: pick only with an open style, and never deal. Preview stays open for every style.
  const pkOpen = { ...pk, canPick: pk.canPick && pickSkinOpen(lic, style.skin) }
  const grOpen = { ...gr, canDeal: gr.canDeal && premium }
  usePickerKeys({ mode, setMode, onHelp: () => setHelp(true), toggleMute: dong.toggleMute, pick: pkOpen, groups: grOpen })
  const layer = useRef(null)
  const fs = useFullScreen(layer)
  const fades = barFades({ level, reduced })
  const idleBar = useIdleBar(fs.full, fades)
  const title = src.label || (src.kind === 'numbers' ? tr('Numbers') : tr('Quick list'))
  const full = fs.full
  return (
    <section className="page picker-page">
      {!full && <PageHeader id="picker" onGo={onGo} />}
      {!full && (
        <div className="picker-bar">
          <ListChooser ctx={ctx} value={active} onChange={(k) => { setKey(k); setProblem('') }} />
          <button type="button" className="btn secondary sm" onClick={() => setEditing('edit')}>{tr('Edit list')}</button>
          <button type="button" className="btn secondary sm" disabled={saved.lists.length >= MAX_LISTS} onClick={() => setEditing('new')}>{tr('New list')}</button>
          <button type="button" className="btn secondary sm pk-sp" onClick={() => setHelp(true)}>{tr('Keys')} <kbd>?</kbd></button>
          <button type="button" className="btn secondary sm" aria-pressed={dong.muted} onClick={dong.toggleMute}>{tr(dong.muted ? 'Wake Dong' : 'Mute Dong')}</button>
        </div>
      )}
      {!full && problem && <p className="picker-warn" role="alert">{tr(problem)}</p>}
      {!full && (
        <div className="picker-head">
          <h3>{title}</h3>
          <span className="muted">{n.total === 0 ? tr('No items') : `${fmt(n.total === 1 ? '{n} item' : '{n} items', { n: n.total })}${n.off ? ` - ${fmt('{n} switched off', { n: n.off })}` : ''}`}</span>
        </div>
      )}
      <div ref={layer} className={`pk-present${full ? ' full' : ''}`}>
        <Stage items={items} mode={mode} total={n.total} on={n.on} dong={dong} full={full} overlay={mode === 'groups' ? (gr.play ? <GroupSkinOverlay play={gr.play} onDone={gr.finishPlay} muted={dong.muted} /> : null) : (pk.play ? <SkinOverlay play={pk.play} onDone={pk.finishPlay} muted={dong.muted} /> : null)} board={mode === 'groups' && gr.groups ? <GroupBoard g={gr} names={names} /> : null} groupCount={gr.plan.count} groupWord={gr.word} markerDeg={gr.dealing ? markerForRound(gr.round, gr.rounds) : undefined} plate={mode === 'pick' ? <Plate phase={pk.phase} shown={pk.shown} /> : null}
          chrome={<PresentChrome full={full} mode={mode} title={`${tr('Random Picker')} - ${title}`} idle={idleBar} fades={fades} onEnter={fs.enter} onExit={fs.exit} />} />
        {mode === 'pick' && <PickControls pk={pkOpen} style={style} still={still} premium={premium} onGo={onGo} />}
        {mode === 'groups' && <GroupControls g={grOpen} style={style} still={still} locked={!premium} onGo={onGo} />}
      </div>
      {help && <KeyHelp onClose={() => setHelp(false)} />}
      {!full && editing && <ListEditor key={editing + active + src.texts.length} src={editing === 'new' ? BLANK : src} onClose={() => setEditing('')} onUse={onUse} onSave={onSave} onDelete={onDelete} error={problem} />}
    </section>
  )
}
