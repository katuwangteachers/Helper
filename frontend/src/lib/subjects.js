// Subjects for Grades 1 to 12, as in the three-term school year SY 2026-2027
// (MATATAG class programs, Grades 1-10) and the Strengthened Senior High School (SSHS) guides.
// Pure functions only (no storage), so they run in node tests.

const KS1 = {
  1: ['Language', 'Reading and Literacy', 'Mathematics', 'Makabansa', 'GMRC'],
  2: ['English', 'Filipino', 'Mathematics', 'Makabansa', 'GMRC'],
  3: ['English', 'Filipino', 'Mathematics', 'Science', 'Makabansa', 'GMRC'],
}
const KS2 = ['Filipino', 'English', 'Mathematics', 'Science', 'Araling Panlipunan', 'EPP', 'GMRC', 'MAPEH']
const KS3 = ['Filipino', 'English', 'Mathematics', 'Science', 'Araling Panlipunan', 'TLE', 'Values Education', 'MAPEH']

// MAPEH is graded by its parts in the class record.
export const MAPEH_PARTS = ['Music and Arts', 'Physical Education', 'Health']

// Strengthened SHS: 5 core subjects (Grade 11) and electives by cluster (curriculum guides released by DepEd).
export const SHS = [
  { group: 'SHS core', items: ['Effective Communication', 'Mabisang Komunikasyon', 'General Mathematics', 'General Science', 'Life and Career Skills', 'Pag-aaral ng Kasaysayan at Lipunang Pilipino'] },
  { group: 'SHS Academic: Arts, Social Science and Humanities', items: ['Arts 1 (Creative Industries)', 'Arts 2 (Creative Industries)', 'Citizenship and Civic Engagement', 'Contemporary Literature 1', 'Contemporary Literature 2', 'Creative Composition 1', 'Creative Composition 2', 'Filipino 1 (Wika at Komunikasyon)', 'Filipino 2 (Teknikal Propesyonal)', 'Filipino 2 (Isports)', 'Filipino 2 (Sining at Disenyo)', 'Filipino Identity Through the Arts', 'Introduction to Philosophy', 'Leadership and Management in the Arts', 'Malikhaing Pagsulat', 'Philippine Governance and Politics', 'Social Sciences Theory and Practice'] },
  { group: 'SHS Academic: Business and Entrepreneurship', items: ['Business 1 (Basic Accounting)', 'Business 2 (Finance and Taxation)', 'Business 3 (Economics)', 'Contemporary Marketing', 'Entrepreneurship', 'Introduction to Organization and Management'] },
  { group: 'SHS Academic: STEM', items: ['Biology 1', 'Biology 2', 'Biology 3', 'Biology 4', 'Chemistry 1', 'Chemistry 2', 'Chemistry 3', 'Chemistry 4', 'Earth and Space Science 1', 'Earth and Space Science 2', 'Earth and Space Science 3', 'Earth and Space Science 4', 'Physics 1', 'Physics 2', 'Physics 3', 'Physics 4', 'Finite Mathematics 1', 'Finite Mathematics 2', 'Advanced Mathematics 1', 'Advanced Mathematics 2', 'Calculus 1', 'Calculus 2', 'Trigonometry 1', 'Trigonometry 2', 'Basic Calculus', 'Pre-Calculus', 'Fundamentals of Data Analytics', 'Conceptual Biology and Earth and Space', 'Conceptual Physics and Chemistry in Daily Life', 'Empowerment Technologies', 'Database Management'] },
  { group: 'SHS Academic: Sports, Health and Wellness', items: ['Human Movement 1 (Basic Anatomy)', 'Human Movement 2 (Motor Skills)', 'PE 1 (Fitness and Recreation)', 'PE 2 (Sports and Dance)', 'Sports Activity Management', 'Sports Coaching', 'Sports Officiating'] },
  { group: 'SHS TechPro: ICT', items: ['Visual Graphic Design', 'Illustration', 'Animation', 'Computer Systems Servicing', 'Computer Programming (.NET)', 'Computer Programming (Java)', 'Computer Programming (Oracle Database)', 'Contact Center Services'] },
  { group: 'SHS TechPro: Industrial Arts', items: ['Electronics Product Assembly and Servicing', 'Domestic Refrigeration and Air-Conditioning Servicing', 'Electrical Installation and Maintenance', 'Photovoltaic Systems Installation', 'Technical Drafting', 'Manual Metal Arc Welding', 'Construction Operation', 'Carpentry', 'Driving and Automotive Servicing', 'Motorcycle and Small Engine Servicing'] },
  { group: 'SHS TechPro: Family and Consumer Sciences', items: ['Handicraft (Weaving)', 'Garments Artisanry', 'Beauty Care', 'Bakery Operation', 'Hotel Operation (Front Office)', 'Hotel Operation (House Keeping Services)', 'Tourism Services', 'Food and Beverage Operation', 'Event Management Servicing', 'Kitchen Operation', 'Hairdressing', 'Caregiving (Adult Care)', 'Caregiving (Child Care)'] },
]

// Grades the quick template offers.
export const TEMPLATE_GRADES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

const num = (g) => { const n = parseInt(String(g ?? ''), 10); return Number.isFinite(n) ? n : null }

// Plain subject names of a grade (Grades 1-10), [] for K and SHS (SHS uses `SHS`).
export function gradeSubjects(grade) {
  const n = num(grade)
  if (n === null) return []
  if (n <= 3) return KS1[n] ? [...KS1[n]] : []
  if (n <= 6) return n === 6 ? KS2.map((s) => (s === 'EPP' ? 'TLE' : s)) : [...KS2]
  if (n <= 10) return [...KS3]
  return []
}

export const isShs = (grade) => { const n = num(grade); return n === 11 || n === 12 }

// Groups for the quick template: [{ group, items }].
export function templateGroups(grade) {
  const n = num(grade)
  if (n === null) return []
  if (isShs(n)) return SHS.map((g) => ({ group: g.group, items: [...g.items] }))
  const items = gradeSubjects(n)
  return items.length ? [{ group: `Grade ${n}`, items }] : []
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// My subjects (saved by the quick template): trimmed, no empty, no repeat (ignoring case), order kept.
export function cleanMine(list) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(list) ? list : []) {
    const s = clean(raw)
    const k = s.toLowerCase()
    if (s && !seen.has(k)) { seen.add(k); out.push(s) }
  }
  return out
}

// Saved as { "7": [...], "*": [...] }: my subjects per grade level ("*" = every grade, from the first version).
export function parseMine(text) {
  let v
  try { v = JSON.parse(text) } catch { return {} }
  if (Array.isArray(v)) return { '*': cleanMine(v) }
  const out = {}
  if (v && typeof v === 'object') for (const k of Object.keys(v)) { const l = cleanMine(v[k]); if (l.length) out[k] = l }
  return out
}
export const mineFor = (map, grade) => cleanMine([...(map?.['*'] || []), ...(map?.[String(num(grade))] || [])])

// Remove one of my subjects shown for a grade. It may sit in that grade's list or in "*" (saved by the first version).
export function removeMine(map, grade, subject) {
  const k = clean(subject).toLowerCase()
  const next = { ...map }
  for (const key of ['*', String(num(grade))]) if (next[key]) next[key] = next[key].filter((s) => clean(s).toLowerCase() !== k)
  return next
}

// Options for the Subject box: { id, label, hint?, group }.
// A class with a grade level sees ONLY its own grade (and the subjects the teacher saved for that grade).
// With no class chosen yet, every grade is listed so the teacher can still pick.
export function subjectOptions(grade, mine = []) {
  const out = []
  const seen = new Set()
  const add = (label, group, hint) => {
    const k = label.toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    out.push({ id: `${group}|${label}`, label, group, ...(hint ? { hint } : {}) })
  }
  cleanMine(mine).forEach((s) => add(s, 'My subjects'))
  const n = num(grade)
  if (n !== null && n >= 1) {
    templateGroups(n).forEach((g) => g.items.forEach((s) => add(s, isShs(n) ? g.group : `Grade ${n} subjects`)))
    return out
  }
  if (String(grade ?? '').trim()) return out // Kindergarten: no list, own text or my subjects
  for (let g = 1; g <= 10; g++) gradeSubjects(g).forEach((s) => add(s, `Grade ${g} subjects`))
  SHS.forEach((g) => g.items.forEach((s) => add(s, g.group)))
  return out
}
