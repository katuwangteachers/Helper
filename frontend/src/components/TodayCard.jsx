import { useEffect, useState } from 'react'
import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import { getAll } from '../db/db.js'
import { lastBackup } from '../lib/backupStore.js'
import { dateText, greetingOf } from '../lib/clockText.js'
import { fill, todayItems } from '../lib/today.js'
import './todayCard.css'

// lively H1: "Today" on Home, after sign-in. It only READS what the app keeps and sends nothing anywhere.
// Greeting by name only when a teacher name is saved on the School page. Every item is one button to the screen where the work is done.
// Nothing is shown until there is something to count (like the numbers above it).
export default function TodayCard({ school, onGo }) {
  const { lang, t } = useLang()
  const [data, setData] = useState(null)
  useEffect(() => {
    let live = true
    Promise.all([getAll('learners'), getAll('tests'), getAll('scores'), lastBackup()])
      .then(([learners, tests, scores, backup]) => { if (live) setData({ learners, tests, scores, backup, now: new Date() }) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  if (!data) return null
  const { hasData, items } = todayItems(data)
  if (!hasData) return null
  const name = String(school?.teacherName || '').trim()
  return (
    <section className="card today" aria-label={t('Today')}>
      <div className="today-head">
        <strong>{name ? `${t(greetingOf(data.now))}, ${name}` : t(greetingOf(data.now))}</strong>
        <span className="muted">{dateText(data.now, lang)}</span>
      </div>
      {items.length === 0
        ? <p className="today-ok"><Icon name="tick" size={18} />{t('All caught up. Nothing is waiting.')}</p>
        : (
          <ul className="today-list">
            {items.map((it) => (
              <li key={it.id}>
                <button type="button" className="today-item" onClick={() => onGo(it.page)}>
                  <span className="today-text">{fill(t(it.text), it.vars)}</span>
                  {it.n > 0 && <b className="today-n">{it.n}</b>}
                  <Icon name="arrow" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
