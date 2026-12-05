// Menu and header cleanup: no year button in the header, Log out beside Account, Database has only Backup, Reports are sub-links.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { PAGES, SECTIONS, REPORT_TABS, isPage, isReportTab, headOf, sectionOf } from '../nav.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const app = rd('App.jsx'), side = rd('components/Sidebar.jsx'), css = rd('styles.css'), reports = rd('pages/ReportsPage.jsx')

test('the top bar has no school-year button and no Log out; the school year still shows beside the school name', () => {
  const head = app.slice(app.indexOf('<header className={`topbar'), app.indexOf('</header>'))
  assert.ok(!/YearSwitcher|logoutNow|Log out/.test(head))
  assert.match(head, /S\.Y\. \{school\.schoolYear\}/)
  assert.ok(!existsSync(new URL('../components/YearSwitcher.jsx', import.meta.url)))
})

test('Account and Settings are one Account group in the side panel: Change password and Settings open under it (Log out is the 4th link under Account)', () => {
  const foot = side.slice(side.indexOf('className="side-foot"'))
  assert.match(foot, /acct-group/); assert.match(foot, /onGo\('account'\)/); assert.match(foot, /item\('settings', 'sub-item'\)/); assert.match(foot, /onLogout\?\.\(\)/); assert.ok(foot.indexOf("item('settings', 'sub-item')") < foot.indexOf("t('Log out')"), 'Log out comes after Settings'); assert.ok(!/Log out/.test(rd('pages/AccountPage.jsx').replace(/Log out is in the side panel/,'')), 'no Log out button on the Account page')
  assert.ok(!/acct-row/.test(side), 'the old Account / Log out row is gone')
  assert.match(css, /\.sidebar\.collapsed \.acct-group \.group-head \{ display: flex; \}/) // the group head stays visible in the icon-only panel
  assert.ok(side.indexOf('side-collapse') < side.indexOf('side-nav'), 'Collapse sits in the top row')
})

test('Database keeps only Backup and restore', () => {
  const db = SECTIONS.find((s) => s.id === 'database')
  assert.deepEqual(db.items, ['db-backup'])
  for (const id of ['db-learners', 'db-tests', 'db-scores']) assert.ok(!isPage(id), id)
})

test('Test Results is one link in the side panel (the saved results); the four old report links are gone', () => {
  assert.deepEqual(REPORT_TABS, ['report-saved'])
  for (const id of ['report-tr', 'report-items', 'report-mps', 'report-competency']) { assert.ok(!isPage(id), id); assert.ok(!isReportTab(id), id) }
  for (const id of ['report-results']) { assert.ok(!isPage(id), id); assert.ok(!isReportTab(id)) }
  const r = SECTIONS.find((s) => s.id === 'reports')
  assert.deepEqual(r.items, REPORT_TABS); assert.deepEqual(r.flat, REPORT_TABS); assert.equal(r.label, 'Test Results')
  assert.equal(sectionOf('report-saved').id, 'reports')
  const h = headOf('report-saved'); assert.equal(h.title, 'Test Results'); assert.deepEqual(h.crumbs.map((c) => c.label), ['Home'])
  assert.ok(!/rp-tabs|role="tablist"|useSlidingPill/.test(reports), 'no tab strip')
  assert.match(reports, /REPORT_TABS\[0\]/)
})

test('archive, reactivate and delete of a school year moved to the School page', () => {
  const school = rd('pages/SchoolPage.jsx')
  for (const k of ['archiveYear(curYear.id)', 'reactivateYear(curYear.id)', 'onDeleteYear(curYear)']) assert.ok(school.includes(k), k)
  assert.match(app, /onYearState=\{applyYears\} onDeleteYear=\{setYearDelete\}/)
})
