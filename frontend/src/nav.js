// One place that describes the whole menu. To add a tool later:
//   1. add its pages to PAGES, 2. add an entry to TOOLS. The sidebar, Home cards,
//   breadcrumbs and step bar pick it up by themselves.
// All text is English.

export const PAGES = {
  home:    { label: 'Home',    title: 'Home',               subtitle: 'Your Partner in Making Teaching Work Easier.', icon: 'home' },
  school:  { label: 'School',  title: 'School profile',     subtitle: 'Printed at the top of every answer sheet and report.', icon: 'school' },
  class:   { label: 'Classes', title: 'Classes',            subtitle: 'Sections and learner lists.', icon: 'class',
             hint: 'Your class list goes here (next session).' },
  test:    { label: 'Test',    title: 'Build the test',     subtitle: 'Class, parts and items. Answer key and competencies come later.', icon: 'test',
             hint: 'Parts, items and key go here. Quick Test is the default start.' },
  print:   { label: 'Print',   title: 'Print answer sheets', subtitle: 'Bubble sheets and the key sheet.', icon: 'print',
             hint: 'Bubble sheets and the key sheet go here.' },
  check:   { label: 'Check',   title: 'Check the papers',   subtitle: 'Scan with a phone camera or upload photos.', icon: 'check',
             hint: 'Phone camera, upload, and the "Needs your check" list go here.' },
  results: { label: 'Results', title: 'Results',            subtitle: 'Raw scores, correct responses, MPS, item analysis and competencies of one test.', icon: 'results',
             hint: 'The five results of a test go here, saved as one package.' },

  // Test Results (was Reports): one link in the side panel, the saved results packages. The old report pages (correct response, item analysis, MPS, competencies) stay in the project but are not linked. Class record is its own page, listed under Workspace (s33).
  reports: { label: 'Test Results', title: 'Test Results', subtitle: 'Results packages you saved. They are kept in the database.', icon: 'results' },

  'report-saved':      { label: 'Test Results',   title: 'Test Results',       subtitle: 'Results packages you saved. They are kept in the database.', icon: 'results',
                         hint: 'Every saved results package of this school year is listed here.' },
  'report-view':       { label: 'Saved result',   title: 'Saved test result',  subtitle: 'The results of a package you saved.', icon: 'results' },
  'report-builder':    { label: 'Builder',        title: 'Test result builder', subtitle: 'Type the scores and correct responses of a test by hand, for IP and Non-IP learners.', icon: 'results' },
  'report-record':     { label: 'Class record',   title: 'Class record',       subtitle: 'Written works, performance tasks, exams and final grades.', icon: 'list',
                         hint: 'The class record, manual score entry and absent marks go here.' },

  // Consolidator: collects reports from imported template files into one. Test Results is the first consolidator.
  'consolidate-results': { label: 'Test Results', title: 'Consolidate test results', subtitle: 'Collect the test results of many teachers, from the template files they send you, into one report.', icon: 'results',
                           hint: 'Import the test result templates here and they are consolidated into one report.' },

  attendance: { label: 'Attendance', title: 'Attendance record', subtitle: 'Daily attendance of a class, month by month (SF2).', icon: 'calendar',
                hint: 'The attendance record: absent and late marks, and no-class days, go here.' },

  // Random Picker: one tool, two pages in the side panel (plan "picker"): Pick One and Make Groups. Both open the same PickerPage; the page id says which one.
  picker: { label: 'Pick One', title: 'Pick one', subtitle: 'Pick one item at random from a list.', icon: 'user' },
  'picker-groups': { label: 'Make Groups', title: 'Make groups', subtitle: 'Split a list into groups at random.', icon: 'group' },

  // Database: the data the app keeps on this device.
  account: { label: 'Account', title: 'Account', subtitle: 'Your sign-in: username, password and recovery code.', icon: 'user' },
  license: { label: 'License', title: 'License', subtitle: 'Who your Katuwang license is for, and when it ends.', icon: 'key' },
  settings: { label: 'Settings', title: 'Settings', subtitle: 'Grade transmutation and the passing mark. Saved on this device.', icon: 'settings' },

  'db-backup':   { label: 'Backup and restore', title: 'Backup and restore', subtitle: 'Keep your data safe. Everything stays on this device.', icon: 'backup',
                   hint: 'One-click backup file (.katuwang) and restore go here.' },
}

// Shared setup that every tool uses.
export const WORKSPACE = ['school', 'class', 'report-record', 'attendance']
// Settings sits at the bottom of the side panel, above Collapse (s30).
export const FOOTER_PAGES = ['account', 'license', 'settings']

// Tools. `steps` are shown in the sidebar group and as a step bar on each page.
export const TOOLS = [
  {
    id: 'checker',
    name: 'Test Checker',
    description: 'Build a test, print bubble sheets, scan and check papers, and see the results.',
    icon: 'checker',
    steps: ['test', 'print', 'check', 'results'],
  },
  {
    id: 'consolidator',
    name: 'Consolidator',
    description: 'Collect reports from imported template files into one. Starts with Test Results.',
    icon: 'consolidator',
    steps: ['consolidate-results'],
    noStepBar: true, // each link is its own consolidator, not a step after the other
  },
  {
    id: 'picker',
    name: 'Random Picker',
    description: 'Pick one item at random from any list, or split a list into groups.',
    icon: 'picker',
    steps: ['picker', 'picker-groups'],
    noStepBar: true, // two separate links, not steps one after the other
  },
]

// The reports, in order: the sub-links under Reports in the side panel. Each is a page id (hash).
export const REPORT_TABS = ['report-saved']
export const isReportTab = (id) => REPORT_TABS.includes(id)

// Menu sections below Tools. Each is a flat list in the side panel.
export const SECTIONS = [
  { id: 'reports',  label: 'Test Results', icon: 'results', items: REPORT_TABS, flat: REPORT_TABS,
    description: 'The results packages you saved from Test Checker.' },
  { id: 'database', label: 'Database', icon: 'database', items: ['db-backup'],
    description: 'Backup and restore.' },
]

export const isPage = (id) => Object.prototype.hasOwnProperty.call(PAGES, id)
export const toolOf = (pageId) => TOOLS.find((t) => t.steps.includes(pageId)) || null
export const sectionOf = (pageId) => SECTIONS.find((x) => x.items.includes(pageId)) || null

// Translated texts of a page (s28b). `t` is the function from useT(); with the default it stays English.
export function pageText(id, t = (s) => s) {
  const p = PAGES[id] || PAGES.home
  return { label: t(p.label), title: t(p.title), subtitle: t(p.subtitle), hint: p.hint ? t(p.hint) : '' }
}

// What the fixed top header shows for a page: breadcrumb, title and subtitle (moved out of the page in s29f).
// Each report has its own heading, under the crumb "Reports".
export function headOf(pageId, t = (s) => s) {
  const id = pageId
  const p = pageText(id, t)
  const tool = toolOf(id)
  let crumbs = []
  if (id === 'reports' || sectionOf(id)?.flat) crumbs = [{ label: t('Home'), go: 'home' }]
  else if (id === 'report-view' || id === 'report-builder') crumbs = [{ label: t('Home'), go: 'home' }, { label: t('Test Results'), go: 'report-saved' }]
  else if (id !== 'home') crumbs = [{ label: t('Home'), go: 'home' }, { label: t(tool ? tool.name : sectionOf(id)?.label || 'Workspace') }]
  return { crumbs, current: p.label, title: p.title, subtitle: p.subtitle }
}
