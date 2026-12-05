import { createContext, useContext } from 'react'
import { isPremium, hasFeature } from '../lib/tier.js'

// The license status for any screen: `const { st, premium, has } = useTier()` (`has('consolidator')` is one feature of the code). Outside the provider (tests) everything is open.
const TierContext = createContext({ st: null, premium: true, has: () => true })
export const TierProvider = ({ license, children }) => <TierContext.Provider value={{ st: license, premium: isPremium(license), has: (f) => hasFeature(license, f) }}>{children}</TierContext.Provider>
export const useTier = () => useContext(TierContext)
