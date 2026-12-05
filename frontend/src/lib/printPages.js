// ecrprev-s1: splits a table document into sheets. Pure: it works on measured heights, so it is tested without a screen.
// units, in page order: { kind: 'head' | 'row' | 'block', h, table, band, keep }
//   head  = the column headings of table N (repeated on every sheet the table continues on)
//   row   = one row of table N (band: a MALE / FEMALE band row, never left alone at the bottom of a sheet)
//   block = anything else (letterhead, title, signatures); keep: 'prev' = never alone, the last rows come along
// Returns [{ units: [index], repeat: index | null }] where repeat is the head to draw again at the top of the sheet.
export function packUnits(units, capacity) {
  const headOf = new Map()
  units.forEach((u, i) => { if (u.kind === 'head') headOf.set(u.table, i) })
  const pages = []
  let cur = []
  let repeat = null
  let used = 0
  const sum = (list) => list.reduce((n, i) => n + units[i].h, 0)
  const repeatFor = (u) => (u.kind === 'row' && headOf.has(u.table) ? headOf.get(u.table) : null)

  units.forEach((u, i) => {
    const next = units[i + 1]
    // A heading or a band row needs the next row with it; a signature block needs the rows before it.
    const need = (u.kind === 'head' || u.band) && next && next.kind === 'row' ? u.h + next.h : u.h
    if (cur.length && used + need > capacity) {
      const carry = []
      if (u.keep === 'prev') { while (carry.length < 2 && cur.length > 1 && units[cur[cur.length - 1]].kind === 'row') carry.unshift(cur.pop()) }
      while (cur.length > 1 && units[cur[cur.length - 1]].band) carry.unshift(cur.pop()) // a band row left at the bottom goes down with its learners
      pages.push({ units: cur, repeat })
      cur = carry
      repeat = carry.length ? (headOf.get(units[carry[0]].table) ?? null) : repeatFor(u)
      used = (repeat === null ? 0 : units[repeat].h) + sum(carry)
    }
    cur.push(i)
    used += u.h
  })
  if (cur.length) pages.push({ units: cur, repeat })
  return pages
}
