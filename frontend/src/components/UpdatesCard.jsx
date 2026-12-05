import './updatesCard.css'
import { useRef } from 'react'
import { useLang } from './LangContext.jsx'
import { Icon } from './Icons.jsx'
import { actionOf, needsRestart, lastApplyText, errorText, updateText, versionText, phaseOf } from '../lib/update.js'

// Settings > Updates (plan "update" S7). Same card, st-seg and button looks as the other Settings cards. Plain words only: nothing technical on screen.
// `update` is the useUpdate() object from App, so the quiet daily check and this card share one status.
export default function UpdatesCard({ update }) {
  const { t, lang } = useLang()
  const { st, phase, note, busy, checkNow, download, apply, rollback, setAuto, load } = update
  const picker = useRef(null)
  const pick = (e) => { const files = Array.from(e.target.files || []); e.target.value = ''; if (files.length) load(files) }
  const action = actionOf(st)
  const found = st?.available
  const version = versionText(st)
  const notes = found ? (lang === 'fil' ? found.notes_fil || found.notes_en : found.notes_en || found.notes_fil) : ''
  const when = st?.lastChecked ? new Date(st.lastChecked).toLocaleString(lang === 'fil' ? 'fil-PH' : 'en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : ''
  const last = lastApplyText(st?.lastApply)
  const noteText = note ? (note.startsWith('update.') ? updateText(note) : note) : ''
  const restart = needsRestart(st)

  let line = ''
  if (!st) line = 'Loading...'
  else if (phase === 'off') line = 'Updates are switched off on this computer.'
  else if (phase === 'available') line = 'A new version is ready to download.'
  else if (phase === 'downloading') line = 'Downloading the update...'
  else if (phase === 'ready') line = restart ? 'The update is downloaded. Katuwang will close and open again to finish it.' : 'The update is downloaded and ready.'
  else if (phase === 'error') line = errorText(st.error)
  else line = 'Katuwang is up to date.'

  return (
    <div className="card upd-card">
      <h3 className="st-title"><Icon name="sparkles" size={18} /> {t('Updates')}</h3>
      <p className="muted">{t('Katuwang can check for a new version when there is internet. It never installs by itself: you press the button. Your records, license and settings are not touched.')}</p>
      <dl className="upd-facts">
        {version && <div><dt>{t('Version')}</dt><dd>{version}</dd></div>}
        <div><dt>{t('Last checked')}</dt><dd>{when || t('Not yet')}</dd></div>
      </dl>
      <p className="upd-line" role="status" aria-live="polite"><b>{t(line)}</b></p>
      {found && <p className="muted">{t('New version')}: <b>{found.version}</b></p>}
      {notes && <p className="upd-notes">{notes}</p>}
      {phase === 'downloading' && <progress className="upd-bar" max="100" value={st.progress || 0} aria-label={t('Downloading the update...')} />}
      {restart && phase === 'ready' && <p className="muted">{t('A copy of your data is saved first. If the new version does not start, Katuwang goes back to the old one by itself.')}</p>}
      {last && <p className={`upd-last ${st.lastApply.result === 'ok' ? '' : 'warn'}`} role="status">{t(last)}</p>}
      {noteText && <p className="muted" role="status" aria-live="polite">{t(noteText)}</p>}
      <div className="actions">
        {action === 'download' && <button type="button" className="btn" onClick={download} disabled={!!busy}>{t(phase === 'error' ? 'Try again' : 'Download update')}</button>}
        {action === 'apply' && <button type="button" className="btn" onClick={apply} disabled={!!busy}>{t(busy ? (restart ? 'Restarting...' : 'Updating...') : 'Update now')}</button>}
        <button type="button" className="btn secondary" onClick={checkNow} disabled={!!busy || phase === 'off' || phase === 'downloading'}>{t(busy === 'check' ? 'Checking...' : 'Check now')}</button>
        {phase !== 'off' && <button type="button" className="btn secondary" onClick={() => picker.current?.click()} disabled={!!busy || phase === 'downloading'}>{t(busy === 'load' ? 'Checking...' : 'Load update file')}</button>}
        <input ref={picker} type="file" multiple accept=".json,.zip,application/json,application/zip" onChange={pick} hidden />
        {st?.canRollback && <button type="button" className="btn secondary" onClick={rollback} disabled={!!busy}>{t('Go back to the last version')}</button>}
      </div>
      {phase !== 'off' && st && (
        <>
          <h4 className="st-title fx-sub">{t('Check for updates by itself')}</h4>
          <div className="st-seg" role="radiogroup" aria-label={t('Check for updates by itself')}>
            {[[true, 'On'], [false, 'Off']].map(([v, label]) => (
              <button key={label} type="button" role="radio" aria-checked={st.auto === v} className={st.auto === v ? 'on' : ''} onClick={() => setAuto(v)}>{t(label)}</button>
            ))}
          </div>
          <p className="muted">{t('No internet? Press Load update file and choose latest.json and the zip file that goes with it (both at once). They are checked the same way as a download.')}</p>
          <p className="muted">{t('Once a day Katuwang asks GitHub if there is a new version. Only the version number is sent. Nothing about you, your school or your learners. Check now always works.')}</p>
        </>
      )}
    </div>
  )
}
