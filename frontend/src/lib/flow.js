// What each step of the Test Checker shows under its name: the test's items and key, and how many papers are checked.
import { useEffect, useMemo, useState } from 'react'
import { listAllLearners } from './classStore.js'
import { listScores } from './scoreStore.js'
import { totalItems, keyStatus } from './tests.js'

// `bump` = any number that changes when scores are saved, so the count follows.
export function useFlow(test, bump = 0) {
  const [counts, setCounts] = useState({ checked: 0, size: 0, id: '' })
  const id = test?.id || ''
  const classId = test?.classId || ''
  useEffect(() => {
    if (!id) { setCounts({ checked: 0, size: 0, id: '' }); return undefined }
    let live = true
    Promise.all([listScores(id), listAllLearners()]).then(([sc, ls]) => {
      if (live) setCounts({ checked: new Set(sc.map((s) => s.learnerId)).size, size: ls.filter((l) => l.classId === classId).length, id })
    }).catch(() => {})
    return () => { live = false }
  }, [id, classId, bump])
  const items = useMemo(() => (test ? totalItems(test) : 0), [test])
  const key = useMemo(() => (test && items ? keyStatus(test) : { set: 0, needed: 0 }), [test, items])
  const mine = counts.id === id ? counts : { checked: 0, size: 0 }
  const hints = {}
  if (test && items) hints.test = key.needed && key.set >= key.needed ? `${items} items · key set` : key.needed ? `${items} items · key ${key.set}/${key.needed}` : `${items} items`
  if (test && mine.size) hints.check = `${mine.checked} of ${mine.size} checked`
  return { hints, items, key, checked: mine.checked, size: mine.size }
}
