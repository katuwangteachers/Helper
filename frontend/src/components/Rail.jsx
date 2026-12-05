import { STEPS } from '../i18n.js'
import { BrandMark, SunIcon, MoonIcon } from './Icons.jsx'

// Left rail = the one path: School, Class, Test, Print, Check, Results.
// done = filled, now = yellow, next = dashed.
// School is done when the school profile is filled in. The other steps still use
// "earlier than the current step" until they get real data in their own sessions.
export default function Rail({ current, onGo, theme, onToggleTheme, online, schoolDone }) {
  const idx = STEPS.findIndex((s) => s.id === current)
  return (
    <nav className="rail" aria-label="Steps">
      <div className="brand">
        <BrandMark />
        <h1>Katuwang<small>Helper for teachers</small></h1>
      </div>
      {STEPS.map((s, i) => {
        const state = i === idx ? 'now'
          : s.id === 'school' ? (schoolDone ? 'done' : 'next')
          : i < idx ? 'done' : 'next'
        return (
          <button key={s.id} className="step" onClick={() => onGo(s.id)}
                  aria-current={state === 'now' ? 'page' : undefined}>
            <span className={`dot ${state}`} />
            <span><span className="label">{s.en}</span><span className="fil">{s.fil}</span></span>
          </button>
        )
      })}
      <div className="rail-foot">
        <span className="pill"><span className={`led ${online ? '' : 'off'}`} />{online ? 'Online' : 'Offline: all good'}</span>
        <button className="ghost" onClick={onToggleTheme} aria-label="Switch light or dark">
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </nav>
  )
}
