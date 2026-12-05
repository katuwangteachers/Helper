// s20b: read the answer key from a scanned key sheet (the sheet printed with "Print key sheet", shaded with the key).
// Only the items that were read as one clear mark are used. Items read blank, double, or void keep the key the test already has,
// so a scan never wipes an answer. The key of a Set B/C/D sheet is mapped back to the Set A order (the key is stored in Set A order).
import { fitKey, setItemMap, itemList, bubblesOf } from './tests.js'

// rows: `rows` of checkSheet() (item number, status, answer, special) of ONE key sheet page. Returns:
// { error } when the set has no shuffle yet, else { key, read, same, changed, notRead } where `key` is the new key (Set A order),
// `changed` = [{ n, from, to }] in Set A item numbers, `notRead` = item numbers (of the sheet) that were blank or double.
export function keyFromRows(test, set, rows) {
  const { map, ready } = setItemMap(test, set || 'A')
  if (!ready) return { error: 'This set needs a new shuffle on the Test page before its key can be used.' }
  const items = itemList(test), key = [...fitKey(test).key]
  const changed = [], notRead = []
  let read = 0, same = 0
  for (const r of rows) {
    if (r.special === 'void') continue
    if (r.status !== 'ok' && r.status !== 'light') { notRead.push(r.n); continue }
    const base = map[r.n - 1]
    if (!base || !items[base - 1]) continue
    if (!bubblesOf(items[base - 1].part).includes(r.answer)) { notRead.push(r.n); continue }
    read++
    if (key[base - 1] === r.answer) same++
    else { changed.push({ n: base, from: key[base - 1] || '', to: r.answer }); key[base - 1] = r.answer }
  }
  return { key, read, same, changed, notRead }
}
