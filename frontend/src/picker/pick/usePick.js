import { useCallback, useEffect, useRef, useState } from 'react'
import { initDraw, leftCount, pick, putBack, spinRun, startOver } from './draw.js'
import { historyTexts, itemsSig, loadRound, saveRound } from './round.js'
import { effectiveSkin, playMs } from './skins.js'

export const SPIN_STEPS = 12
export const SPIN_MS = 65
export const LAST_NOTE_MS = 3500

// Pick one (Instant skin). `still` = no motion (Calm, Effects Off, reduced motion): the plate shows at once.
// `say` is Dong's say(event, vars, phase). The round and the repeats switch are kept per list on this device.
export default function usePick({ items, listKey, still, say, skin = 'instant', speed = 'normal', animal, twist = false, racers }) {
  const sig = itemsSig(items)
  const store = typeof window !== 'undefined' ? window.localStorage : null
  const [st, setSt] = useState(() => loadRound(store, listKey, items, false))
  const [phase, setPhase] = useState('idle')   // idle | drawing | revealed
  const [shown, setShown] = useState('')        // the text on the plate (shuffle, then the pick)
  const [play, setPlay] = useState(null)       // a skin is showing: { skin, ms, winner, items, key, finish }
  const timers = useRef([])
  const live = useRef({ items, st })
  live.current = { items, st }
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }

  // Another list, or other items: load its round, forget the plate.
  useEffect(() => {
    clear()
    setSt((prev) => loadRound(store, listKey, live.current.items, prev.repeats))
    setPlay(null); setPhase('idle'); setShown('')
  }, [listKey, sig]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { saveRound(store, listKey, st, items) }, [st]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => clear, [])

  const reveal = (r, text) => {
    setSt(r.state); setShown(text); setPhase('revealed')
    say('result', { item: text }, 'revealed')
    if (r.last) timers.current.push(setTimeout(() => say('last', {}, 'revealed'), LAST_NOTE_MS))
  }
  const doPick = useCallback(() => {
    if (phase === 'drawing') return
    clear()
    const { items: its, st: cur } = live.current
    const r = pick(its, cur)
    if (!r) return
    const text = its.find((i) => i.id === r.id).text
    if (still) { reveal(r, text); return }
    setPhase('drawing'); say('drawing', {}, 'drawing')
    const kind = effectiveSkin(skin, still)
    if (kind !== 'instant') {
      const ms = playMs(kind, speed)
      setPlay({ skin: kind, ms, speed, winner: text, animal, twist, racers, items: its.filter((i) => i.on).map((i) => i.text), key: Date.now(), finish: () => { clear(); setPlay(null); reveal(r, text) } })
      timers.current.push(setTimeout(() => say('almost', {}, 'drawing'), Math.round(ms * 0.7)))
      return
    }
    const run = spinRun(its, r.id, SPIN_STEPS)
    const by = new Map(its.map((i) => [i.id, i.text]))
    run.forEach((id, k) => {
      timers.current.push(setTimeout(() => {
        if (k === run.length - 1) reveal(r, text)
        else { setShown(by.get(id) || ''); if (k === Math.floor(run.length * 0.7)) say('almost', {}, 'drawing') }
      }, (k + 1) * SPIN_MS))
    })
  }, [phase, still, say, skin, speed, animal, twist, racers]) // eslint-disable-line react-hooks/exhaustive-deps

  // Preview: the chosen skin with a name from the list; nothing is picked, the round does not change.
  const doPreview = useCallback(() => {
    const kind = effectiveSkin(skin, still)
    const names = live.current.items.filter((i) => i.on).map((i) => i.text)
    if (kind === 'instant' || !names.length || phase === 'drawing' || play) return
    setPlay({ skin: kind, ms: playMs(kind, speed), speed, winner: names[Math.floor(Math.random() * names.length)], animal, twist, racers, items: names, key: Date.now(), finish: () => setPlay(null) })
  }, [skin, speed, animal, twist, racers, still, phase, play])
  const finishPlay = useCallback(() => { if (play) play.finish() }, [play])

  const doPutBack = useCallback(() => { clear(); setSt((s) => putBack(s)); setPhase('idle'); setShown(''); say('putBack', {}, 'idle') }, [say])
  const doStartOver = useCallback(() => { clear(); setSt((s) => startOver(s)); setPhase('idle'); setShown('') }, [])
  const setRepeats = useCallback((v) => { setSt((s) => ({ ...s, repeats: !!v })); if (v) say('repeats', {}, 'idle') }, [say])

  const on = items.filter((i) => i.on).length
  return { st, phase, shown, doPick, doPutBack, doStartOver, setRepeats, left: leftCount(items, st), on, earlier: historyTexts(items, st), play, playing: !!play, finishPlay, doPreview, canStartOver: st.round.length > 0 && phase !== 'drawing' && !play, canPreview: effectiveSkin(skin, still) !== 'instant' && on > 0 && phase !== 'drawing' && !play,
    canPick: on > 0 && phase !== 'drawing' && !play, canPutBack: st.history.length > 0 && phase !== 'drawing' && !play }
}
