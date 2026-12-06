import test from 'node:test'
import assert from 'node:assert/strict'
import { isPremium, hasFeature, limitsOf, classesLine, sheetsLine, COMPARE, FREE_PICK_SKINS, pickSkinOpen, canDealGroups } from '../lib/tier.js'
import { needsCode, noticeText, planName, termText, opensList } from '../lib/license.js'

const free = { enforced: true, tier: 'free', limits: { classes: 2, sheets: 100 }, usage: { sheets: 37, terms: { 1: 37, 2: 5, 3: 0 } } }

test('isPremium: unknown status and builds that do not enforce are open; Free is not', () => {
  assert.equal(isPremium(null), true)
  assert.equal(isPremium({ enforced: false, tier: 'free' }), true)
  assert.equal(isPremium({ ...free, tier: 'premium' }), true)
  assert.equal(isPremium(free), false)
})

test('limits come from the server, with the Free defaults when unknown', () => {
  assert.deepEqual(limitsOf(free), { classes: 2, sheets: 100 })
  assert.deepEqual(limitsOf(null), { classes: 2, sheets: 100 })
  assert.deepEqual(limitsOf({ limits: { classes: 3, sheets: 50 } }), { classes: 3, sheets: 50 })
})

test('classes line: "2 of 2" is full on Free, nothing on Premium', () => {
  assert.deepEqual(classesLine(free, 1), { text: '{used} of {limit} classes', used: 1, limit: 2, full: false })
  assert.equal(classesLine(free, 2).full, true)
  assert.equal(classesLine({ ...free, tier: 'premium' }, 9), null)
})

test('sheets line: used from usage, full at the limit', () => {
  const s = sheetsLine(free)
  assert.equal(`${s.used}/${s.limit}`, '37/100')
  assert.equal(sheetsLine({ ...free, usage: { sheets: 100 } }).full, true)
  assert.equal(sheetsLine({ ...free, tier: 'premium' }), null)
  assert.equal(sheetsLine({ ...free, usage: undefined }).used, 0)
})

test('sheets line: counted per term of the chosen test', () => {
  assert.equal(sheetsLine(free, '2').used, 5)
  assert.equal(sheetsLine(free, 3).used, 0)
  assert.equal(sheetsLine(free, '1').text, '{used} of {limit} sheets checked this term')
})

test('the comparison names the locked feature and keeps the open ones open', () => {
  const row = (w) => COMPARE.find((r) => r.what === w)
  assert.equal(row('Consolidator').free, 'Locked')
  assert.equal(row('Fill the raw scores at random'), undefined) // not listed in the table (still a Premium feature in the Builder)
  assert.equal(row('Records, attendance, printing, backup').free, 'Open')
})

test('first-run screen: Free copies get it, a running trial does not; the grace notice says Free, not read only', () => {
  assert.equal(needsCode({ enforced: true, tier: 'free' }), true)
  assert.equal(needsCode({ enforced: true, tier: 'premium', tierSource: 'trial' }), false)
  assert.match(noticeText({ state: 'grace', graceDays: 7, daysLeft: -2 }).text, /back to Free/)
})

test('plan names and the term of a code (T7)', () => {
  assert.equal(planName({ plan: 'yearly' }), 'Premium - School year')
  assert.equal(planName({ plan: 'periods' }), 'Premium - Terms')
  assert.equal(planName({ plan: 'odd' }), 'odd')
  assert.equal(termText({ plan: 'yearly' }), '')
  assert.deepEqual(termText({ plan: 'yearly', sy: '2026-2027', periods: '1-4' }), { text: 'School year {sy}', sy: '2026-2027' })
  assert.deepEqual(termText({ plan: 'periods', sy: '2026-2027', periods: '2-3' }), { text: 'School year {sy}, terms {a} to {b}', sy: '2026-2027', a: '2', b: '3' })
})

test('hasFeature: the list in the status decides; unknown status, dev builds and an older server (no list) fall back as before', () => {
  assert.equal(hasFeature(null, 'consolidator'), true)
  assert.equal(hasFeature({ enforced: false, features: [] }, 'consolidator'), true)
  const some = { enforced: true, tier: 'premium', features: ['consolidator'] }
  assert.equal(hasFeature(some, 'consolidator'), true)
  assert.equal(hasFeature(some, 'random_fill'), false)
  assert.equal(hasFeature({ enforced: true, tier: 'premium' }, 'random_fill'), true)
  assert.equal(hasFeature(free, 'consolidator'), false)
})

test('a code with only some features keeps the limits of the others', () => {
  const st = { enforced: true, tier: 'premium', features: ['unlimited_classes'], limits: { classes: 2, sheets: 100 }, usage: { sheets: 37 } }
  assert.equal(classesLine(st, 5), null)
  assert.equal(sheetsLine(st).used, 37)
})

test('opensList: nothing when the code opens everything or has no list, the names when it opens some', () => {
  assert.deepEqual(opensList({}), [])
  assert.deepEqual(opensList({ feat: ['unlimited_classes', 'unlimited_sheets', 'consolidator', 'random_fill'] }), [])
  assert.deepEqual(opensList({ feat: ['consolidator'] }), ['Consolidator'])
  assert.deepEqual(opensList({ feat: ['consolidator', 'random_fill'] }), ['Consolidator']) // the random fill is not named on the page
})

test('Random Picker: Free uses Instant and Scratch card, previews the rest, and cannot deal groups', () => {
  const free = { enforced: true, tier: 'free' }; const prem = { enforced: true, tier: 'premium' }
  assert.deepEqual(FREE_PICK_SKINS, ['instant', 'scratch'])
  assert.equal(pickSkinOpen(free, 'instant'), true); assert.equal(pickSkinOpen(free, 'scratch'), true)
  for (const id of ['slot', 'roulette', 'card', 'gacha', 'claw', 'balls', 'spotlight', 'chest', 'race', 'balloon']) assert.equal(pickSkinOpen(free, id), false, id)
  assert.equal(pickSkinOpen(prem, 'race'), true)
  assert.equal(canDealGroups(free), false); assert.equal(canDealGroups(prem), true)
  assert.equal(pickSkinOpen(null, 'race'), true); assert.equal(canDealGroups({ enforced: false, tier: 'free' }), true) // unknown status or no license check: everything open
  const row = (w) => COMPARE.find((r) => r.what === w)
  assert.equal(row('Pick One styles').free, 'Instant and Scratch card'); assert.equal(row('Make Groups').free, 'Preview only')
})
