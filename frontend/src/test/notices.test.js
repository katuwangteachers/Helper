// comply C12: About links to the open-source notices that the release build puts in the app's files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('About has an Open-source notices link to /NOTICES.txt that opens in a new tab safely', () => {
  const about = read('../components/AboutDialog.jsx')
  assert.match(about, /<a href="\/NOTICES\.txt" target="_blank" rel="noopener noreferrer">\{t\('Open-source notices'\)\}<\/a>/)
})
