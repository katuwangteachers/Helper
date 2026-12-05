// s25: test reliability (KR-20) from the saved answers of a test.
// KR-20 = k/(k-1) * (1 - sum(p*q) / variance of the total scores), k = counted items, p = share right on an item, q = 1 - p.
// Every counted item is worth 1 (right or wrong), whatever its points; void, bonus and no-key items are left out.
// Variance is the population variance (same basis as p*q). Needs at least MIN_PAPERS checked papers and a score spread.
import { fitKey, itemList } from './tests.js'
import { usablePapers, MIN_PAPERS } from './itemAnalysis.js'

const r2 = (x) => Math.round(x * 100) / 100
export const reliabilityLabel = (r) => (r >= 0.9 ? 'Excellent' : r >= 0.8 ? 'Good' : r >= 0.7 ? 'Acceptable' : r >= 0.6 ? 'Questionable' : r >= 0.5 ? 'Poor' : 'Unacceptable')

export function reliability(test, records) {
  const { papers } = usablePapers(test, records)
  const { key, special } = fitKey(test)
  const ns = itemList(test).map((it) => it.n).filter((n) => key[n - 1] && !special[n])
  const out = { value: null, label: '', reason: '', papers: papers.length, items: ns.length, mean: null, sd: null }
  if (ns.length < 2) { out.reason = 'KR-20 needs at least 2 items with an answer in the key.'; return out }
  const hit = (pp, n) => { const a = pp.byBase[n]; return !!a && (a.st === 'ok' || a.st === 'light') && a.a === key[n - 1] }
  const totals = papers.map((pp) => ns.filter((n) => hit(pp, n)).length)
  const N = papers.length
  if (N) { const mean = totals.reduce((s, x) => s + x, 0) / N; out.mean = r2(mean); out.sd = r2(Math.sqrt(totals.reduce((s, x) => s + (x - mean) ** 2, 0) / N)) }
  if (N < MIN_PAPERS) { out.reason = `KR-20 needs at least ${MIN_PAPERS} checked papers (there are ${N}).`; return out }
  const mean = totals.reduce((s, x) => s + x, 0) / N
  const variance = totals.reduce((s, x) => s + (x - mean) ** 2, 0) / N
  if (variance === 0) { out.reason = 'Every paper has the same score, so KR-20 cannot be worked out.'; return out }
  const pq = ns.reduce((s, n) => { const p = papers.filter((pp) => hit(pp, n)).length / N; return s + p * (1 - p) }, 0)
  const value = r2((ns.length / (ns.length - 1)) * (1 - pq / variance))
  return { ...out, value, label: reliabilityLabel(value) }
}
