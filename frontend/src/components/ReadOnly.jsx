import { createContext, useContext } from 'react'
import { useT } from './LangContext.jsx'
import './yearsUi.css'
import { READ_ONLY_NOTE, READ_ONLY_TIP, lock } from '../lib/readOnly.js'

// True while the school year the screens work in is archived. Outside the provider (tests) it is false.
const ReadOnlyContext = createContext(false)
export const ReadOnlyProvider = ({ value, children }) => <ReadOnlyContext.Provider value={!!value}>{children}</ReadOnlyContext.Provider>
export const useReadOnly = () => useContext(ReadOnlyContext)

// Props for a button that changes data: disabled, with the reason as its tooltip, while the year is archived.
export function useLock() {
  const t = useT()
  const on = useReadOnly()
  return { on, lock: (extra) => (on ? lock(on, t(READ_ONLY_TIP)) : extra || {}) } // while archived the reason wins over the button's usual tooltip
}

// One line at the top of a screen that changes data, shown only while the year is archived. Same card and chip as the rest of the app.
export function ReadOnlyNote() {
  const t = useT()
  if (!useReadOnly()) return null
  return (
    <div className="card banner ro-note" role="status">
      <p><span className="chip dim">{t('Read only')}</span> {t(READ_ONLY_NOTE)}</p>
    </div>
  )
}
