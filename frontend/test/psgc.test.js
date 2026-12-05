import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalize, searchOptions, buildPsgc, regionOptions, provinceOptions, cityOptions, barangayOptions, shortRegion } from '../src/lib/psgc.js'

const raw = JSON.parse(readFileSync(new URL('../src/data/psgc.json', import.meta.url), 'utf8'))
const db = buildPsgc(raw)
const labels = (list) => list.map((o) => o.label)

test('address data: counts from the PSGC 3Q 2026 file', () => {
  assert.equal(db.regions.length, 18)
  assert.equal(db.provinces.length, 83) // 82 provinces + Special Geographic Area
  assert.equal(db.cities.length, 1642)
  const total = db.cities.reduce((n, c) => n + db.barangays(c.code).length, 0)
  assert.equal(total, 42010)
  assert.match(db.version, /2026/)
})

test('normalize: accents, punctuation, Sta./Sto.', () => {
  assert.equal(normalize('City of Dasmariñas'), 'city of dasmarinas')
  assert.equal(normalize('Sta. Cruz'), 'santa cruz')
  assert.equal(normalize('  STO.  Tomas '), 'santo tomas')
})

test('search: every typed word must match, names that start with the text come first', () => {
  const cities = cityOptions(db, {})
  assert.ok(labels(searchOptions(cities, 'dasmarinas city')).includes('City of Dasmariñas'))
  const sta = labels(searchOptions(cities, 'sta cruz'))
  assert.ok(sta.length > 3 && sta.every((l) => normalize(l).includes('santa') && normalize(l).includes('cruz')))
  const mak = searchOptions(cities, 'makati')
  assert.equal(mak[0].label, 'City of Makati')
  assert.equal(mak[0].hint, 'NCR') // no province: the hint shows the region
  assert.equal(searchOptions(cities, 'zzzzqq').length, 0)
  assert.equal(searchOptions(cities, '', 10).length, 10)
  assert.equal(searchOptions(cities, 'san', 7).length, 7)
})

test('lists narrow to what is chosen above them', () => {
  const calabarzon = db.regions.find((r) => r.name.includes('CALABARZON')).code
  const provs = labels(provinceOptions(db, calabarzon))
  assert.deepEqual(provs.sort(), ['Batangas', 'Cavite', 'Laguna', 'Quezon', 'Rizal'])
  const cavite = db.provinces.find((p) => p.name === 'Cavite')
  const caviteCities = labels(cityOptions(db, { regionCode: calabarzon, provinceCode: cavite.code }))
  assert.ok(caviteCities.includes('City of Dasmariñas') && !caviteCities.includes('City of Makati'))
  // NCR has no provinces; its cities are listed by region
  const ncr = db.regions.find((r) => r.name.includes('NCR')).code
  assert.equal(provinceOptions(db, ncr).length, 0)
  assert.equal(cityOptions(db, { regionCode: ncr }).length, 17)
  // all provinces when no region is chosen, with the region as a hint
  assert.equal(provinceOptions(db, '').length, 83)
  assert.equal(regionOptions(db).length, 18)
})

test('cities with no province, and Manila barangays', () => {
  const zam = db.cities.find((c) => c.name === 'City of Zamboanga')
  const isa = db.cities.find((c) => c.name === 'City of Isabela')
  assert.equal(zam.province, '')
  assert.equal(isa.province, '')
  const manila = db.cities.find((c) => c.name === 'City of Manila')
  assert.equal(db.barangays(manila.code).length, 897)
  assert.equal(barangayOptions(db, manila.code)[0].label, 'Barangay 1')
  assert.equal(barangayOptions(db, '').length, 0)
})

test('every city has a known region, every province too', () => {
  for (const c of db.cities) assert.ok(db.region(c.region), c.name)
  for (const p of db.provinces) assert.ok(db.region(p.region), p.name)
  for (const c of db.cities) if (c.province) assert.ok(db.province(c.province), c.name)
})

test('shortRegion', () => {
  assert.equal(shortRegion('Region IV-A (CALABARZON)'), 'CALABARZON')
  assert.equal(shortRegion('MIMAROPA Region'), 'MIMAROPA Region')
})
