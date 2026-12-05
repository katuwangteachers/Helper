// accounts A8c (part 2): the settings and the school profile live in app.db; the logo is sent as an image; the teacher belongs to the year.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toApiSchool, toApiTeacher, fromApiSchool, schoolIsEmpty, dataUrlToImage, imageToDataUrl } from '../db/yearMap.js'
import { setYear, get, put, getAll, getMeta, setMeta, remove } from '../db/db.js'
import { normalizeSchool, cleanSchool } from '../lib/school.js'

const root = new URL('..', import.meta.url).pathname
const read = (f) => readFileSync(join(root, f), 'utf8')
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)])
const PNG_URL = `data:image/png;base64,${PNG.toString('base64')}`

function fake(routes, seen = []) {
  const old = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    seen.push({ method, url, headers: options.headers, body: options.body instanceof Uint8Array ? options.body : options.body ? JSON.parse(options.body) : undefined })
    const hit = routes[`${method} ${url}`]
    const [status, body, type] = typeof hit === 'function' ? hit(seen.at(-1)) : hit || [404, { error: 'none' }]
    return {
      ok: status >= 200 && status < 300, status, statusText: 'x', headers: { get: () => type || 'application/json' },
      text: async () => JSON.stringify(body ?? {}), json: async () => body, arrayBuffer: async () => (Buffer.isBuffer(body) ? body.buffer.slice(body.byteOffset, body.byteOffset + body.length) : new ArrayBuffer(0)),
    }
  }
  return () => { globalThis.fetch = old }
}

const school = { schoolName: 'Rizal ES', schoolId: '123456', division: 'Laguna', region: 'Region IV-A (CALABARZON)', regionCode: '04', province: 'Laguna', provinceCode: '0434', city: 'Calamba', cityCode: '0434040', barangay: 'Real', street: 'Main St.', hasLogo: true, logoType: 'image/png', updated: 'x' }

test('mapping: school fields, a School ID without a digit is not sent, the teacher is separate', () => {
  const body = toApiSchool({ ...school, schoolId: 'abc', teacherName: 'Ana', logo: PNG_URL })
  assert.equal(body.schoolId, '')
  assert.deepEqual(Object.keys(body).sort(), ['barangay', 'city', 'cityCode', 'district', 'division', 'province', 'provinceCode', 'region', 'regionCode', 'schoolHead', 'schoolHeadDesignation', 'schoolId', 'schoolName', 'street'])
  assert.equal(toApiSchool({ schoolId: 'ID-12' }).schoolId, 'ID-12')
  assert.deepEqual(toApiTeacher({ teacherName: ' Ana ', designation: null }), { teacherName: ' Ana ', designation: '' })
})

test('mapping: the profile the screens get back (address composed, year label from the current year)', () => {
  const p = fromApiSchool(school, { teacherName: 'Ana', designation: 'Teacher I' }, PNG_URL, '2026-2027')
  assert.equal(p.id, 'school'); assert.equal(p.schoolYear, '2026-2027'); assert.equal(p.teacherName, 'Ana'); assert.equal(p.logo, PNG_URL)
  assert.match(p.address, /Main St\., Brgy\. Real, Calamba, Laguna/)
  const none = fromApiSchool(school, null, '', '')
  assert.equal('schoolYear' in none, false)
  assert.ok(normalizeSchool(none).schoolYear) // the screen's own default
  assert.equal(cleanSchool(p).address, p.address)
})

test('schoolIsEmpty: nothing saved yet', () => {
  assert.equal(schoolIsEmpty({ schoolName: '', hasLogo: false }, { teacherName: '', designation: '' }), true)
  assert.equal(schoolIsEmpty({ schoolName: '', hasLogo: true }, null), false)
  assert.equal(schoolIsEmpty({ schoolName: '' }, { teacherName: 'Ana' }), false)
})

test('logo: data URL <-> bytes, only PNG and JPEG', () => {
  const img = dataUrlToImage(PNG_URL)
  assert.equal(img.type, 'image/png'); assert.deepEqual(Buffer.from(img.bytes), PNG)
  assert.equal(imageToDataUrl('image/png', PNG), PNG_URL)
  for (const bad of ['', null, 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/gif;base64,R0lGOD', 'data:text/html;base64,PGI+', 'https://x.example/a.png', 'data:image/png;base64,@@@']) assert.equal(dataUrlToImage(bad), null, String(bad))
  const big = Buffer.alloc(300000, 1)
  assert.equal(Buffer.from(dataUrlToImage(imageToDataUrl('image/jpeg', big)).bytes).length, 300000) // a large picture does not overflow the stack
})

test('settings: read, write and remove go to /api/settings (not to the old tables, not to the year)', async () => {
  setYear({ id: 3, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/settings': [200, { passPct: '75', mySubjects: '{"7":["Math"]}' }],
    'PUT /api/settings/gradeTable': (c) => [200, c.body],
    'DELETE /api/settings/passPct': [204, null],
  }, seen)
  try {
    assert.equal(await getMeta('passPct'), '75')
    assert.equal(await getMeta('lang', 'en'), 'en') // not saved: the fallback
    await setMeta('gradeTable', { a: 1 })
    assert.deepEqual(seen.at(-1), { method: 'PUT', url: '/api/settings/gradeTable', headers: { 'Content-Type': 'application/json' }, body: { value: { a: 1 } } })
    await remove('meta', 'passPct')
    assert.equal(seen.at(-1).method, 'DELETE')
    assert.ok(seen.every((c) => !c.url.startsWith('/api/db')))
  } finally { restore() }
})

test('profile: read joins school, logo image and the year\'s teacher', async () => {
  setYear({ id: 4, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/school': [200, school],
    'GET /api/years/4/teacher': [200, { teacherName: 'Ana', designation: 'Teacher I' }],
    'GET /api/school/logo': [200, PNG, 'image/png'],
  }, seen)
  try {
    const p = await get('profile', 'school')
    assert.equal(p.schoolName, 'Rizal ES'); assert.equal(p.teacherName, 'Ana'); assert.equal(p.logo, PNG_URL); assert.equal(p.schoolYear, '2026-2027')
    assert.equal((await getAll('profile')).length, 1)
    assert.equal(await get('profile', 'other'), undefined)
  } finally { restore() }
})

test('profile: nothing saved reads as no profile; with no year yet the school still reads', async () => {
  setYear({ id: 5, label: 'x' })
  let restore = fake({ 'GET /api/school': [200, Object.fromEntries(Object.keys(school).map((k) => [k, k === 'hasLogo' ? false : '']))], 'GET /api/years/5/teacher': [200, { teacherName: '', designation: '' }] })
  try { assert.equal(await get('profile', 'school'), undefined) } finally { restore() }
  setYear(null)
  restore = fake({ 'GET /api/years': [200, { years: [], currentId: null }], 'GET /api/school': [200, { ...school, hasLogo: false }], 'GET /api/school/logo': [404, {}] })
  try {
    const p = await get('profile', 'school')
    assert.equal(p.schoolName, 'Rizal ES'); assert.equal('schoolYear' in p, false)
  } finally { restore() }
})

test('profile: a save sends the school; the logo and the teacher only when they changed', async () => {
  setYear({ id: 6, label: '2026-2027' })
  const seen = []
  const restore = fake({
    'GET /api/school': [200, { ...school, hasLogo: false }],
    'GET /api/years/6/teacher': [200, { teacherName: 'Ana', designation: '' }],
    'PUT /api/school': [200, school],
    'PUT /api/school/logo': [200, school],
    'DELETE /api/school/logo': [204, null],
    'PUT /api/years/6/teacher': [200, {}],
  }, seen)
  try {
    const p = await get('profile', 'school')
    seen.length = 0
    await put('profile', { ...p, schoolName: 'New name' })
    assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['PUT /api/school']) // no logo, same teacher: nothing else
    assert.equal(seen[0].body.schoolName, 'New name'); assert.equal(seen[0].body.teacherName, undefined)
    seen.length = 0
    await put('profile', { ...p, logo: PNG_URL, teacherName: 'Bea' })
    assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['PUT /api/school', 'PUT /api/school/logo', 'PUT /api/years/6/teacher'])
    assert.equal(seen[1].headers['Content-Type'], 'image/png'); assert.deepEqual(Buffer.from(seen[1].body), PNG) // raw bytes, not text
    assert.deepEqual(seen[2].body, { teacherName: 'Bea', designation: '' })
    seen.length = 0
    await put('profile', { ...p, logo: PNG_URL, teacherName: 'Bea', schoolName: 'Again' })
    assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['PUT /api/school']) // unchanged logo and teacher are not sent again
    seen.length = 0
    await put('profile', { ...p, logo: '', teacherName: 'Bea' })
    assert.deepEqual(seen.map((c) => `${c.method} ${c.url}`), ['PUT /api/school', 'DELETE /api/school/logo'])
  } finally { restore() }
})

test('profile: an archived year keeps its teacher, but the school still saves', async () => {
  setYear({ id: 7, label: '2025-2026' })
  const restore = fake({
    'GET /api/school': [200, { ...school, hasLogo: false }], 'GET /api/years/7/teacher': [200, { teacherName: 'Ana', designation: '' }],
    'PUT /api/school': [200, school], 'PUT /api/years/7/teacher': [409, { error: 'This school year is read only.', code: 'read_only' }],
  })
  try {
    const p = await get('profile', 'school')
    await put('profile', { ...p, teacherName: 'Changed' }) // does not throw
  } finally { restore() }
})

test('profile: a refused school (readable message) is shown, not hidden', async () => {
  setYear({ id: 8, label: '2026-2027' })
  const restore = fake({ 'PUT /api/school': [400, { error: 'School name is too long (most 200 characters).' }] })
  try { await assert.rejects(() => put('profile', { id: 'school', schoolName: 'x' }), /too long/) } finally { restore() }
})

test('wiring: no screen reads the settings or the profile from the old store any more; nothing logged or stored', () => {
  const db = read('db/db.js')
  assert.match(db, /\/api\/settings/); assert.match(db, /\/api\/school/)
  assert.ok(!/console\.|sessionStorage/.test(db + read('db/yearMap.js')))
  assert.match(read('App.jsx'), /get\('profile', SCHOOL_ID\)/) // same calls; db.js does the routing
})
