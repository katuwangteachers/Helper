import { useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { ReadOnlyNote, useLock } from '../components/ReadOnly.jsx'
import { READ_ONLY_TIP } from '../lib/readOnly.js'
import { useT, useLang } from '../components/LangContext.jsx'
import { PAGES } from '../nav.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listTests, saveTest } from '../lib/testStore.js'
import { getMeta } from '../db/db.js'
import { testName, keyStatus, keyForSet, setLettersOf } from '../lib/tests.js'
import { BUBBLE_SIZES, cleanPrint, buildSheet, paperOf, testCode, learnerKey } from '../lib/sheet.js'
import { learnerName, sortLearners, classLabel } from '../lib/classes.js'
import { getCurrentTest, setCurrentTest } from '../lib/currentTest.js'
import { useFlow } from '../lib/flow.js'
import { testLabel } from '../lib/fileNames.js'
import { scanSheet, PX_MM } from '../lib/scan.js'
import { scanByLattice, scanByBoxes, turnByBubblesResult } from '../lib/importSheet.js'
import Combobox from '../components/Combobox.jsx'
import CornerDialog from '../components/CornerDialog.jsx'
import PhoneLinkDialog from '../components/PhoneLinkDialog.jsx'
import { Icon } from '../components/Icons.jsx'
import { useTier } from '../components/TierContext.jsx'
import { sheetsLine } from '../lib/tier.js'
import { announceChange } from '../lib/license.js'
import { usePhoneLink } from '../lib/usePhoneLink.js'
import { checkSheet, fitBubbles } from '../lib/read.js'
import { nearestBubble } from '../lib/fix.js'
import { rescoreRecord } from '../lib/rescore.js'
import { keyFromRows } from '../lib/keySheet.js'
import { sourcesOf, imageDataOf } from '../lib/scanLoad.js'
import { listScores, saveScoreRecord, savePic } from '../lib/scoreStore.js'
import { sheetJpeg, picRecord, sheetRecords } from '../lib/sheetPics.js'
import CheckedSheetsDialog from '../components/CheckedSheetsDialog.jsx'
import { makeScore, planSave, missingLearners, saveBlocker } from '../lib/scores.js'
import './checkPage.css'
import BusyMark from '../components/BusyMark.jsx'
import { useDong } from '../components/DongContext.jsx'

// Check: add photos, scans or a scanner PDF. Each sheet is found by its black squares, turned upright and straightened (s15),
// its QR code is read (s15b: test, learner, page, set), and the shaded bubbles are read and scored against the key (s16).
// s17: a batch queue with progress, and "Save scores" keeps each read sheet (one score per learner per test) in the `scores` store.
// s19: tap a bubble on the sheet (or an item in "Answers read") to correct a reading; the score is worked out again at once.
export default function CheckPage({ school, schoolDone, onGo }) {
  const { st: tierSt } = useTier()
  const tr = useT()
  const { on: ro } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many, o = {}) => fmt(n === 1 ? one : many, { n, ...o })
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [testId, setTestId] = useState('')
  const [opts, setOpts] = useState(cleanPrint(null))
  const [items, setItems] = useState([]) // { id, name, status: 'wait' | 'work' | 'done' | 'fail', res, message }
  const [sel, setSel] = useState('')
  const [corner, setCorner] = useState('') // id of the picture whose corners are being placed by hand (s19b)
  const [over, setOver] = useState(false)
  const [phoneOpen, setPhoneOpen] = useState(false) // the Connect a phone pop-up (s33)
  const { lang } = useLang()
  const [msg, setMsg] = useState('')
  const [showBubbles, setShowBubbles] = useState(false)
  const [keyLetter, setKeyLetter] = useState('A') // which set's answer key is shown in the preview
  const [savedAll, setSavedAll] = useState([]) // score records of this school year's tests
  const [pick, setPick] = useState({}) // sheet id -> learner id chosen by hand (blank sheets, unknown learners)
  const [choice, setChoice] = useState({}) // sheet id -> 'save' | 'skip' when the teacher decided
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')
  const [reviewOpen, setReviewOpen] = useState(false) // the checked answer sheets pop-up (sheets S1)
  const [fixes, setFixes] = useState({}) // sheet id -> { item number: bubble tag, or '' for no answer }
  const [fixN, setFixN] = useState(0) // the item shown in the "Fix this item" box
  const fileInput = useRef(null)
  const busy = useRef(false)
  const queue = useRef([])
  const canvas = useRef(null)
  const { start: startJob, clearJob } = useDong()
  const epoch = useRef(0) // avatar A7: changes when the list is cleared or the page is left, so a running count stops quietly
  const itemsNow = useRef([])
  itemsNow.current = items
  useEffect(() => () => { epoch.current += 1; queue.current = []; clearJob() }, [clearJob])
  // The button on Dong's bubble: take the teacher to the sheet that needs them (not read, then flagged), else the first one read.
  const showSheets = () => {
    const all = itemsNow.current
    const pick = all.find((x) => x.status === 'fail') || all.find((x) => x.status === 'done' && (x.res.flags || []).length > 0) || all.find((x) => x.status === 'done')
    if (!pick) return
    if (pick.res) setSel(pick.id)
    const li = document.querySelector(`[data-sheet="${pick.id}"]`)
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    (async () => {
      const [ts, cl, saved, last, lr] = await Promise.all([listTests(year), listClasses(year), getMeta('printSettings'), getCurrentTest(), listAllLearners()])
      setTests(ts); setClasses(cl); setLearners(lr); setOpts(cleanPrint(saved))
      setSavedAll((await Promise.all(ts.map((x) => listScores(x.id)))).flat())
      setTestId(ts.some((x) => x.id === last) ? last : ts[0]?.id || '')
    })().catch(() => {})
  }, [year])

  const test = tests.find((x) => x.id === testId) || null
  const sheetCap = sheetsLine(tierSt, test?.term) // Free: 100 sheets in each term, counted by the term of the chosen test
  useEffect(() => { if (testId) setCurrentTest(testId) }, [testId]) // every step remembers the same test
  const flow = useFlow(test, savedAll.length)
  const cls = test ? classes.find((c) => c.id === test.classId) || null : null

  // What the QR code of a sheet says, in plain words: which test, which learner, which page and set.
  const readQrOf = (res) => {
    const info = res?.qrInfo
    if (!info) return null
    const owner = tests.find((x) => testCode(x) === info.test) || null // the test this sheet was printed for
    const who = info.learner ? learners.find((l) => learnerKey(l.id) === info.learner) || null : null
    return { info, owner, who }
  }
  const qrShort = (res) => {
    const q = readQrOf(res)
    if (!q) return res.qrText ? tr('QR not from Katuwang') : ''
    if (q.info.key) return tr('Key sheet')
    if (q.info.learner) return q.who ? learnerName(q.who) : tr('Learner not in your classes')
    return tr('Blank sheet')
  }

  // Work through the queue one picture at a time so the page stays usable.
  const pump = async () => {
    if (busy.current) return
    busy.current = true
    while (queue.current.length) {
      // avatar A7: one count for each run of pictures. Pictures added meanwhile wait for the next run.
      const total = queue.current.length
      const mine = epoch.current
      const run = startJob('check', { total, go: showSheets })
      let n = 0
      let failedN = 0
      try {
        while (n < total && queue.current.length && mine === epoch.current) {
          const job = queue.current.shift()
          let flagged = false
          setItems((all) => all.map((x) => (x.id === job.id ? { ...x, status: 'work' } : x)))
          await new Promise((r) => setTimeout(r, 20))
          try {
            const img = await imageDataOf(job.blob)
            const cust = tests.find((t) => t.id === testId)?.customSheet // s40: an imported sheet
            let res
            if (cust?.kind === 'boxes') res = scanByBoxes(img, cust) // its own black boxes were set: they line the page up, the bubbles tell which way is up
            else {
              const ng = !!cust // an imported sheet has another layout: its bubbles tell which way is up, not Katuwang's header or QR
              res = scanSheet(img, { papers: [opts.paper], noGuess: ng }) // the paper chosen on the Print page first, then any paper
              if (!res.ok) { const any = scanSheet(img, { noGuess: ng }); if (any.ok) res = any }
              if (cust && res.ok) res = turnByBubblesResult(res, cust)
              if (!res.ok && cust?.kind === 'lattice') { const lat = scanByLattice(img, cust); if (lat.ok) res = lat } // read without boxes
            }
            setItems((all) => all.map((x) => (x.id === job.id ? { ...x, status: res.ok ? 'done' : 'fail', res: res.ok ? res : null, message: res.ok ? '' : res.reason } : x)))
            if (res.ok) { setSel((s) => s || job.id); flagged = (res.flags || []).length > 0 } else failedN += 1
          } catch {
            failedN += 1
            setItems((all) => all.map((x) => (x.id === job.id ? { ...x, status: 'fail', message: tr('This file could not be opened as a picture.') } : x)))
          }
          n += 1
          if (mine === epoch.current) run.step({ done: n, flagged: flagged ? n : undefined }) // flagged only when the checker itself reports something to look at
        }
        if (mine === epoch.current) run.finish({ failed: failedN, go: showSheets })
      } catch {
        if (mine === epoch.current) run.fail({ go: showSheets })
      }
    }
    busy.current = false
  }

  const add = async (files, from = '') => {
    setMsg('')
    const made = []
    for (const f of Array.from(files || [])) {
      try {
        for (const s of await sourcesOf(f)) made.push({ id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: s.name, blob: s.blob, phone: from === 'phone' })
      } catch (e) {
        setMsg(fmt(e.message === 'NO_PDF_IMAGES' ? '{f}: no scanned pictures were found in this PDF. Save the pages as JPG or PNG pictures and add those.' : '{f} could not be read.', { f: f.name }))
      }
    }
    if (!made.length) return
    setItems((all) => [...all, ...made.map((m) => ({ id: m.id, name: m.name, blob: m.blob, phone: m.phone, status: 'wait', res: null, message: '' }))])
    queue.current.push(...made)
    pump()
  }
  // s33: pictures that the connected phone sends come in here like an upload, tagged "from phone".
  const phone = usePhoneLink({ open: phoneOpen, lang, onFiles: (fs) => add(fs, 'phone') })
  // s19b: straighten again from four corners placed by hand.
  const placeCorners = async (id, frac) => {
    const item = items.find((x) => x.id === id)
    try {
      const img = await imageDataOf(item.blob)
      const cust = tests.find((t) => t.id === testId)?.customSheet
      let res = scanSheet(img, { papers: [opts.paper], noGuess: !!cust, corners: frac.map(([x, y]) => [x * img.width, y * img.height]) })
      if (cust && res.ok) res = turnByBubblesResult(res, cust)
      if (!res.ok) return res.reason
      setItems((all) => all.map((x) => (x.id === id ? { ...x, status: 'done', res, message: '' } : x)))
      setSel(id)
      return ''
    } catch { return tr('This picture could not be opened again.') }
  }
  const clear = () => { epoch.current += 1; queue.current = []; clearJob(); setItems([]); setSel(''); setFixes({}); setFixN(0) }

  const cur = items.find((x) => x.id === sel && x.res) || null
  const qr = cur ? readQrOf(cur.res) : null
  const sheetTest = qr?.owner || test // the test named in the QR code, else the one chosen above
  const pageNo = qr ? Math.max(1, qr.info.page) : 1
  // Read and score a sheet once; the answer is kept until the sheet, the test or the print settings change.
  const cache = useRef(new Map())
  const analyse = (x) => {
    if (!x?.res) return null
    const q = readQrOf(x.res)
    const owner = q?.owner || test
    if (!owner) return null
    const set = q?.info.set || '', pn = q ? Math.max(1, q.info.page) : 1
    const key = [x.id, owner.id, owner.updated, set, pn, x.res.paper, q?.info.bubble || '', school.schoolName || '', JSON.stringify(opts), JSON.stringify(fixes[x.id] || {})].join('|')
    let hit = cache.current.get(key)
    if (!hit) {
      // The bubble size is found from the picture: the layout is built for each size (the one in the QR code only, when it has one) and the one
      // whose rings sit on the printed circles wins; it is also moved to fit if the header is a little higher or lower than now.
      const cls = classes.find((c) => c.id === owner.classId) || null
      const sizes = q?.info.bubble ? [q.info.bubble] : [...new Set([opts.bubble, ...BUBBLE_SIZES.map((b) => b.value)].filter((v) => v))]
      const lays = sizes.map((v) => buildSheet({ school, test: owner, cls, opts: { ...opts, paper: x.res.paper, bubble: v }, set }))
      const fit = fitBubbles(x.res.rectified, lays.map((l, i) => ({ key: sizes[i], bubbles: (l.pages[pn - 1] || l.pages[0]).bubbles })))
      const lay = lays[Math.max(0, sizes.indexOf(fit?.key))] || lays[0]
      const bubbles = fit ? fit.bubbles : (lay.pages[pn - 1] || lay.pages[0]).bubbles
      const pageItems = new Set(lay.pages.flatMap((p) => p.bubbles.map((b) => b.n))).size
      hit = { bubbles, pageItems, read: checkSheet(x.res.rectified, bubbles, owner, set, fixes[x.id] || {}) }
      if (cache.current.size > 300) cache.current.clear()
      cache.current.set(key, hit)
    }
    return hit
  }
  const an = analyse(cur)
  const read = an?.read || null
  const pageBubbles = an?.bubbles || null
  const layout = an // (the drawing only needs to know there is something to draw)
  const shortList = (rows) => rows.map((r) => r.n).join(', ')
  const needLook = read ? read.rows.filter((r) => r.special !== 'void' && (r.status === 'double' || r.status === 'blank' || r.status === 'light')) : []

  // s19: correct one item of the open sheet. Tapping the bubble that already counts (after a fix) clears the answer.
  const setFix = (n, tag) => {
    if (!cur) return
    const was = read?.rows.find((r) => r.n === n)
    const value = was?.fixed && was.answer === tag ? '' : tag
    setFixes((f) => ({ ...f, [cur.id]: { ...(f[cur.id] || {}), [n]: value } })); setFixN(n)
    if (cur.saved) setItems((all) => all.map((x) => (x.id === cur.id ? { ...x, saved: false } : x))) // changed after saving: it can be saved again
  }
  const undoFix = (n) => setFixes((f) => { const o = { ...(f[cur.id] || {}) }; delete o[n]; return { ...f, [cur.id]: o } })
  const tapSheet = (e) => {
    if (!pageBubbles || !read || !cur) return
    const cv = canvas.current, box = cv.getBoundingClientRect()
    const mmX = ((e.clientX - box.left) * cv.width / box.width) / PX_MM - read.shift[0]
    const mmY = ((e.clientY - box.top) * cv.height / box.height) / PX_MM - read.shift[1]
    const b = nearestBubble(pageBubbles, mmX, mmY)
    if (b) setFix(b.n, b.tag)
  }
  const fixRow = read && fixN ? read.rows.find((r) => r.n === fixN) : null
  const fixTags = fixRow ? [...new Set((pageBubbles || []).filter((b) => b.n === fixN).map((b) => b.tag))] : []
  const fixCount = cur ? Object.keys(fixes[cur.id] || {}).length : 0

  // s20b: a scanned KEY sheet can become the answer key of its test (Set A order), after the teacher looks at what would change.
  const [keyMsg, setKeyMsg] = useState('')
  const keyUse = qr?.info.key && qr.owner && read && read.match >= 0.6 ? keyFromRows(qr.owner, qr.info.set, read.rows) : null
  const useAsKey = async () => {
    if (ro || !keyUse || keyUse.error || !qr?.owner) return
    setKeyMsg('')
    try {
      await saveTest({ ...qr.owner, key: keyUse.key })
      setTests(await listTests(year))
      setKeyMsg(fmt('Answer key of “{n}” saved from this sheet.', { n: testName(qr.owner) }))
    } catch { setKeyMsg(tr('The key could not be saved. Try again.')) }
  }

  // s17: what each read sheet needs before it can be saved (whose paper, any clash), and the save itself.
  const rowsInfo = items.filter((x) => x.status === 'done').map((x) => {
    const q = readQrOf(x.res), a = analyse(x), owner = q?.owner || test
    const learnerId = q?.who?.id || pick[x.id] || ''
    return { x, a, q, owner, learnerId, page: q ? Math.max(1, q.info.page) : 1, set: q?.info.set || '', file: x.name }
  })
  const plans = {}
  for (const id of new Set(rowsInfo.map((r) => r.owner?.id).filter(Boolean))) {
    Object.assign(plans, planSave(rowsInfo.filter((r) => r.owner?.id === id && !r.x.saved).map((r) => ({ id: r.x.id, learnerId: r.learnerId, page: r.page, file: r.file })), savedAll.filter((v) => v.testId === id)))
  }
  const info = {}
  for (const r of rowsInfo) {
    const plan = plans[r.x.id] || { state: 'new' }
    const blocker = saveBlocker({ read: r.a?.read, test: r.owner, learnerId: r.learnerId, isKey: !!r.q?.info.key })
    const decision = choice[r.x.id] || (plan.state === 'new' ? 'save' : 'skip')
    info[r.x.id] = { ...r, plan, blocker, decision, ready: !blocker && decision === 'save' && !r.x.saved }
  }
  const readyRows = rowsInfo.map((r) => info[r.x.id]).filter((r) => r.ready)
  const useThis = (id) => { // make this sheet the one to save for its learner and page; the others of the list for them are skipped
    const me = info[id]; const next = { ...choice, [id]: 'save' }
    for (const o of Object.values(info)) if (o.x.id !== id && o.learnerId && o.learnerId === me.learnerId && o.page === me.page && o.owner?.id === me.owner?.id) next[o.x.id] = 'skip'
    setChoice(next)
  }
  const saveAll = async () => {
    if (ro) return
    setSaving(true); setSaveMsg('')
    try {
      const local = new Map(savedAll.map((v) => [v.id, v])), done = []; let lost = 0
      for (const r of readyRows) {
        const learner = learners.find((l) => l.id === r.learnerId); if (!learner) continue
        const rec = makeScore({ test: r.owner, learner, set: r.set, page: r.page, read: r.a.read, file: r.file, scanFlags: r.x.res.flags, previous: local.get(`sc_${r.owner.id}_${learner.id}`) || null })
        await saveScoreRecord(rec); local.set(rec.id, rec); done.push(r.x.id)
        try { // sheets S1: keep the picture of the sheet too, so it can be reviewed and exported later
          await savePic(picRecord({ test: r.owner, learner, set: r.set, page: r.page, paper: r.x.res.paper, bubbles: r.a.bubbles, shift: r.a.read.shift, file: r.file, ...sheetJpeg(r.x.res.rectified) }))
        } catch { lost++ }
      }
      announceChange() // the sheet counter on the Free plan moved: read the license status again
      setSavedAll([...local.values()])
      setItems((all) => all.map((x) => (done.includes(x.id) ? { ...x, saved: true } : x)))
      setSaveMsg(fmt(done.length === 1 ? 'Saved 1 score on this device.' : 'Saved {n} scores on this device.', { n: done.length }) + (lost ? ` ${fmt(lost === 1 ? 'The picture of 1 sheet could not be kept.' : 'The pictures of {n} sheets could not be kept.', { n: lost })}` : ''))
    } catch (e) { announceChange(); setSaveMsg(e?.message && /Free plan/.test(e.message) ? e.message : tr('The scores could not be saved. Try again.')) }
    setSaving(false)
  }
  const working = items.filter((x) => x.status === 'wait' || x.status === 'work').length
  const savedOfTest = test ? savedAll.filter((v) => v.testId === test.id) : []
  const classLearners = cls ? sortLearners(learners.filter((l) => l.classId === cls.id), true) : []
  const missing = missingLearners(classLearners, savedOfTest)
  // s20: saved sheets whose score no longer matches the answer key of the test (key added or changed after checking).
  const stale = useMemo(() => {
    if (!test || !savedOfTest.length) return []
    const pageMaps = {}
    const pageOf = (set) => {
      if (!pageMaps[set || 'A']) {
        const m = {}
        try { buildSheet({ school, test, cls, opts, set }).pages.forEach((pg, i) => pg.bubbles.forEach((b) => { m[b.n] = i + 1 })) } catch { /* no layout: treat as one page */ }
        pageMaps[set || 'A'] = m
      }
      return (n) => pageMaps[set || 'A'][n] || 1
    }
    return savedOfTest.map((rec) => rescoreRecord(test, rec, pageOf(rec.set))).filter(Boolean)
  }, [test, savedAll, school, cls, opts]) // eslint-disable-line react-hooks/exhaustive-deps
  const [rescoring, setRescoring] = useState(false)
  const rescoreAll = async () => {
    if (ro) return
    setRescoring(true); setSaveMsg('')
    try {
      for (const rec of stale) await saveScoreRecord(rec)
      const ids = new Set(stale.map((r) => r.id))
      setSavedAll((all) => [...all.filter((v) => !ids.has(v.id)), ...stale])
      setSaveMsg(fmt(stale.length === 1 ? 'Re-scored 1 saved sheet.' : 'Re-scored {n} saved sheets.', { n: stale.length }))
    } catch { setSaveMsg(tr('The scores could not be saved. Try again.')) }
    setRescoring(false)
  }

  // Draw the straightened sheet, the six squares and (optionally) where the bubbles of page 1 should be.
  useEffect(() => {
    const cv = canvas.current
    if (!cv || !cur) return
    const r = cur.res.rectified
    cv.width = r.width; cv.height = r.height
    const ctx = cv.getContext('2d')
    const id = ctx.createImageData(r.width, r.height)
    for (let i = 0; i < r.data.length; i++) { const v = r.data[i]; id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255 }
    ctx.putImageData(id, 0, 0)
    const ring = (b, color, width, dash = []) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash)
      ctx.beginPath(); ctx.arc((b.x + shx) * PX_MM, (b.y + shy) * PX_MM, b.r * 1.35 * PX_MM, 0, 6.2832); ctx.stroke(); ctx.setLineDash([])
    }
    const [shx, shy] = read ? read.shift : [0, 0]
    if (pageBubbles && showBubbles) for (const b of pageBubbles) ring({ ...b, r: b.r / 1.35 }, 'rgba(214, 60, 40, 0.9)', 1.5)
    if (pageBubbles && read) {
      const at = (n, tag) => pageBubbles.find((b) => b.n === n && b.tag === tag)
      for (const row of read.rows) {
        if (row.special === 'void') continue
        const hasKey = read.haveKey || row.special === 'bonus'
        for (const tag of row.marks) {
          const b = at(row.n, tag); if (!b) continue
          if (row.status === 'double') ring(b, 'rgba(230, 150, 20, 0.98)', 3.5)
          else ring(b, !hasKey ? 'rgba(40, 110, 200, 0.95)' : row.correct ? 'rgba(30, 150, 80, 0.98)' : 'rgba(210, 55, 40, 0.98)', 3.5)
        }
        if (row.fixed) for (const tag of row.marks) { const b = at(row.n, tag); if (b) ring({ ...b, r: b.r * 1.3 / 1.35 }, 'rgba(110, 70, 190, 0.98)', 2.5) } // the teacher's fix
        if (hasKey && row.correct === false && row.key) { const b = at(row.n, row.key); if (b) ring(b, 'rgba(30, 150, 80, 0.95)', 2.5, [6, 5]) } // where the answer was
      }
    }
    for (const m of cur.res.marks) {
      ctx.strokeStyle = m.found ? 'rgba(30, 150, 80, 0.95)' : 'rgba(230, 150, 20, 0.95)'; ctx.lineWidth = 3
      ctx.strokeRect((m.x - 4) * PX_MM, (m.y - 4) * PX_MM, 8 * PX_MM, 8 * PX_MM)
    }
  }, [cur, layout, read, showBubbles, pageBubbles])

  const done = items.filter((x) => x.status === 'done').length
  const failed = items.filter((x) => x.status === 'fail').length

  return (
    <section className="page wide">
      <PageHeader id="check" onGo={onGo} hints={flow.hints} />
      <ReadOnlyNote />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {tests.length === 0 ? (
        <div className="card banner">
          <p><strong>{tr('Build a test first.')}</strong> {tr('Checking needs a test, so the checker knows the parts and the key.')}</p>
          <button type="button" className="btn" onClick={() => onGo('test')}>{tr('Go to Test')}</button>
        </div>
      ) : (
      <div className="check-layout">
        <div className="card">
          <label className="field">
            <span className="field-label">{tr('Test')}</span>
            <select value={testId} onChange={(e) => setTestId(e.target.value)} disabled={!tests.length}>
              {!tests.length && <option value="">{tr('No tests yet')}</option>}
              {tests.map((x) => <option key={x.id} value={x.id}>{testLabel(classes, x, school.schoolYear)}</option>)}
            </select>
          </label>
          {test && (() => {
            // The answer key of the chosen test, so the teacher can see what the papers will be scored against before checking.
            const st = keyStatus(test), letters = setLettersOf(test), L = letters.includes(keyLetter) ? keyLetter : 'A'
            const kf = keyForSet(test, L), allSet = st.needed > 0 && st.set === st.needed, none = st.set === 0
            return (
              <details className="check-key" open={!allSet}>
                <summary>
                  <strong>{tr('Answer key')}</strong>
                  <span className={`chip${allSet ? "" : " key-bad"}`}>{none ? tr('Not set') : allSet ? fmt('{a} of {b} set', { a: st.set, b: st.needed }) : fmt('{a} of {b} set', { a: st.set, b: st.needed })}</span>
                </summary>
                {none && <p className="print-warn">{tr('This test has no answer key yet, so papers are read but not scored. Set the key on the Test page, or scan a key sheet here.')}</p>}
                {!none && !allSet && <p className="print-warn">{fmt('{n} items have no answer in the key yet. Those items will not be scored.', { n: st.needed - st.set })}</p>}
                {letters.length > 1 && (
                  <div className="check-key-sets" role="tablist">{letters.map((x) => <button type="button" key={x} role="tab" aria-selected={x === L} className={`btn secondary${x === L ? ' on' : ''}`} onClick={() => setKeyLetter(x)}>{tr('Set')} {x}</button>)}</div>
                )}
                {!kf.ready ? <p className="print-warn">{tr('This set needs a new shuffle on the Test page first.')}</p> : (
                  <div className="check-grid check-key-grid">
                    {kf.key.map((a, i) => {
                      const sp = kf.special[i + 1]
                      return <span key={i} className={`check-cell check-key-cell ${a || sp ? '' : 'warn'} ${sp === 'void' ? 'void' : ''}`}><i>{i + 1}</i>{sp === 'void' ? tr('void') : sp === 'bonus' ? tr('bonus') : a || '–'}</span>
                    })}
                  </div>
                )}
                <div className="actions"><button type="button" className="btn secondary" onClick={() => onGo('test')}>{tr('Change the key on the Test page')}</button></div>
              </details>
            )
          })()}
          <div className="check-buttons">
            <button type="button" className="btn" onClick={() => setPhoneOpen(true)}><Icon name="phone" size={20} /> {tr('Connect a phone')}</button>
          </div>
          {sheetRecords(savedOfTest).length > 0 && (
            <button type="button" className="btn secondary check-review" onClick={() => setReviewOpen(true)}><Icon name="check" size={18} /> {tr('Checked answer sheets')} · {sheetRecords(savedOfTest).length}</button>
          )}
          {phone.connected
            ? <button type="button" className="chip phone-chip" onClick={() => setPhoneOpen(true)}><Icon name="phone" size={14} /> {tr('Phone connected')} · {pl(phone.taken, '{n} photo', '{n} photos')}</button>
            : <p className="muted">{tr('The phone takes the pictures, this page reads them.')}</p>}
          <div className={`check-drop ${over ? 'over' : ''}`} role="button" tabIndex={0}
               onClick={() => fileInput.current?.click()}
               onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.current?.click() } }}
               onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
               onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files) }}>
            <svg className="check-drop-line" aria-hidden="true"><rect x="1" y="1" rx="12" ry="12" /></svg>
            <input ref={fileInput} type="file" multiple accept="image/*,application/pdf,.pdf" tabIndex={-1} aria-hidden="true" onClick={(e) => e.stopPropagation()} onChange={(e) => { add(e.target.files); e.target.value = '' }} />
            <strong>{tr('Add photos or a scanner PDF')}</strong>
            <p className="muted">{fmt('Drop them here or tap to choose. One answer sheet in each picture. Paper: {p} (from the Print page; other sizes are found too).', { p: paperOf(opts.paper).label.split(' (')[0] })}</p>
          </div>
          {msg && <p className="error" role="alert">{msg}</p>}
          {items.length > 0 && (
            <>
              {working > 0 && (
                <div className="check-progress" role="status"><BusyMark label="" size={26} /><progress max={items.length} value={items.length - working} /><span>{fmt('Reading {a} of {b}…', { a: items.length - working + 1, b: items.length })}</span></div>
              )}
              <p className="muted">{fmt(failed ? '{d} of {n} straightened, {f} could not be read.' : '{d} of {n} straightened.', { d: done, n: items.length, f: failed })}</p>
              <ul className="check-list">
                {items.map((x) => (
                  <li key={x.id} data-sheet={x.id} className={sel === x.id ? 'on' : ''}>
                    <button type="button" className="check-item" onClick={() => x.res && setSel(x.id)} disabled={!x.res && x.status !== 'fail'}>
                      {(() => {
                        const q = x.status === 'done' ? readQrOf(x.res) : null
                        const who = q?.info.learner && q.who ? learnerName(q.who) : ''
                        const m = /^(.*) \(page (\d+)\)$/.exec(x.name)
                        const file = m ? m[1] : x.name
                        const sub = m ? `${tr('Page')} ${m[2]} · ${file}` : file
                        return (
                          <>
                            <span className="ck-title">{who || (m ? `${tr('Page')} ${m[2]}` : file)}</span>
                            <span className="ck-sub" title={x.name}>{who || m ? sub : ''}</span>
                            <span className="ck-chips">
                              {x.phone && <span className="chip dim">{tr('From phone')}</span>}
                              {x.status === 'wait' && <span className="chip dim">{tr('Waiting')}</span>}
                              {x.status === 'work' && <span className="chip">{tr('Working…')}</span>}
                              {x.status === 'done' && (() => { const r = analyse(x)?.read; return r && r.haveKey ? <span className="chip ck-score">{r.score} / {r.total}</span> : null })()}
                              {x.status === 'done' && <span className={`chip ${x.res.found < 6 ? 'warn' : ''}`}>{fmt('{n} of 6 marks', { n: x.res.found })}</span>}
                              {x.status === 'done' && !who && qrShort(x.res) && <span className="chip">{qrShort(x.res)}</span>}
                              {x.status === 'done' && x.res.flags.length > 0 && <span className="chip warn">{fmt('{n} to look at', { n: x.res.flags.length })}</span>}
                              {x.status === 'fail' && <span className="chip warn">{tr('Not read')}</span>}
                            </span>
                          </>
                        )
                      })()}
                    </button>
                    {x.status === 'fail' && x.message && <p className="error">{tr(x.message)}</p>}
                    {x.blob && (x.status === 'fail' || (x.status === 'done' && !x.saved && (x.res.found < 6 || x.res.flags.length > 0))) && (
                      <button type="button" className="ghost check-hand" onClick={() => setCorner(x.id)}>{tr('Place the corners by hand')}</button>
                    )}
                    {x.status === 'done' && info[x.id] && (() => {
                      const r = info[x.id], pool = r.owner ? sortLearners(learners.filter((l) => l.classId === r.owner.classId), true) : []
                      if (x.saved) return <p className="check-note ok">{r.learnerId ? fmt('Saved for {n}.', { n: learnerName(learners.find((l) => l.id === r.learnerId) || {}) }) : tr('Saved.')}</p>
                      return (
                        <div className="check-note">
                          {!r.q?.who && !r.q?.info.key && r.owner && (
                            <div className="check-who"><label htmlFor={`who-${x.id}`}>{tr('Whose paper?')}</label>
                              <Combobox id={`who-${x.id}`} value={pick[x.id] ? learnerName(pool.find((l) => l.id === pick[x.id]) || {}) : ''}
                                options={pool.map((l) => ({ id: l.id, label: learnerName(l) }))} limit={200}
                                placeholder={tr('Type or choose a name…')} emptyText={tr('No learner matches your search.')}
                                onPick={(o) => setPick((p) => ({ ...p, [x.id]: o.id }))}
                                onClear={() => setPick((p) => ({ ...p, [x.id]: '' }))} />
                            </div>
                          )}
                          {r.plan.state !== 'new' && (
                            <p className="print-warn">{fmt(r.plan.state === 'saved' ? 'A different sheet is already saved for this learner ({f}).' : 'Another sheet in this list is for the same learner ({f}).', { f: r.plan.other })}{' '}
                              {r.decision === 'skip'
                                ? <button type="button" className="btn secondary" onClick={() => useThis(x.id)}>{tr(r.plan.state === 'saved' ? 'Replace the saved one' : 'Use this one instead')}</button>
                                : <span>{tr('This one will be saved.')} <button type="button" className="btn secondary" onClick={() => setChoice((c) => ({ ...c, [x.id]: 'skip' }))}>{tr('Skip it')}</button></span>}
                            </p>
                          )}
                          {r.blocker && r.learnerId !== '' && <p className="muted">{tr('Not saved yet:')} {tr(r.blocker)}</p>}
                        </div>
                      )
                    })()}
                  </li>
                ))}
              </ul>
              {sheetCap && <p className={`chip lic-limit${sheetCap.full ? ' full' : ''}`} role="status">{tr(sheetCap.text).split('{used}').join(sheetCap.used).split('{limit}').join(sheetCap.limit)}</p>}
              <div className="actions">
                <button type="button" className="btn" disabled={!readyRows.length || saving || ro} title={ro ? tr(READ_ONLY_TIP) : undefined} onClick={saveAll}>{saving ? tr('Saving…') : readyRows.length ? pl(readyRows.length, 'Save {n} score', 'Save {n} scores') : tr('Nothing to save yet')}</button>
                <button type="button" className="btn secondary" onClick={() => { clear(); setPick({}); setChoice({}); setSaveMsg('') }}>{tr('Clear the list')}</button>
              </div>
              {saveMsg && <p className="muted" role="status">{saveMsg}</p>}
            </>
          )}
          {stale.length > 0 && (
            <div className="check-note">
              <p className="print-warn">{pl(stale.length, 'The answer key of this test changed after 1 sheet was checked, so its score is out of date. It was not changed yet.', 'The answer key of this test changed after {n} sheets were checked, so their scores are out of date. They were not changed yet.')}</p>
              <div className="actions"><button type="button" className="btn" disabled={rescoring || ro} title={ro ? tr(READ_ONLY_TIP) : undefined} onClick={rescoreAll}>{rescoring ? tr('Working…') : pl(stale.length, 'Re-score {n} saved sheet', 'Re-score {n} saved sheets')}</button></div>
              {saveMsg && items.length === 0 && <p className="muted" role="status">{saveMsg}</p>}
            </div>
          )}
          {test && cls && classLearners.length > 0 && (
            <details className="check-missing" open={savedOfTest.length > 0}>
              <summary>{fmt('{a} of {b} learners checked for this test', { a: savedOfTest.length, b: classLearners.length })}</summary>
              {missing.length > 0 ? <p className="muted"><b>{tr('No paper yet:')}</b> {missing.map((l) => learnerName(l)).join('; ')}.</p> : <p className="muted">{fmt('Every learner of {c} has a score.', { c: tr(classLabel(cls)) })}</p>}
            </details>
          )}
        </div>

        <div className="card check-view">
          {!cur ? (
            <>
              <p className="muted">{tr('Add a picture of an answer sheet. It is turned upright and straightened here, the shaded bubbles are read and the paper is scored with the answer key. Green rings are right, red are wrong, orange need a look.')}</p>
              {sheetRecords(savedOfTest).length > 0 && (
                <div className="check-note">
                  <p>{pl(sheetRecords(savedOfTest).length, '{n} checked sheet is saved for this test.', '{n} checked sheets are saved for this test.')}</p>
                  <div className="actions"><button type="button" className="btn" onClick={() => setReviewOpen(true)}>{tr('Review checked answer sheets')}</button></div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="chips">
                <span className="chip">{cur.res.paperLabel.split(' (')[0]}</span>
                {cur.res.qrInfo?.bubble && <span className="chip">{tr('Bubble')}: {tr(BUBBLE_SIZES.find((b) => b.value === cur.res.qrInfo.bubble)?.label || '')}</span>}
                <span className="chip">{cur.res.found} of 6 marks</span>
                <span className="chip">{fmt('off by {n} mm', { n: cur.res.residual })}</span>
                <span className="chip">{fmt('about {n} dpi', { n: cur.res.dpi })}</span>
                {!cur.res.qrText && <span className="chip dim">{tr(cur.res.upsideDown === 'unknown' ? 'QR not seen' : 'QR not read')}</span>}
              </div>
              {cur.res.qrText && !qr && <p className="print-warn">{tr('This sheet has a QR code, but it is not a Katuwang answer sheet code.')}</p>}
              {qr && (
                <div className="check-qr">
                  <div className="chips">
                    <span className="chip">{qr.info.key ? tr('Key sheet') : qr.info.learner ? (qr.who ? learnerName(qr.who) : tr('Learner not in your classes')) : tr('Blank sheet')}</span>
                    <span className="chip">{qr.owner ? testName(qr.owner) : fmt('Test {c}', { c: qr.info.test })}</span>
                    <span className="chip">{tr('Page')} {qr.info.page}</span>
                    {qr.info.set && <span className="chip">{fmt('Set {L}', { L: qr.info.set })}</span>}
                  </div>
                  {!qr.owner && <p className="print-warn">{fmt('This sheet was printed for a test that is not among this school year\'s tests (code {c}). The red circles below use the test chosen above.', { c: qr.info.test })}</p>}
                  {qr.owner && test && qr.owner.id !== test.id && (
                    <p className="print-warn">{fmt('This sheet belongs to “{n}”, not the test chosen above.', { n: testName(qr.owner) })} <button type="button" className="btn secondary" onClick={() => setTestId(qr.owner.id)}>{tr('Choose that test')}</button></p>
                  )}
                  {qr.info.learner && !qr.who && <p className="print-warn">{fmt('The learner on this sheet is not in your classes (ID {id}). The class may have been deleted or the sheet is from another device.', { id: qr.info.learner })}</p>}
                </div>
              )}
              {keyUse && (
                <div className="check-note">
                  {keyUse.error ? <p className="print-warn">{tr(keyUse.error)}</p> : (
                    <>
                      <p><b>{tr('Key sheet')}:</b> {pl(keyUse.read, '{n} answer read', '{n} answers read')}{keyUse.same ? `, ${fmt('{n} the same as the saved key', { n: keyUse.same })}` : ''}{keyUse.changed.length ? `, ${fmt(keyUse.changed.some((c) => c.from) ? '{n} would be new or changed' : '{n} would be new', { n: keyUse.changed.length })}` : ''}.</p>
                      {keyUse.changed.length > 0 && <p className="muted">{keyUse.changed.slice(0, 12).map((c) => `${tr('Item')} ${c.n}: ${c.from || '–'} → ${c.to}`).join('; ')}{keyUse.changed.length > 12 ? `; ${fmt('and {n} more', { n: keyUse.changed.length - 12 })}` : ''}.</p>}
                      {keyUse.notRead.length > 0 && <p className="print-warn">{fmt('Not used (blank or two bubbles): item {l}. The saved key keeps its answer there. Fix them below, or on the Test page.', { l: keyUse.notRead.join(', ') })}</p>}
                      <div className="actions"><button type="button" className="btn" disabled={keyUse.changed.length === 0 || ro} title={ro ? tr(READ_ONLY_TIP) : undefined} onClick={useAsKey}>{tr(keyUse.changed.length ? 'Use this as the answer key' : 'Key already matches')}</button></div>
                    </>
                  )}
                  {keyMsg && <p className="muted" role="status">{keyMsg}</p>}
                </div>
              )}
              {read && (
                <div className="check-score">
                  {read.haveKey ? (
                    <div className="check-total"><b>{read.score}</b><span> / {read.total}</span><small>{read.rows.length < (an?.pageItems || 0) ? ` · ${fmt('this page only (page {n})', { n: pageNo })}` : ` ${tr('points')}`}</small></div>
                  ) : (
                    <p className="print-warn">{fmt(qr?.info.set ? 'No answer key for this test (Set {L}) yet, so the answers are read but not scored. Add the key on the Test page and come back.' : 'No answer key for this test yet, so the answers are read but not scored. Add the key on the Test page and come back.', { L: qr?.info.set || '' })}</p>
                  )}
                  <div className="chips">
                    {read.haveKey && <span className="chip">{fmt('{n} right', { n: read.right })}</span>}
                    {read.haveKey && <span className="chip">{fmt('{n} wrong', { n: read.wrong })}</span>}
                    <span className="chip dim">{fmt('{n} blank', { n: read.blank })}</span>
                    {read.doubles > 0 && <span className="chip dim">{fmt('{n} double', { n: read.doubles })}</span>}
                    {read.light > 0 && <span className="chip dim">{fmt('{n} faint', { n: read.light })}</span>}
                    {fixCount > 0 && <span className="chip">{fmt('{n} fixed by you', { n: fixCount })}</span>}
                  </div>
                  {read.flags.length > 0 && <ul className="check-flags print-warn">{read.flags.map((f, i) => <li key={i}>{tr(f)}</li>)}</ul>}
                  {needLook.length > 0 && read.match >= 0.6 && (
                    <p className="muted"><b>{tr('Needs a look:')}</b> {needLook.filter((r) => r.status === 'double').length > 0 && <>{fmt('two bubbles on item {l}.', { l: shortList(needLook.filter((r) => r.status === 'double')) })} </>}{needLook.filter((r) => r.status === 'light').length > 0 && <>{fmt('faint mark on item {l}.', { l: shortList(needLook.filter((r) => r.status === 'light')) })} </>}{needLook.filter((r) => r.status === 'blank').length > 0 && <>{fmt('blank: item {l}.', { l: shortList(needLook.filter((r) => r.status === 'blank')) })}</>}</p>
                  )}
                  {fixRow && (
                    <div className="check-fix" role="group" aria-label={fmt('Fix item {n}', { n: fixN })}>
                      <b>{tr('Item')} {fixN}</b>
                      <span className="muted">{tr(fixRow.fixed ? 'You set this answer.' : fixRow.status === 'double' ? 'Two bubbles were read. Which one counts?' : fixRow.status === 'blank' ? 'Nothing was read.' : fixRow.status === 'light' ? 'A faint mark was read.' : 'Read as shown.')}</span>
                      <span className="check-fix-tags">
                        {fixTags.map((g) => <button type="button" key={g} className={`btn secondary ${fixRow.answer === g && fixRow.status !== 'double' ? 'on' : ''}`} onClick={() => setFix(fixN, g)}>{g}</button>)}
                        <button type="button" className="btn secondary" onClick={() => setFix(fixN, '')}>{tr('No answer')}</button>
                        {fixRow.fixed && <button type="button" className="btn secondary" onClick={() => undoFix(fixN)}>{tr('Undo my fix')}</button>}
                        <button type="button" className="btn secondary" onClick={() => setFixN(0)}>{tr('Close')}</button>
                      </span>
                    </div>
                  )}
                  <details className="check-answers" open={needLook.length > 0 || fixCount > 0}>
                    <summary>{tr('Answers read')}</summary>
                    <div className="check-grid">
                      {read.rows.map((r) => (
                        <button type="button" key={r.n} onClick={() => setFixN(r.n)} className={`check-cell ${fixN === r.n ? 'sel' : ''} ${r.fixed ? 'fixed' : ''} ${r.special === 'void' ? 'void' : r.status === 'double' ? 'warn' : r.correct === true ? 'good' : r.correct === false ? 'bad' : ''}`} title={r.special ? tr(r.special) : tr('Tap to correct')}>
                          <i>{r.n}</i>{r.status === 'double' ? r.marks.join('') : r.answer || '–'}
                        </button>
                      ))}
                    </div>
                  </details>
                </div>
              )}
              {cur.res.flags.length > 0 && <ul className="check-flags print-warn">{cur.res.flags.map((f, i) => <li key={i}>{tr(f)}</li>)}</ul>}
              <label className="check"><input type="checkbox" checked={showBubbles} onChange={(e) => setShowBubbles(e.target.checked)} disabled={!sheetTest} /> {tr('Show where the bubbles should be (red)')} {qr ? `${fmt('for page {n}', { n: pageNo })}${qr.info.set ? `, ${fmt('Set {L}', { L: qr.info.set })}` : ''}` : tr('for the chosen test')}</label>
              <canvas ref={canvas} aria-label={tr('The straightened answer sheet. Tap a bubble to correct its item.')} onClick={tapSheet} style={read ? { cursor: 'pointer' } : undefined} />
              <p className="muted">{tr('Tap a bubble on the sheet to make it the answer for that item (tap it again to clear it). Green squares: marks found. Orange squares: guessed. Rings: green = right, red = wrong (dashed green shows the right answer), orange = two bubbles, blue = no key yet, purple outline = fixed by you.')}</p>
            </>
          )}
        </div>
      </div>
      )}
      {test && flow.size > 0 && <p className="muted" role="status">{flow.checked === 0 ? tr('No papers checked yet. The results need at least one.') : flow.checked >= flow.size ? tr('All papers are checked. See the results.') : fmt('{a} of {b} papers checked. You can see the results now or keep checking.', { a: flow.checked, b: flow.size })}</p>}
      <div className="actions">
        <button type="button" className="btn secondary" onClick={() => onGo('print')}>{tr('Back')}: {tr(PAGES.print.label)}</button>
        <button type="button" className="btn" onClick={() => onGo('results')}>{tr('Next')}: {tr(PAGES.results.label)}</button>
      </div>
      {corner && items.find((x) => x.id === corner)?.blob && (
        <CornerDialog name={items.find((x) => x.id === corner).name} blob={items.find((x) => x.id === corner).blob} paper={opts.paper} custom={tests.find((t) => t.id === testId)?.customSheet || null}
          onApply={(frac) => placeCorners(corner, frac)} onClose={() => setCorner('')} />
      )}
      {phoneOpen && <PhoneLinkDialog link={phone} onClose={() => setPhoneOpen(false)} />}
      {reviewOpen && test && <CheckedSheetsDialog school={school} test={test} cls={cls} learners={classLearners.length ? classLearners : learners} records={savedOfTest} onChange={(next) => setSavedAll((all) => [...all.filter((v) => v.testId !== test.id), ...next])} onClose={() => setReviewOpen(false)} />}
    </section>
  )
}
