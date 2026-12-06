// picker S18: the one key table (pure; no React, no DOM). Plan section 14.
// scope 'page' works on every screen, 'pick' only in Pick one, 'groups' only in Make groups.
// `own: true` = handled elsewhere (F and Esc in stage/useFullScreen.js); they are in the table for the list, the strip and the clash test.
// `strip: true` = shown in the full-screen key strip. English text is the key for lang.js.
export const KEYS = [
  { id: 'full', scope: 'page', keys: ['f'], show: 'F', text: 'Full screen', own: true },
  { id: 'leave', scope: 'page', keys: ['escape'], show: 'F / Esc', text: 'Leave full screen', own: true, strip: true },
  { id: 'help', scope: 'page', keys: ['?'], show: '?', text: 'Show the keys', strip: true },
  { id: 'modePick', scope: 'page', keys: ['i'], show: 'I', text: 'Pick one' },
  { id: 'modeGroups', scope: 'page', keys: ['g'], show: 'G', text: 'Make groups' },
  { id: 'mute', scope: 'page', keys: ['m'], show: 'M', text: 'Mute or wake Dong', strip: true },
  { id: 'pick', scope: 'pick', keys: [' ', 'n'], show: 'Space / N', text: 'Pick', strip: true },
  { id: 'putBack', scope: 'pick', keys: ['u'], show: 'U', text: 'Put last pick back', strip: true },
  { id: 'startOver', scope: 'pick', keys: ['r'], show: 'R', text: 'Start over', strip: true },
  { id: 'preview', scope: 'pick', keys: ['p'], show: 'P', text: 'Preview', strip: true },
  { id: 'deal', scope: 'groups', keys: [' ', 'd'], show: 'Space / D', text: 'Deal groups', strip: true },
  { id: 'previewGroups', scope: 'groups', keys: ['p'], show: 'P', text: 'Preview', strip: true },
]
export const MODES = ['pick', 'groups']

export const keysFor = (mode) => KEYS.filter((k) => k.scope === 'page' || k.scope === mode)
export const hintsFor = (mode) => keysFor(mode).filter((k) => k.strip)

// Keys used twice on one screen (a screen = the page keys plus one mode). Empty means no clash.
export function findClashes(table = KEYS) {
  const out = []
  for (const mode of MODES) {
    const seen = new Map()
    for (const k of table.filter((x) => x.scope === 'page' || x.scope === mode)) {
      for (const key of k.keys) {
        if (seen.has(key)) out.push({ mode, key, a: seen.get(key), b: k.id }); else seen.set(key, k.id)
      }
    }
  }
  return out
}

const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''))
const pressable = (el) => !!el && (/^(BUTTON|A|SUMMARY)$/.test(el.tagName || '') || el.getAttribute?.('role') === 'button')

// Which action does this key press ask for on this screen? null = none. Never while typing, with Ctrl/Alt/Meta (Ctrl+B belongs to the app),
// while a key is held, or while a pop-up or skin is open. Space on a focused button is the button's own click.
export function actionFor(e, mode, { modalOpen = false } = {}) {
  if (!e || modalOpen || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing || e.repeat) return null
  if (typing(e.target)) return null
  const key = String(e.key || '').toLowerCase()
  if (key === ' ' && pressable(e.target)) return null
  const hit = keysFor(mode).find((k) => !k.own && k.keys.includes(key))
  return hit ? hit.id : null
}

// Every English text the key list and the strip show (the Filipino test checks them).
export const KEY_TEXTS = [...new Set(KEYS.map((k) => k.text)), 'Keys', 'On the page', 'No key works while you type in a box or a pop-up is open.', 'Close the open panel, then leave full screen']
