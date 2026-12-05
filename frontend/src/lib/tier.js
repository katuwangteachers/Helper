// Free and Premium (plan "license" T4): what the screens may show or offer. The server is the judge for classes and checked sheets
// (HTTP 402); the Consolidator and the random fill are decided here. While the status is unknown or the build does not enforce licenses,
// everything is open, so nothing flashes locked and a failed read never blocks.
export const FREE_CLASSES = 2
export const FREE_SHEETS = 100

export const isPremium = (st) => !st || !st.enforced || st.tier === 'premium'
// One feature of the license code (plan "features"): 'unlimited_classes' | 'unlimited_sheets' | 'consolidator' | 'random_fill'. The server sends the
// list in `st.features`. Open while the status is unknown or the build does not enforce licenses. An older server with no list falls back to the tier.
export const hasFeature = (st, name) => !st || !st.enforced || (Array.isArray(st.features) ? st.features.includes(name) : st.tier === 'premium')
export const limitsOf = (st) => ({ classes: st?.limits?.classes ?? FREE_CLASSES, sheets: st?.limits?.sheets ?? FREE_SHEETS })

// "2 of 2 classes" on Free; null on Premium (no limit to show).
export function classesLine(st, count) {
  if (hasFeature(st, 'unlimited_classes')) return null
  const l = limitsOf(st).classes
  return { text: '{used} of {limit} classes', used: count, limit: l, full: count >= l }
}
// "37 of 100 sheets checked this term" on Free; null on Premium. `term` ('1'-'3') is the term of the chosen test; the count is kept per term.
export function sheetsLine(st, term) {
  if (hasFeature(st, 'unlimited_sheets')) return null
  const l = limitsOf(st).sheets
  const byTerm = st?.usage?.terms
  const used = (byTerm && term != null ? byTerm[String(term)] : undefined) ?? st?.usage?.sheets ?? 0
  return { text: '{used} of {limit} sheets checked this term', used, limit: l, full: used >= l }
}

// The Free vs Premium comparison (License page and first-run screen). English keys for t(); {classes} and {sheets} are filled in.
export const COMPARE = [
  { what: 'Classes', free: 'Up to {classes}', premium: 'No limit' },
  { what: 'Answer sheets checked', free: '{sheets} in each term', premium: 'No limit' },
  { what: 'Consolidator', free: 'Locked', premium: 'Open' },
  { what: 'Fill the raw scores at random', free: 'Locked', premium: 'Open' },
  { what: 'Records, attendance, printing, backup', free: 'Open', premium: 'Open' },
]
