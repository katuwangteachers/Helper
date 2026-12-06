import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import PageHeader from '../components/PageHeader.jsx'
import { useT } from '../components/LangContext.jsx'
import SheetSvg, { PageSvg } from '../components/SheetSvg.jsx'
import { PAGES } from '../nav.js'
import { Icon } from '../components/Icons.jsx'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { classLabel, learnerName, sortLearners } from '../lib/classes.js'
import { listTests } from '../lib/testStore.js'
import { getMeta, setMeta } from '../db/db.js'
import { testName, totalItems, keyStatus, setCountOf, setLettersOf } from '../lib/tests.js'
import { sheetPdf, sheetDocx, prepareImages, saveBytes, MIME } from '../lib/exportSheet.js'
import { getCurrentTest, setCurrentTest } from '../lib/currentTest.js'
import { useFlow } from '../lib/flow.js'
import { useTier } from '../components/TierContext.jsx'
import { testStem, testLabel, fileOf } from '../lib/fileNames.js'
import {
  PAPERS, ARRANGEMENTS, BUBBLE_SIZES, bubbleDiameter, DEFAULT_PRINT, DEFAULT_INSTRUCTIONS, MAX_COPIES, cleanPrint, pageGeometry, buildSheet, buildBatch, chunkPages, clampCopies, printError,
} from '../lib/sheet.js'
import './printPage.css'
import BusyMark from '../components/BusyMark.jsx'
import Modal from '../components/Modal.jsx'

// Print: pick a test and a paper size (A4 is the default), see the sheet, print the learner sheets or the key sheet.
export default function PrintPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const licensee = useTier().st?.licensee?.name || ''
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many) => tr(n === 1 ? one : many)
  const year = school.schoolYear
  const [loaded, setLoaded] = useState(false)
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [testId, setTestId] = useState('')
  const [opts, setOpts] = useState(DEFAULT_PRINT)
  const [view, setView] = useState('learner') // what the preview shows
  const [copies, setCopies] = useState(1)
  const [copiesTouched, setCopiesTouched] = useState(false)
  const [job, setJob] = useState(null) // { mode, copies } while the print pages are on screen
  const [what, setWhat] = useState('learner') // which sheets the PDF / Word download holds
  const [picked, setPicked] = useState(null) // learner ids that get a sheet; null = all of the class
  const [extra, setExtra] = useState(0) // extra blank sheets after the learner sheets
  const [busy, setBusy] = useState('') // 'pdf' | 'docx' while a file is being made
  const [fileErr, setFileErr] = useState('')
  const [pickPrint, setPickPrint] = useState(false) // the "print answer sheets or key sheet" pop-up
  const [pickFile, setPickFile] = useState(false) // the "choose PDF or Word" pop-up
  const [setPick, setSetPick] = useState('mix') // which set(s) to print: 'mix' = all sets, taking turns (s11)
  const [viewSet, setViewSet] = useState('A') // the set the preview shows

  useEffect(() => {
    (async () => {
      const [ts, cl, ls, saved, lastTest] = await Promise.all([listTests(year), listClasses(year), listAllLearners(), getMeta('printSettings'), getCurrentTest()])
      setTests(ts); setClasses(cl); setLearners(ls)
      setOpts(cleanPrint(saved))
      setTestId(ts.some((x) => x.id === lastTest) ? lastTest : ts[0]?.id || '')
      setLoaded(true)
    })().catch(() => setLoaded(true))
  }, [year])

  const test = tests.find((x) => x.id === testId) || null
  useEffect(() => { if (testId) setCurrentTest(testId) }, [testId]) // every step remembers the same test
  const flow = useFlow(test)
  const cls = test ? classes.find((c) => c.id === test.classId) || null : null
  const roster = useMemo(() => (test ? sortLearners(learners.filter((l) => l.classId === test.classId), true) : []), [learners, test])
  const classSize = roster.length
  const prefill = opts.prefill && classSize > 0 && !test?.customSheet // an imported sheet has no name or QR to print
  const people = prefill ? roster.filter((l) => !picked || picked.has(l.id)) : null
  const sheetCount = prefill ? people.length + extra : clampCopies(copies)

  // One sheet per learner is the usual need, so start there. The teacher can change it.
  useEffect(() => { if (!copiesTouched) setCopies(clampCopies(classSize || 1)) }, [classSize, testId, copiesTouched])

  const change = (patch) => {
    const next = cleanPrint({ ...opts, ...patch })
    setOpts(next)
    setMeta('printSettings', next).catch(() => {})
  }
  // s40: an imported sheet is one picture at its own paper size, so the Print page follows it.
  useEffect(() => { const p = test?.customSheet?.paper; if (loaded && p && opts.paper !== p) change({ paper: p, arrange: opts.arrange }) }, [test?.id, test?.customSheet?.paper, loaded]) // eslint-disable-line
  const pickTest = (id) => { setTestId(id); setCopiesTouched(false); setPicked(null)}
  const togglePerson = (id) => {
    const set = new Set(picked || roster.map((l) => l.id))
    if (set.has(id)) set.delete(id); else set.add(id)
    setPicked(set)
  }

  // Sets (s11): a test with one set prints exactly as before (letters = ['']).
  const multi = !!test && setCountOf(test) > 1
  const allSets = multi ? setLettersOf(test) : []
  const letters = multi ? (setPick === 'mix' || !allSets.includes(setPick) ? allSets : [setPick]) : ['']
  const shownSet = multi ? (allSets.includes(viewSet) ? viewSet : 'A') : ''
  const err = printError(test, multi ? [...new Set([...letters, shownSet])] : [])
  const geo = pageGeometry(opts)
  const key = test ? keyStatus(test) : { set: 0, needed: 0 }
  const hasKey = key.set > 0
  const showMode = view === 'key' && hasKey ? 'key' : 'learner'

  // The preview shows the first learner who gets a sheet (name and QR printed), or the blank sheet.
  const previewWho = showMode === 'learner' && people && people[0] ? { id: people[0].id, name: learnerName(people[0]) } : null
  const layout = useMemo(() => (err ? null : buildSheet({ school, test, cls, opts, mode: showMode, learner: previewWho, set: shownSet, licensee })), [err, school, test, cls, opts, showMode, previewWho?.id, shownSet, licensee])
  // With 2 or 4 sheets to a page, the preview page shows the first learners who get a sheet (a different learner on each), as they will print.
  const upIds = showMode === 'learner' && people ? people.slice(0, geo.perPage).map((l) => l.id).join(',') : ''
  const previewBatch = useMemo(() => {
    if (err || geo.perPage <= 1) return null
    const who = showMode === 'learner' && people ? people.slice(0, geo.perPage) : null
    return buildBatch({ school, test, cls, opts, mode: showMode, copies: geo.perPage, people: who, extra: who ? Math.max(0, geo.perPage - who.length) : 0, letters: [shownSet], licensee })
  }, [err, school, test, cls, opts, showMode, upIds, shownSet, geo.perPage, licensee]) // eslint-disable-line react-hooks/exhaustive-deps
  const pagePreview = previewBatch ? chunkPages(previewBatch.seq, geo.perPage)[0] : null
  const printBatch = useMemo(() => (job && !err ? buildBatch({ school, test, cls, opts, mode: job.mode, copies: job.copies, people: job.people, extra: job.extra, letters: job.letters, licensee }) : null), [job, err, school, test, cls, opts, licensee])

  // Show the print pages, open the print dialog, then remove them.
  useEffect(() => {
    if (!job) return undefined
    const done = () => setJob(null)
    window.addEventListener('afterprint', done)
    const id = setTimeout(() => { try { window.print() } catch { /* ignore */ } setJob(null) }, 120)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [job])

  // Make a PDF or Word file of the same pages that Print would send to the printer.
  const download = async (kind) => {
    setPickFile(false); setBusy(kind); setFileErr('')
    try {
      await new Promise((r) => setTimeout(r, 30)) // let the "Making the file" note show first
      const mode = what === 'key' && hasKey ? 'key' : 'learner'
      // Blank: one page (the sheet once, or filled with 2 or 4 sheets for cutting). Learner sheets: one sheet for each learner.
      const batch = buildBatch({ school, test, cls, opts, mode, copies: Math.max(geo.perPage, letters.length), people: mode === 'learner' ? people : null, extra: mode === 'learner' && prefill ? extra : 0, letters, licensee })
      const lay = batch.layout
      const groups = chunkPages(batch.seq, geo.perPage)
      const images = await prepareImages(lay)
      const title = `${mode === 'key' ? 'Key sheet' : 'Answer sheets'} - ${testName(test)}`
      const bytes = kind === 'pdf' ? await sheetPdf({ layout: lay, groups, geo, images, title }) : await sheetDocx({ layout: lay, groups, geo, images, title })
      saveBytes(bytes, fileOf(testStem(test, cls, year), mode === 'key' ? 'Key sheet' : 'Answer sheets', kind), MIME[kind])
    } catch {
      setFileErr(tr('The file could not be made. Try fewer copies, or use Print and choose "Save as PDF" as the printer.'))
    } finally { setBusy('') }
  }

  const pagesOut = layout ? Math.ceil((sheetCount * layout.pages.length) / geo.perPage) : 0
  const sheetsText = layout ? fmt(layout.pages.length === 1 ? '{n} page per learner' : '{n} pages per learner', { n: layout.pages.length }) : ''
  const paper = PAPERS.find((p) => p.value === opts.paper)

  if (!loaded) return <section className="page wide"><PageHeader id="print" onGo={onGo} /></section>

  return (
    <section className="page wide">
      <PageHeader id="print" onGo={onGo} hints={flow.hints} />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Tip:')}</strong> {tr('add your school name first, so it is printed at the top of the sheet.')}</p>
          <button type="button" className="btn secondary" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}

      {tests.length === 0 ? (
        <div className="card banner">
          <p><strong>{tr('Build a test first.')}</strong> {tr('The sheet has one bubble row for every item of your test.')}</p>
          <button type="button" className="btn" onClick={() => onGo('test')}>{tr('Go to Test')}</button>
        </div>
      ) : (
        <div className="print-layout">
          <div className="print-controls">
            <div className="card">
              <label className="field">
                <span className="field-label">{tr('Test')}</span>
                <select value={testId} onChange={(e) => pickTest(e.target.value)}>
                  {tests.map((x) => <option key={x.id} value={x.id}>{testLabel(classes, x, year)}</option>)}
                </select>
              </label>
              {test && (
                <div className="chips">
                  <span className="chip"><b>{totalItems(test)}</b> {tr('items')}</span>
                  <span className="chip">{cls ? tr(classLabel(cls)) : tr('No class')}</span>
                  <span className={`chip ${hasKey ? '' : 'dim'}`}>{hasKey ? `${tr('Key')}: ${key.set} ${tr('of')} ${key.needed}` : tr('Key: not set (optional)')}</span>
                  {multi && <span className="chip">{tr('Sets')}: <b>{allSets.join(', ')}</b></span>}
                  {test.customSheet
                    ? <span className="chip">{tr('Imported sheet')}: <b>{test.customSheet.name || tr('(no name)')}</b></span>
                    : <button type="button" className="chip dim" onClick={() => onGo('test')} title={tr('This test prints the Katuwang sheet. To print a sheet from another app, import it on the Test page.')}>{tr('Katuwang sheet')} · {tr('Use another app sheet')}</button>}
                </div>
              )}
              {err && <p className="error">{tr(err)}</p>}
            </div>

            <div className="card">
              <h3 className="print-h">{tr('Paper')}</h3>
              <label className="field">
                <span className="field-label">{tr('Paper size')}</span>
                <select value={opts.paper} onChange={(e) => change({ paper: e.target.value })}>
                  {PAPERS.map((p) => <option key={p.value} value={p.value}>{p.label}{p.value === 'a4' ? ` (${tr('default')})` : ''}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="field-label">{tr('Sheets on a page')}</span>
                <select value={opts.arrange} onChange={(e) => change({ arrange: e.target.value })}>
                  {ARRANGEMENTS.map((a) => <option key={a.value} value={a.value}>{tr(a.label)}</option>)}
                </select>
              </label>
              <p className="muted">
                {geo.perPage === 1
                  ? fmt('Each sheet is {w} × {h} mm. In the print window choose the same paper size and set Scale to 100%.', { w: geo.sheetW, h: geo.sheetH })
                  : fmt('Each sheet is shrunk to {p}% and the page is turned {o} ({w} × {h} mm). Print, then cut along the dashed lines. Set Scale to 100%.', { p: Math.round(geo.scale * 100), o: tr(geo.pageW > geo.pageH ? 'sideways' : 'upright'), w: geo.pageW, h: geo.pageH })}
              </p>
              {geo.perPage === 4 && <p className="muted">{tr('Four sheets per page makes small bubbles. Shade firmly, and scan at 300 dpi or higher.')}</p>}

              <label className="field">
                <span className="field-label">{tr('Bubble size')}</span>
                <select value={opts.bubble} onChange={(e) => change({ bubble: Number(e.target.value) })}>
                  {BUBBLE_SIZES.map((b) => <option key={b.value} value={b.value}>{tr(b.label)} ({bubbleDiameter(b.value)} mm){b.value === 1 ? ` (${tr('default')})` : ''}</option>)}
                </select>
              </label>
              <p className="muted">
                {geo.perPage > 1 ? fmt('On the printed page each bubble is {d} mm across.', { d: Math.round(bubbleDiameter(opts.bubble) * geo.scale * 10) / 10 }) + ' ' : ''}
                {tr('Bigger bubbles are easier to shade, but fewer items fit in a row.')}
              </p>
              {bubbleDiameter(opts.bubble) * geo.scale < 3.3 && <p className="print-warn">{tr('These bubbles are small for shading by pencil. Choose a bigger size or fewer sheets on a page.')}</p>}

              <h3 className="print-h">{tr('On the sheet')}</h3>
              <label className="check"><input type="checkbox" checked={opts.letterhead} onChange={(e) => change({ letterhead: e.target.checked })} /> {tr('School name and logo at the top')}</label>
              <label className="check"><input type="checkbox" checked={opts.instructions} onChange={(e) => change({ instructions: e.target.checked })} /> {tr('Instructions line')}</label>
              {opts.instructions && (
                <label className="field print-instr">
                  <span className="field-label">{tr('Instructions')}</span>
                  <input type="text" maxLength={200} value={opts.instructionsText} onChange={(e) => setOpts({ ...opts, instructionsText: e.target.value })}
                         onBlur={(e) => change({ instructionsText: e.target.value })} />
                  {opts.instructionsText !== DEFAULT_INSTRUCTIONS && <button type="button" className="link-btn" onClick={() => change({ instructionsText: DEFAULT_INSTRUCTIONS })}>{tr('Use the standard line')}</button>}
                </label>
              )}
              <label className="check"><input type="checkbox" checked={opts.qr} onChange={(e) => change({ qr: e.target.checked })} /> {tr('QR code at the top right (test, learner and page, for the checker)')}</label>
              <label className="check"><input type="checkbox" checked={opts.parentSign} onChange={(e) => change({ parentSign: e.target.checked })} /> {tr('Parent or guardian signature line')}</label>
              <p className="muted">{tr('Name, Section, Date and Score are always on the sheet.')}</p>
            </div>

            <div className="card">
              <h3 className="print-h">{tr('Print')}</h3>
              {multi && (
                <>
                  <label className="field">
                    <span className="field-label">{tr('Set')}</span>
                    <select value={letters.length > 1 ? 'mix' : letters[0]} onChange={(e) => setSetPick(e.target.value)}>
                      <option value="mix">{tr('All sets, taking turns')} ({allSets.join(', ')})</option>
                      {allSets.map((L) => <option key={L} value={L}>{tr('Set')} {L} {tr('only')}</option>)}
                    </select>
                  </label>
                  <p className="muted">
                    {letters.length > 1
                      ? fmt(prefill ? 'The first learner gets Set {a}, the next Set {b}{rest}, and it starts again. The key sheet prints one page for each set.' : 'Copy 1 is Set {a}, the next Set {b}{rest}, and it starts again. The key sheet prints one page for each set.', { a: letters[0], b: letters[1], rest: letters.length > 2 ? `, ${tr('then')} ${letters.slice(2).map((L) => `Set ${L}`).join(', ')}` : '' })
                      : fmt('Every sheet is Set {a}.', { a: letters[0] })}
                  </p>
                </>
              )}
              <div className="seg" role="group" aria-label={tr('Who gets a sheet')}>
                <button type="button" className={!prefill ? 'on' : ''} onClick={() => change({ prefill: false })}>{tr('Blank sheets')}</button>
                <button type="button" className={prefill ? 'on' : ''} disabled={!classSize} onClick={() => change({ prefill: true })}>{tr('One for each learner')}</button>
              </div>
              {!prefill ? (
                <>
                  <label className="field copies">
                    <span className="field-label">{tr('Copies of the learner sheet')}</span>
                    <input type="number" min="1" max={MAX_COPIES} value={copies}
                           onChange={(e) => { setCopiesTouched(true); setCopies(e.target.value === '' ? '' : Math.max(1, Math.min(MAX_COPIES, Math.round(Number(e.target.value)) || 1))) }}
                           onBlur={() => setCopies(clampCopies(copies))} />
                  </label>
                  <p className="muted">{classSize ? fmt(classSize === 1 ? '{c} has {n} learner.' : '{c} has {n} learners.', { c: cls ? tr(classLabel(cls)) : tr('The class'), n: classSize }) : tr('Copies start at 1 because this class has no learners yet.')} {fmt('Up to {n}.', { n: MAX_COPIES })} {tr('Learners write their own name.')}</p>
                </>
              ) : (
                <>
                  <p className="muted">{tr('Each sheet has the learner’s name and QR code printed, boys first, then girls. Learners only shade the bubbles.')}</p>
                  <div className="print-who-head">
                    <label className="check"><input type="checkbox" checked={people.length === classSize} onChange={(e) => setPicked(e.target.checked ? null : new Set())} /> {tr('All learners')}</label>
                    <span className="muted">{people.length} {tr('of')} {classSize} {tr('selected')}</span>
                  </div>
                  <div className="print-who" role="group" aria-label={tr('Learners')}>
                    {roster.map((l) => (
                      <label key={l.id} className="check"><input type="checkbox" checked={!picked || picked.has(l.id)} onChange={() => togglePerson(l.id)} /> {learnerName(l)}</label>
                    ))}
                  </div>
                  <label className="field copies">
                    <span className="field-label">{tr('Extra blank sheets (for a late or new learner)')}</span>
                    <input type="number" min="0" max="50" value={extra} onChange={(e) => setExtra(Math.max(0, Math.min(50, Math.round(Number(e.target.value)) || 0)))} />
                  </label>
                  {!opts.qr && <p className="print-warn">{tr('The QR code is off, so the checker will not know whose paper it is. Turn it on under “On the sheet”.')}</p>}
                </>
              )}
              {layout && <p className="muted"><b>{sheetCount}</b> {pl(sheetCount, 'sheet', 'sheets')} · <b>{pagesOut}</b> {pl(pagesOut, 'page', 'pages')} {tr('of')} {paper.label.split(' (')[0]} {tr('will print')}{geo.perPage > 1 ? ` (${fmt('{n} sheets on each', { n: geo.perPage })})` : ''}.</p>}
              <div className="actions print-actions">
                <button type="button" className="btn" disabled={!!err || !!job} onClick={() => setPickPrint(true)}>
                  <Icon name="print" size={18} /> {tr('Print')}
                </button>
              </div>
              {!hasKey && !err && <p className="muted">{tr('The key sheet needs an answer key. Set it on the Test page (it is optional for the learner sheets).')}</p>}

              <h3 className="print-h">{tr('Download a file')}</h3>
              <div className="seg" role="group" aria-label={tr('What to download')}>
                <button type="button" className={what === 'learner' || !hasKey ? 'on' : ''} onClick={() => setWhat('learner')}>{tr('Answer sheets')}</button>
                <button type="button" className={what === 'key' && hasKey ? 'on' : ''} disabled={!hasKey} onClick={() => setWhat('key')}>{tr('Key sheet')}</button>
              </div>
              <p className="muted">
                {prefill && what !== 'key'
                  ? fmt('One file with every sheet shown above ({s} {sl}, {p} {pg}), names and QR codes included.', { s: sheetCount, sl: pl(sheetCount, 'sheet', 'sheets'), p: pagesOut, pg: pl(pagesOut, 'page', 'pages') })
                  : geo.perPage === 1 ? tr('One page: a single sheet.') : fmt('One page with {n} sheets on it, to cut.', { n: geo.perPage })}
                {' '}{tr('Paper size, sheets on a page and bubble size are used as shown.')}
              </p>
              <div className="actions print-actions">
                <button type="button" className="btn" disabled={!!err || !!busy} onClick={() => setPickFile(true)}>
                  <Icon name="backup" size={18} /> {tr('Download')}
                </button>
              </div>
              {busy && <BusyMark className="on-block" label={tr('Making the file…')} />}
              {fileErr && <p className="error">{fileErr}</p>}
            </div>
          </div>

          <div className="card print-preview">
            <div className="print-preview-head">
              <div className="seg" role="group" aria-label={tr('Preview')}>
                <button type="button" className={showMode === 'learner' ? 'on' : ''} onClick={() => setView('learner')}>{tr('Learner sheet')}</button>
                <button type="button" className={showMode === 'key' ? 'on' : ''} disabled={!hasKey} onClick={() => setView('key')}>Key sheet</button>
              </div>
              {multi && (
                <div className="seg" role="group" aria-label={tr('Preview set')}>
                  {allSets.map((L) => <button key={L} type="button" className={shownSet === L ? 'on' : ''} onClick={() => setViewSet(L)}>{tr('Set')} {L}</button>)}
                </div>
              )}
              {layout && <span className="muted print-count">{previewWho && geo.perPage === 1 ? `${previewWho.name} · ` : ''}{sheetsText}</span>}
            </div>
            {layout && layout.pages.length > 1 && (
              <p className="print-warn">{fmt('This test does not fit on one sheet. It prints on {n} pages for each learner. Try a bigger paper, fewer items or turn off the school name to fit it on one.', { n: layout.pages.length })}</p>
            )}
            {pagePreview && (
              <figure className="print-sheet print-page" style={{ maxWidth: geo.pageW > geo.pageH ? 560 : 420 }}>
                <PageSvg layout={previewBatch.layout} group={pagePreview} geo={geo} label={tr('Printed page')} />
                <figcaption>{fmt('How the printed page looks ({n} sheets, cut along the dashed lines)', { n: geo.perPage })}</figcaption>
              </figure>
            )}
            {layout && !pagePreview ? (
              <div className="print-sheets">
                {layout.pages.map((pg) => (
                  <figure key={pg.n} className="print-sheet" style={{ maxWidth: layout.w > 170 ? 420 : 300 }}>
                    <SheetSvg layout={layout} page={pg} label={`${tr('Answer sheet page')} ${pg.n}`} />
                    {layout.pages.length > 1 && <figcaption>{tr('Page')} {pg.n} {tr('of')} {layout.pages.length}</figcaption>}
                  </figure>
                ))}
              </div>
            ) : !layout ? <p className="muted">{tr('Nothing to show yet.')}</p> : null}
          </div>
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn secondary" onClick={() => onGo('test')}>{tr('Back')}: {tr(PAGES.test.label)}</button>
        <button type="button" className="btn" onClick={() => onGo('check')}>{tr('Next')}: {tr(PAGES.check.label)}</button>
      </div>

      {job && printBatch && createPortal(
        <div className="print-root">
          <style>{`@page { size: ${geo.pageW}mm ${geo.pageH}mm; margin: 0; }`}</style>
          {chunkPages(printBatch.seq, geo.perPage).map((group, i) => (
            <div key={i} className="phys-page" style={{ width: `${geo.pageW}mm`, height: `${geo.pageH - 0.5}mm` }}>
              <PageSvg layout={printBatch.layout} group={group} geo={geo} mm label={tr('Printed page')} />
            </div>
          ))}
        </div>,
        document.body,
      )}
      {pickPrint && (
        <Modal title={tr('Print')} onClose={() => setPickPrint(false)}>
          <p className="muted">{tr('Choose what to print.')}</p>
          <div className="print-file-pick">
            <div className="part print-file-opt">
              <div><strong>{tr('Answer sheets')}</strong></div>
              <button type="button" className="btn" disabled={sheetCount < 1} onClick={() => { setPickPrint(false); setJob({ mode: 'learner', copies: clampCopies(copies), people, extra: prefill ? extra : 0, letters }) }}>
                <Icon name="print" size={18} /> {tr('Print answer sheets')}
              </button>
            </div>
            <div className="part print-file-opt">
              <div><strong>{tr('Key sheet')}</strong>{!hasKey && <p className="muted">{tr('Add the answer key on the Test page first')}</p>}</div>
              <button type="button" className="btn secondary" disabled={!hasKey} onClick={() => { setPickPrint(false); setJob({ mode: 'key', copies: 1, people: null, extra: 0, letters }) }}>
                <Icon name="print" size={18} /> {tr('Print key sheet')}
              </button>
            </div>
          </div>
          <div className="modal-foot"><button type="button" className="btn secondary" onClick={() => setPickPrint(false)}>{tr('Cancel')}</button></div>
        </Modal>
      )}
      {pickFile && (
        <Modal title={tr('Download a file')} onClose={() => setPickFile(false)}>
          <p className="muted">{tr('Choose the kind of file.')}</p>
          <div className="print-file-pick">
            <div className="part print-file-opt">
              <div><strong>PDF</strong><p className="muted">{tr('The text stays sharp. Faster and smaller.')}</p></div>
              <button type="button" className="btn" disabled={!!busy} onClick={() => download('pdf')}><Icon name="backup" size={18} /> {tr('Download PDF')}</button>
            </div>
            <div className="part print-file-opt">
              <div><strong>Word (.docx)</strong><p className="muted">{tr('Each page is a picture, so the text cannot be edited in Word.')}</p>
                {prefill && what !== 'key' && sheetCount > 10 && <p className="muted">{tr('Word keeps a picture of every page, so a long list can take a minute. The PDF is faster and smaller.')}</p>}</div>
              <button type="button" className="btn secondary" disabled={!!busy} onClick={() => download('docx')}><Icon name="backup" size={18} /> {tr('Download Word')}</button>
            </div>
          </div>
          <div className="modal-foot"><button type="button" className="btn secondary" onClick={() => setPickFile(false)}>{tr('Cancel')}</button></div>
        </Modal>
      )}
    </section>
  )
}
