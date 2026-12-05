import { useTier } from '../components/TierContext.jsx'
import { useEffect, useMemo, useState } from 'react'
import { useT } from '../components/LangContext.jsx'
import { Icon } from '../components/Icons.jsx'
import IconBtn from '../components/IconBtn.jsx'
import Modal from '../components/Modal.jsx'
import BuilderRecordBar from '../components/BuilderRecordBar.jsx'
import BuilderCompetencies from '../components/BuilderCompetencies.jsx'
import FillRankDialog from '../components/FillRankDialog.jsx'
import { useLock } from '../components/ReadOnly.jsx'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listRecords } from '../lib/ecrStore.js'
import { listTests } from '../lib/testStore.js'
import { listScores } from '../lib/scoreStore.js'
import { cleanRecord } from '../lib/ecr.js'
import { classLabel, isIp, learnerName, sortLearners } from '../lib/classes.js'
import { ipCounts } from '../lib/ipFilter.js'
import { listBuilds, loadBuild, saveBuild, deleteBuild } from '../lib/trBuilderStore.js'
import { saveRecord, deleteRecord } from '../lib/resultsSaved.js'
import { builderEntry } from '../lib/trBuilderPackage.js'
import { LEVELS, LEVEL_TEXT, fillGroup, fillCorrect, rankable, orderFromPicks, planFor, HARD_N } from '../lib/trBuilderFill.js'
import { itemsToText } from '../lib/tests.js'
import { learnerAverages, standingRows, standingCounts, abilitiesFor, groupMean } from '../lib/trBuilderLearners.js'
import { gradeSubjects } from '../lib/subjects.js'
import { BUILD_MAX, cleanCount, cleanHp, emptyBuild, groupOf, builderSheet, builderNotes, limitOf, freqUsed, capTyped } from '../lib/trBuilder.js'
import './resultsPage.css'
import './trPage.css'
import './resultsCompact.css'
import './builderPage.css'

const TEXT_KEY = { 'MASTERED': 'Mastered', 'NEARLY MASTERED': 'Nearly mastered', 'NOT MASTERED': 'Not mastered' }
const CHIP = { 'MASTERED': 'good', 'NEARLY MASTERED': 'warn', 'NOT MASTERED': 'bad' }
const show = (v, suffix = '') => (v === null || v === undefined ? '' : `${v}${suffix}`)

// Test Results > Builder (builder S1): type the scores of a test by hand, for IP and Non-IP learners, in the table of Correct responses.
// Freq. = learners with that score. Correct = learners who got that item right. The other columns are worked out as you type.
export default function BuilderPage({ school, onGo }) {
  const { has } = useTier()
  const premium = has('random_fill') // the fill is a feature of the license code (plan "features")
  const tr = useT()
  const { on: ro } = useLock()
  const [list, setList] = useState(null)
  const [b, setB] = useState(() => emptyBuild(50))
  const [which, setWhich] = useState('ip') // 'all' (IP + Non-IP, read only) | 'ip' | 'non'
  const [note, setNote] = useState('')
  const [dirty, setDirty] = useState(false)
  const [askDel, setAskDel] = useState(false)
  const [askFill, setAskFill] = useState(false)
  const [rank, setRank] = useState(null) // the competency ranking for the fill: null = not asked yet, { skip: true } = random, or { mode, hardest, easiest, order }
  const [askRank, setAskRank] = useState(false) // false, or the tab the pop-up opens on: 'comp' | 'learners'
  const [asked, setAsked] = useState(false) // the pop-up was answered once, so the next press only makes another draw
  const [averages, setAverages] = useState({}) // builder S8: learner id -> average of the class record (or null)
  const [overrides, setOverrides] = useState({}) // learner id -> standing set by hand
  const [ctxOn, setCtxOn] = useState(true) // use what the Builder knows about the learners
  const [anHost, setAnHost] = useState(null) // where BuilderCompetencies draws its analysis table
  const [recOpen, setRecOpen] = useState(false)
  const [undo, setUndo] = useState(null) // the build as it was before "Use as Freq."
  const [askUse, setAskUse] = useState(null) // { f, source } waiting for "replace the typed Freq.?"
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  useEffect(() => { listBuilds().then(setList).catch(() => setList([])) }, [])
  useEffect(() => { Promise.all([listClasses(school.schoolYear), listAllLearners()]).then(([c, l]) => { setClasses(c); setLearners(l) }).catch(() => {}) }, [school.schoolYear])
  // the class list is the guide: how many IP and Non-IP learners the class has
  const cls = classes.find((c) => c.id === b.classId) || null
  const counts = useMemo(() => { if (!cls) return null; const c = ipCounts(learners.filter((l) => l.classId === cls.id)); return { ip: c.ip, non: c.non } }, [cls, learners])

  // builder S8: how strong each learner is, from the class record of the chosen class
  useEffect(() => {
    setOverrides({}); setAverages({})
    if (!cls) return undefined
    let live = true
    ;(async () => {
      const [rows, tests] = await Promise.all([listRecords(cls.id), listTests(school.schoolYear)])
      const mine = tests.filter((t) => t.classId === cls.id)
      const scores = (await Promise.all(mine.map((t) => listScores(t.id)))).flat()
      const records = rows.map((r) => cleanRecord(r, { classId: cls.id, subject: r.subject, grade: cls.grade }))
      const avg = learnerAverages({ records, learners: learners.filter((l) => l.classId === cls.id), testsById: new Map(mine.map((t) => [t.id, t])), scoreBy: new Map(scores.map((x) => [`${x.testId}|${x.learnerId}`, x])), schoolYear: school.schoolYear })
      if (live) setAverages(avg)
    })().catch(() => { if (live) setAverages({}) })
    return () => { live = false }
  }, [cls?.id, learners, school.schoolYear]) // eslint-disable-line react-hooks/exhaustive-deps

  const sheet = useMemo(() => builderSheet(b.hp, groupOf(b, which)), [b, which])
  const sheetIp = useMemo(() => builderSheet(b.hp, b.ip), [b])
  const sheetNon = useMemo(() => builderSheet(b.hp, b.non), [b])
  const st = sheet.stats, typed = which !== 'all' && !ro
  const notes = builderNotes(sheet)
  const edit = (fn) => { setB((x) => fn(x)); setDirty(true); setNote('') }
  const setCell = (field, score, v) => {
    const g = which === 'ip' ? 'ip' : 'non', m = { ...b[g][field] }
    const most = field === 'correct' && b.source ? freqUsed(b[g], b.hp) : limitOf(counts, g)
    const cap = capTyped(field, cleanCount(v), b[g], b.hp, score, most), c = cap.value
    if (c === '') delete m[score]; else m[score] = c
    const marks = { ...(b[g].marks || {}) }
    if (field === 'correct') delete marks[score] // a typed Correct decides the level of its row
    setB({ ...b, [g]: { ...b[g], [field]: m, marks }, source: field === 'freq' ? null : b.source }); setDirty(true)
    setNote(!cap.capped ? '' : field === 'correct' && b.source ? tr('Only {n} learners have a score in this group, so the number was lowered.').split('{n}').join(String(most)) : fmtLimit(tr, g, most))
  }
  // levels (Not mastered, Nearly mastered, Mastered) set by hand for the rows of the typed group
  const gk = which === 'ip' ? 'ip' : 'non'
  const marksOf = b[gk].marks || {}
  const setMark = (score, level) => {
    const marks = { ...marksOf }, correct = { ...b[gk].correct }
    if (level) { marks[score] = level; delete correct[score] } else delete marks[score]
    setB({ ...b, [gk]: { ...b[gk], marks, correct } }); setDirty(true); setNote('')
  }
  const setAllMarks = (level) => {
    const marks = {}, correct = {}
    if (level) for (let s = 1; s <= b.hp; s++) marks[s] = level
    setB({ ...b, [gk]: { ...b[gk], marks, correct: level ? correct : b[gk].correct } }); setDirty(true); setNote('')
  }
  const fillN = which === 'all' ? null : b.source ? (sheet.cases || null) : (limitOf(counts, gk) ?? (sheet.cases > 0 ? sheet.cases : null)) // how many learners to make scores for
  const hasTyped = (b.source ? 0 : Object.keys(b[gk].freq).length) + Object.keys(b[gk].correct).length > 0
  // builder S7: the competencies that can be ranked (at least 2 with items), and the plan the fill follows
  const cands = useMemo(() => rankable(b.hp, b.competencies).map((c) => ({ ...c, itemsText: itemsToText(c.items) })), [b.hp, b.competencies])
  const canRank = cands.length >= 2
  const ranked = canRank && rank && !rank.skip ? rank : null
  const planOf = (rk) => {
    if (!canRank || !rk || rk.skip) return null
    const keys = cands.map((c) => c.key)
    return planFor({ hp: b.hp, competencies: b.competencies, order: rk.order ?? orderFromPicks(keys, rk.hardest, rk.easiest), hard: rk.order ? [] : rk.hardest, mps: meanNow() ?? undefined })
  }
  const short = (t, n = 30) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t) // competency names can be whole sentences
  const nameOf = (k, full = false) => { const c = cands.find((x) => x.key === k); return c ? (c.code || (full ? c.name : short(c.name))) : '' }
  const hardKeys = (rk) => (rk.order ? rk.order : rk.hardest).filter((k) => nameOf(k)).slice(0, HARD_N)
  const hardNames = (rk) => hardKeys(rk).map((k) => nameOf(k)).join(' · ')
  const hardTitle = (rk) => hardKeys(rk).map((k) => cands.find((x) => x.key === k)?.name).join('\n')
  // builder S8: the learners of the typed group, and what is known about them
  const groupLearners = useMemo(() => (cls && which !== 'all' ? sortLearners(learners.filter((l) => l.classId === cls.id && isIp(l) === (gk === 'ip'))) : []), [cls, learners, which, gk])
  const standRows = useMemo(() => standingRows({ learners: groupLearners, averages, overrides }), [groupLearners, averages, overrides])
  const stand = standingCounts(standRows)
  const ctxReady = !b.source && !!fillN && groupLearners.length > 0 && groupLearners.length === fillN // the list matches the number of learners to make
  const ctxKnown = ctxReady && stand.unknown < groupLearners.length
  const abilitiesNow = () => (ctxReady && ctxOn && ctxKnown ? abilitiesFor({ learners: groupLearners, averages, overrides, n: fillN }) : null)
  const meanNow = () => (ctxReady && ctxOn && ctxKnown ? groupMean({ learners: groupLearners, averages, overrides }) : null) // the mean the standings ask for
  const fill = (rk = rank) => {
    setAskFill(false); setAskRank(false)
    const plan = planOf(rk)
    if (b.source) { // the Freq. are real: only the Correct numbers are made
      const c = fillCorrect({ hp: b.hp, freq: b[gk].freq, marks: marksOf, plan })
      if (!c) return
      setB({ ...b, [gk]: { ...b[gk], correct: c.correct } }); setDirty(true)
      setNote(c.missed ? tr('Correct numbers made. {n} rows could not keep their level, because the real scores do not add up to it.').split('{n}').join(String(c.missed)) : tr('Correct numbers made from the real scores. Press the button again for another draw.'))
      if (plan) setNote((x) => `${x} ${tr(c.held ? 'The competencies you picked as hardest came out lowest.' : 'The levels you set kept the competencies from following your ranking.')}`)
      return
    }
    const r = fillGroup({ hp: b.hp, n: fillN, marks: marksOf, correct: {}, plan, abilities: abilitiesNow(), mean: meanNow() })
    if (!r) return
    setB({ ...b, [gk]: { ...b[gk], freq: r.freq, correct: r.correct } }); setDirty(true)
    setNote(`${fmtFilled(tr, fillN, gk)}${plan ? ` ${tr(r.held ? 'The competencies you picked as hardest came out lowest.' : 'The levels you set kept the competencies from following your ranking.')}` : ''}`)
  }
  // first press asks which competencies were the hardest; the answer is kept, so another draw only changes the numbers
  const pressFill = () => { if (!premium) return; if ((canRank || ctxKnown) && !asked) setAskRank(canRank ? 'comp' : 'learners'); else if (hasTyped) setAskFill(true); else fill() }
  const useRank = (rk) => { setAsked(true); setRank(rk); setAskRank(false); if (hasTyped) setAskFill(true); else fill(rk) }
  // Freq. from the class record: it replaces the Freq. of both groups and sets the highest possible score
  const applyUse = ({ f, source }) => {
    setAskUse(null)
    const upTo = (m) => Object.fromEntries(Object.entries(m || {}).filter(([k]) => Number(k) <= f.hp))
    const g = (x, freq) => ({ freq, correct: upTo(x.correct), marks: upTo(x.marks) })
    setUndo(b)
    edit((x) => ({ ...x, hp: f.hp, ip: g(x.ip, f.ip), non: g(x.non, f.non), source }))
    setNote(fmtUsed(tr, f))
  }
  const undoUse = () => { if (!undo) return; setB(undo); setUndo(null); setDirty(true); setNote(tr('The Freq. from the class record was undone.')) }
  const clearFreq = () => { // back to a table you type: no class record Freq., no Correct, levels kept
    edit((x) => ({ ...x, source: null, ip: { ...x.ip, freq: {}, correct: {} }, non: { ...x.non, freq: {}, correct: {} } })); setUndo(null)
    setNote(tr('The Freq. and Correct numbers were cleared. You can type them again.'))
  }
  const useRecord = (f, source) => {
    const typedFreq = Object.keys(b.ip.freq).length + Object.keys(b.non.freq).length > 0
    if (typedFreq) setAskUse({ f, source }); else applyUse({ f, source })
  }
  const cell = (field, score) => { const g = which === 'ip' ? b.ip : b.non; const v = g[field][score]; return v === undefined ? '' : v }
  const move = (e, field, score) => { // Enter and the arrows go up and down the same column
    const d = e.key === 'Enter' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowUp' ? 1 : 0
    if (!d) return
    e.preventDefault()
    const next = document.querySelector(`[data-bd="${field}-${score + d}"]`)
    if (next) { next.focus(); next.select?.() }
  }

  const open = async (id) => {
    if (!id) return
    const x = await loadBuild(id).catch(() => null)
    if (!x) { setNote(tr('This build could not be opened.')); return }
    setB(x); setUndo(null); setDirty(false); setNote('')
  }
  const fresh = () => { setUndo(null); setB(emptyBuild(b.hp)); setDirty(false); setNote(''); setWhich('ip') }
  const save = async () => {
    setNote('')
    try {
      const r = await saveBuild({ ...b, name: b.name.trim() || tr('Untitled') })
      setB(r.build); setList(r.list); setDirty(false)
      await saveRecord(builderEntry(r.build)).catch(() => setNote(tr('Saved, but it could not be listed in Test Results.'))) // builder S6: Save also puts it in Test Results > Saved packages
    } catch { setNote(tr('The build could not be saved. Try again.')) }
  }
  const remove = async () => {
    setAskDel(false)
    try { setList(await deleteBuild(b.id)); await deleteRecord(b.id).catch(() => {}); fresh() } catch { setNote(tr('The build could not be deleted. Try again.')) }
  }
  const setHp = (v) => { const n = cleanHp(v); if (n) edit((x) => ({ ...x, hp: n })) }

  if (list === null) return null
  const label = (id) => (id === 'all' ? tr('All learners') : id === 'ip' ? 'IP' : 'Non-IP')
  const casesOf = { all: sheet.cases, ip: sheetIp.cases, non: sheetNon.cases }
  const lim = { ip: limitOf(counts, 'ip'), non: limitOf(counts, 'non'), all: limitOf(counts, 'all') }
  const used = { ip: freqUsed(b.ip, b.hp), non: freqUsed(b.non, b.hp), all: freqUsed(b.ip, b.hp) + freqUsed(b.non, b.hp) }
  const tone = (k) => (lim[k] === null ? '' : used[k] > lim[k] ? 'bad' : used[k] === lim[k] ? 'good' : '')
  const total = sheetIp.cases + sheetNon.cases
  return (
    <div className="card roster bd-card">
      <div className="roster-head">
        <div className="rs-headline">
          <IconBtn icon="back" label={tr('Back to Test Results')} onClick={() => onGo('report-saved')} />
          <div>
            <h3>{tr('Builder')}</h3>
            <p className="muted" style={{ marginTop: 2 }}>{tr('Type how many learners got each score and each item right. Use it when the papers were not checked here.')}</p>
          </div>
        </div>
        <div className="head-actions">
          <IconBtn icon="plus" variant="gold" label={tr('New build')} onClick={fresh} disabled={ro} />
          <IconBtn icon="tick" variant="gold" label={tr('Save')} onClick={save} disabled={ro || !dirty} />
          {b.id && <IconBtn icon="trash" variant="danger" label={tr('Delete this build')} onClick={() => setAskDel(true)} disabled={ro} />}
        </div>
      </div>
      {note && <p className="save-note rs-note" role="status">{note}</p>}

      <div className="bd-bar">
        <label className="field bd-name"><span className="field-label">{tr('Name of the test')}</span>
          <input value={b.name} maxLength={120} disabled={ro} placeholder={tr('Grade 9 Mulawin Term 2 Examination Mathematics')} onChange={(e) => edit((x) => ({ ...x, name: e.target.value }))} />
        </label>
        <label className="field bd-class"><span className="field-label">{tr('Class (for the IP and Non-IP counts)')}</span>
          <select value={cls ? cls.id : ''} disabled={ro} onChange={(e) => edit((x) => ({ ...x, classId: e.target.value }))}>
            <option value="">{classes.length ? tr('No class: no limit') : tr('No class yet')}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{tr(classLabel(c))}</option>)}
          </select>
        </label>
        <label className="field bd-subj"><span className="field-label">{tr('Subject')}</span>
          <input list="bd-subjects" value={b.subject || ''} maxLength={60} disabled={ro} placeholder={tr('Mathematics')} onChange={(e) => edit((x) => ({ ...x, subject: e.target.value }))} />
          <datalist id="bd-subjects">{gradeSubjects(cls?.grade).map((s) => <option key={s} value={s} />)}</datalist>
        </label>
        <label className="field bd-term"><span className="field-label">{tr('Term')}</span>
          <select value={b.term || ''} disabled={ro} onChange={(e) => edit((x) => ({ ...x, term: e.target.value }))}>
            <option value="">{tr('Not set')}</option>
            {['1', '2', '3'].map((t) => <option key={t} value={t}>{tr('Term')} {t}</option>)}
          </select>
        </label>
        <label className="field bd-hp"><span className="field-label">{tr('Highest possible score')}</span>
          <input inputMode="numeric" value={b.hp} disabled={ro} title={`${tr('The table has one row for each score, from the highest possible score down to 0.')} ${fmtMax(tr, BUILD_MAX)}`} onChange={(e) => setHp(e.target.value)} />
        </label>
        {list.length > 0 && (
          <label className="field bd-open"><span className="field-label">{tr('Open a saved build')}</span>
            <select value={b.id} onChange={(e) => open(e.target.value)}>
              <option value="">{tr('Choose…')}</option>
              {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {cls && lim.ip + lim.non === 0 && <p className="print-warn">{tr('This class has no learners yet. Add them on the Classes page to get the counts.')}</p>}
      <BuilderCompetencies competencies={b.competencies} sheet={sheet} disabled={ro} onChange={(competencies) => edit((x) => ({ ...x, competencies }))} analysisHost={anHost} />
      <div className="bd-top2">
        <div className="rec-tabs">
          <div className="seg" role="group" aria-label={tr('Report for')} style={{ flexWrap: 'wrap' }}>
            {['ip', 'non', 'all'].map((id) => (
              <button type="button" key={id} className={`${which === id ? 'on' : ''} ${tone(id) ? `bd-s-${tone(id)}` : ''}`} aria-pressed={which === id} title={lim[id] !== null && lim[id] - used[id] > 0 ? fmtLeft(tr, lim[id] - used[id]) : undefined} onClick={() => setWhich(id)}>{label(id)} ({lim[id] === null ? casesOf[id] : `${used[id]} / ${lim[id]}`})</button>
            ))}
          </div>
        </div>
        {cls && <button type="button" className="btn secondary bd-rec" disabled={ro} onClick={() => setRecOpen(true)}>{tr('Use class record scores')}</button>}
      </div>
      {which === 'all' && <p className="muted bd-help">{tr('All learners adds the IP and Non-IP tables together. Choose IP or Non-IP to type.')}</p>}

      {typed && (
        <div className="bd-tools">
          <span className="bd-tools-l">{tr('Set all rows:')}</span>
          {LEVELS.map((lv) => <button type="button" key={lv} className={`rs-int bd-lv ${CHIP[lv]}`} onClick={() => setAllMarks(lv)}>{tr(LEVEL_TEXT[lv])}</button>)}
          <button type="button" className="btn secondary bd-clear" onClick={() => setAllMarks('')} disabled={!Object.keys(marksOf).length}>{tr('Clear levels')}</button>
          <button type="button" className="btn bd-fill" disabled={!fillN || !premium} title={!premium ? tr('Premium feature. Open the License page to try Premium free.') : !fillN ? tr('Choose a class, or type some Freq., so the Builder knows how many learners there are.') : undefined} onClick={pressFill}>{!premium && <Icon name="lock" size={14} />} {b.source ? tr('Fill the Correct numbers at random') : tr('Fill the raw scores at random')}</button>
        </div>
      )}
      {typed && ranked && (
        <div className="bd-tools">
          <span className="chip bd-chip" title={hardTitle(ranked)}>{tr('Hardest')}: <b>{hardNames(ranked)}</b></span>
          <button type="button" className="btn secondary" onClick={() => setAskRank('comp')}>{tr('Change ranking')}</button>
        </div>
      )}
      {typed && canRank && rank?.skip && (
        <div className="bd-tools">
          <span className="muted">{tr('Filling at random, without a competency ranking.')}</span>
          <button type="button" className="btn secondary" onClick={() => setAskRank('comp')}>{tr('Set a ranking')}</button>
        </div>
      )}
      {typed && ctxReady && (
        <div className="bd-tools">
          <span className="chip bd-chip">{tr('Learners')}: <b>{ctxOn && ctxKnown ? `${tr('Strong')} ${stand.STRONG} · ${tr('Average')} ${stand.AVERAGE} · ${tr('Struggling')} ${stand.STRUGGLING}` : tr('random')}</b></span>
          <button type="button" className="btn secondary" onClick={() => setAskRank('learners')}>{tr('Change learners')}</button>
        </div>
      )}
      {b.source && (
        <div className="bd-tools">
          <span className="chip">{tr('Freq. from the class record')}: <b>{[b.source.subject, b.source.term && `${tr('Term')} ${b.source.term}`].filter(Boolean).join(' · ')}</b></span>
          {undo && <button type="button" className="btn secondary" disabled={ro} onClick={undoUse}>{tr('Undo')}</button>}
          <button type="button" className="btn secondary" disabled={ro} onClick={clearFreq}>{tr('Clear the Freq. and Correct')}</button>
        </div>
      )}
      {typed && <p className="muted bd-help">{b.source ? tr('The Freq. came from the class record. Set a level for the rows you want, then fill the Correct numbers, or type them.') : fillN ? fmtPlan(tr, fillN) : tr('Choose a class, or type some Freq., so the Builder knows how many learners there are.')}</p>}
      <div className="rs-split">
        <div className="bd-main">
          <div className="bd-fillbox">
            <div className="table-wrap rs-ladder bd-ladder">
              <table className="table rs-t">
                <thead><tr><th>{tr('Highest possible score')}</th><th>{tr('Freq.')}</th><th>{tr('Score x Freq.')}</th><th>{tr('Correct')}</th><th>{tr('% Mastery')}</th><th>{tr('Interpretation')}</th></tr></thead>
                <tbody>{sheet.ladder.map((r) => (
                  <tr key={r.score} className={r.f === 0 && r.e === null ? 'rs-dim' : ''}>
                    <td className="rs-n"><b>{r.score}</b></td>
                    <td className="rs-n">{typed ? <input className="bd-in" inputMode="numeric" aria-label={`${tr('Freq.')} ${r.score}`} data-bd={`f-${r.score}`} value={cell('freq', r.score)} onChange={(e) => setCell('freq', r.score, e.target.value)} onKeyDown={(e) => move(e, 'f', r.score)} onFocus={(e) => e.target.select()} /> : r.f || ''}</td>
                    <td className="rs-n">{r.f ? r.d : ''}</td>
                    <td className="rs-n">{r.score === 0 ? '' : typed ? <input className={`bd-in${sheet.over.includes(r.score) ? ' bad' : ''}`} inputMode="numeric" aria-label={`${tr('Correct')} ${r.score}`} data-bd={`e-${r.score}`} value={cell('correct', r.score)} onChange={(e) => setCell('correct', r.score, e.target.value)} onKeyDown={(e) => move(e, 'e', r.score)} onFocus={(e) => e.target.select()} /> : show(r.e)}</td>
                    <td className="rs-n">{show(r.pct, '%')}</td>
                    <td>{typed && r.score > 0 ? (
                      <select className={`bd-int ${CHIP[marksOf[r.score] || r.text] || ''}${marksOf[r.score] ? ' set' : ''}`} aria-label={`${tr('Interpretation')} ${r.score}`} value={marksOf[r.score] || ''} onChange={(e) => setMark(r.score, e.target.value)}>
                        <option value="">{r.text ? tr(TEXT_KEY[r.text]) : tr('Not set')}</option>
                        {LEVELS.filter((lv) => lv !== r.text || marksOf[r.score]).map((lv) => <option key={lv} value={lv}>{tr(LEVEL_TEXT[lv])}</option>)}
                      </select>
                    ) : r.text ? <span className={`rs-int ${CHIP[r.text] || ''}`}>{tr(TEXT_KEY[r.text])}</span> : ''}</td>
                  </tr>
                ))}</tbody>
                <tfoot><tr><th>{tr('Total')}</th><th className="rs-n">{sheet.totals.f}</th><th className="rs-n">{sheet.totals.d}</th><th className="rs-n">{show(sheet.totals.e)}</th><th /><th /></tr></tfoot>
              </table>
            </div>
          </div>
          <div className="rs-panel">
            <dl className="rs-bands"><dt>0% - 49%</dt><dd><span className="rs-int bad">{tr('Not mastered')}</span></dd><dt>50% - 74%</dt><dd><span className="rs-int warn">{tr('Nearly mastered')}</span></dd><dt>75% - 100%</dt><dd><span className="rs-int good">{tr('Mastered')}</span></dd></dl>
          </div>
        </div>
        <aside className="rs-side">
          <div className="rs-tiles">
            <div className="rs-tile"><b>{st.highestPossible}</b><span>{tr('Highest possible score')}</span></div>
            <div className="rs-tile"><b>{show(st.highest, '')}</b><span>{tr('Highest score obtained')}</span></div>
            <div className="rs-tile"><b>{show(st.lowest, '')}</b><span>{tr('Lowest score obtained')}</span></div>
            <div className="rs-tile"><b>{st.cases}</b><span>{tr('Total cases')}</span></div>
            <div className="rs-tile"><b>{show(st.mps, '%')}</b><span>MPS</span></div>
            <div className="rs-tile"><b>{st.totalCorrect}</b><span>{tr('Total no. of correct responses')}</span></div>
          </div>
          <h4 className="rs-h bd-comp-h">{tr('Computation')}</h4>
          <div className="rs-tiles two">
            <div className="rs-tile"><small>Score(F)/N</small><span>{tr('Mean')}</span><b>{show(st.mean)}</b></div>
            <div className="rs-tile"><small>{tr('Square root of mean')}</small><span>{tr('Standard deviation')}</span><b>{show(st.sqrtMean)}</b></div>
            <div className="rs-tile"><small>Mean/{tr('No. of items')} x100</small><span>{tr('Mean percentage score')}</span><b>{show(st.mps, '%')}</b></div>
            <div className="rs-tile"><small>F(above the mean)/N x100</small><span>{tr('Score on or above the mean')}</span><b>{show(st.aboveMean, '%')}</b></div>
            <div className="rs-tile wide"><small>MPS/2+50</small><span>{tr('Tabulated mean')}</span><b>{show(st.tabulatedMean)}</b></div>
            {sheet.bands.map((x) => (
              <div key={x.id} className={`rs-tile${x.id === 'high' ? ' wide' : ''}`}><small>F({x.id === 'high' ? `${x.from} - above` : x.id === 'mid' ? `${x.to} - ${x.from}` : `${x.from} - ${x.to}`})/N x100</small><span>{x.label}</span><b>{show(x.pct, '%')}</b></div>
            ))}
          </div>
        </aside>
      </div>
      <div className="bd-foot">
        {notes.map((n) => <p key={n} className="muted tr-note">{tr(n)}</p>)}
        {sheet.balanced === true && <span className="chip good">{tr('Totals match')}</span>}
        {sheet.balanced === false && <span className="chip bad">{tr('Totals do not match')}</span>}
        {total === 0 && <p className="muted">{tr('Nothing is typed yet. Start with Freq.: the number of learners who got each score.')}</p>}
      </div>

      <div ref={setAnHost} /> {/* the competency performance analysis is drawn here, below the scores */}

      {recOpen && cls && (
        <Modal title={tr('Use class record scores')} onClose={() => setRecOpen(false)} wide>
          <BuilderRecordBar cls={cls} year={school.schoolYear} learners={learners.filter((l) => l.classId === cls.id)} disabled={ro} onUse={(f, src) => { setRecOpen(false); useRecord(f, src) }} />
        </Modal>
      )}
      {askUse && (
        <Modal title={tr('Replace the Freq.?')} onClose={() => setAskUse(null)}>
          <p>{tr('The saved scores of the class record replace the Freq. of IP and Non-IP, and the highest possible score of that column is used.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setAskUse(null)}>{tr('Cancel')}</button>
            <button type="button" className="btn" onClick={() => applyUse(askUse)}>{tr('Replace')}</button>
          </div>
        </Modal>
      )}
      {askRank && (canRank || ctxReady) && (
        <FillRankDialog cands={cands} canRank={canRank} initial={ranked} replacing={hasTyped} fillLabel={b.source ? tr('Fill the Correct numbers') : tr('Fill the raw scores')} tab={askRank}
          learners={ctxReady ? groupLearners.map((l) => ({ id: l.id, name: learnerName(l) })) : []} rows={standRows} overrides={overrides} onOverrides={setOverrides} ctxOn={ctxOn} onCtxOn={setCtxOn}
          onUse={useRank} onSkip={() => useRank({ skip: true })} onClose={() => setAskRank(false)} />
      )}
      {askFill && (
        <Modal title={b.source ? tr('Fill the Correct numbers at random?') : tr('Fill the raw scores at random?')} onClose={() => setAskFill(false)}>
          <p>{b.source ? tr('This replaces the Correct numbers typed in this group. The Freq. and the levels you set stay.') : fmtReplace(tr, gk)}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setAskFill(false)}>{tr('Cancel')}</button>
            <button type="button" className="btn" onClick={() => fill()}>{tr('Fill them')}</button>
          </div>
        </Modal>
      )}
      {askDel && (
        <Modal title={tr('Delete this build?')} onClose={() => setAskDel(false)}>
          <p><strong>{b.name}</strong> {tr('will be removed from this device. This cannot be undone.')}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setAskDel(false)}>{tr('Cancel')}</button>
            <button type="button" className="btn danger" onClick={remove}>{tr('Delete')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
const fmtUsed = (tr, f) => `${tr('Freq. taken from the class record: {n} learners.').split('{n}').join(String(f.counted))}${f.left ? ` ${tr('{n} with no score, absent or excused are not counted.').split('{n}').join(String(f.left))}` : ''}${f.rounded ? ` ${tr('{n} decimal scores were rounded.').split('{n}').join(String(f.rounded))}` : ''}`
const gname = (g) => (g === 'ip' ? 'IP' : 'Non-IP')
const fmtFilled = (tr, n, g) => tr('Filled the scores of {n} {group} learners at random. Press the button again for another draw.').split('{n}').join(String(n)).split('{group}').join(gname(g))
const fmtPlan = (tr, n) => tr('Set a level for the rows you want. The Builder makes the scores of {n} learners so each row lands in its level and the totals match. Rows with no level get one at random.').split('{n}').join(String(n))
const fmtReplace = (tr, g) => tr('This replaces the Freq. and Correct typed in {group}. The levels you set stay.').split('{group}').join(gname(g))
const fmtLeft = (tr, n) => tr('{n} left').split('{n}').join(String(n))
const fmtLimit = (tr, g, n) => tr('The class has only {n} {group} learners, so the number was lowered.').split('{n}').join(String(n)).split('{group}').join(g === 'ip' ? 'IP' : 'Non-IP')
const fmtMax = (tr, n) => tr('The highest score the Builder takes is {n}.').split('{n}').join(String(n))
