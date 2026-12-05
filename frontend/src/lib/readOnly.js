// Archived school years are read only (plan "accounts", A8c part 3). No React in here, so it is tested.
// The server is the judge (a write to an archived year is refused with 409 `read_only`); these helpers make the screens say so BEFORE a button is pressed.

export const READ_ONLY_TIP = 'Read only: this school year is archived.'
export const READ_ONLY_NOTE = 'Read only: this school year is archived. You can look, print and download, but not change anything. To make changes, reactivate it from the school year list at the top.'

export class ReadOnlyError extends Error {
  constructor(message = READ_ONLY_TIP) {
    super(message)
    this.name = 'ReadOnlyError'
  }
}

export const isReadOnlyYear = (y) => !!(y && y.readOnly)

// Spread onto a button that changes data: `<button {...lock(readOnly, t(READ_ONLY_TIP))}>`. Nothing is added while the year is open for writing.
export const lock = (on, tip = READ_ONLY_TIP) => (on ? { disabled: true, title: tip } : {})
