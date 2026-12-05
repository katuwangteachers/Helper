import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import { searchOptions, normalize } from '../lib/psgc.js'

// A text box with a searchable list under it. Used for the address lists and Designation.
// - options: [{ id, label, hint?, group? }]  (group: a small heading shown when it changes)
// - onPick(option) when one is chosen. onText(text) as the teacher types (only with allowFree).
// - allowFree: any typed text is kept (Designation). Without it, the box must end on a listed name.
// - onClear(): the small x button (and an emptied box) clears the choice.
// - onRemove(option): an option with `removable: true` gets a small trash button; the list stays open and nothing is picked.
export default function Combobox({
  id, value = '', options, onPick, onText, onClear, allowFree = false,
  disabled = false, placeholder = '', emptyText = 'No match', limit = 50, onRemove, removeLabel = 'Remove',
}) {
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(false) // list is filtered only after the teacher types
  const [active, setActive] = useState(0)
  const listRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { setText(value) }, [value])

  const found = useMemo(
    () => (open ? searchOptions(options, typed ? text : '', limit + 1) : []),
    [open, options, typed, text, limit],
  )
  const shown = found.slice(0, limit)
  const more = found.length > limit

  useEffect(() => {
    const el = listRef.current?.children[active]
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const close = () => { setOpen(false); setTyped(false) }
  const pick = (opt) => {
    setText(opt.label)
    close()
    onPick?.(opt)
  }
  const revert = () => { setText(value); close() }

  const onChange = (e) => {
    const t = e.target.value
    setText(t)
    setTyped(true)
    setOpen(true)
    setActive(0)
    if (allowFree) onText?.(t)
  }

  const onBlur = () => {
    if (allowFree) { close(); return }
    if (typed) {
      const n = normalize(text)
      if (!n) { onClear?.(); close(); return }
      const exact = options.find((o) => normalize(o.label) === n)
      if (exact) { pick(exact); return }
      revert()
      return
    }
    close()
  }

  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      else setActive((a) => Math.min(a + 1, shown.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      if (open && shown[active]) { e.preventDefault(); pick(shown[active]) }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); e.stopPropagation(); allowFree ? close() : revert() }
    }
  }

  const listId = `${id}-list`
  const canClear = !disabled && Boolean(value) && onClear
  return (
    <div className="combo">
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        onChange={onChange}
        onFocus={(e) => { setOpen(true); e.target.select() }}
        onClick={() => setOpen(true)}
        onBlur={onBlur}
        onKeyDown={onKey}
      />
      <span className="combo-btns">
        {canClear && (
          <button type="button" className="icon-btn" aria-label="Clear" tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setText(''); onClear(); inputRef.current?.focus() }}>
            <Icon name="close" size={14} />
          </button>
        )}
        <span className="combo-chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
      </span>
      {open && !disabled && (
        <ul className="combo-list" id={listId} role="listbox" ref={listRef} onMouseDown={(e) => e.preventDefault()}>
          {shown.map((o, i) => (
            <Fragment key={o.id}>
              {o.group && o.group !== shown[i - 1]?.group && <li className="combo-group" role="presentation">{o.group}</li>}
              <li id={`${id}-opt-${i}`} role="option" aria-selected={i === active}
                className="combo-opt" onMouseEnter={() => setActive(i)} onClick={() => pick(o)}>
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
                {o.removable && onRemove && (
                  <button type="button" className="icon-btn combo-del" aria-label={`${removeLabel}: ${o.label}`} title={removeLabel}
                    onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); close(); onRemove(o) }}>
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </li>
            </Fragment>
          ))}
          {!shown.length && <li className="combo-note" role="presentation">{allowFree ? 'No match. Your own text is kept.' : emptyText}</li>}
          {more && <li className="combo-note" role="presentation">Keep typing to narrow the list.</li>}
        </ul>
      )}
    </div>
  )
}
