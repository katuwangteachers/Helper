import { createContext, useContext, useMemo } from 'react'
import { makeT } from '../lib/lang.js'

// s28b: pages ask `const t = useT()` and write t('English text'). Outside the provider (tests) it returns the English text.
const LangContext = createContext({ lang: 'en', t: (s) => s, setLang: () => {} })

export function LangProvider({ lang, setLang, children }) {
  const value = useMemo(() => ({ lang, t: makeT(lang), setLang }), [lang, setLang])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}
export const useLang = () => useContext(LangContext)
export const useT = () => useContext(LangContext).t
