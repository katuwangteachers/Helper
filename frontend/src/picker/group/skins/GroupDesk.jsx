import { groupLabel } from '../groupTools.js'

// The shared look of the group skins: one paper card ("desk") per group. `place(g, i)` gives each item its own style and class.
export default function GroupDesk({ groups, word, tr, place, children }) {
  return (
    <div className="sk-gdesks">
      {children}
      {groups.map((g, gi) => (
        <div className="sk-gdesk" key={gi}>
          <h4>{tr(groupLabel(word, gi).split(' ')[0])} {gi + 1}</h4>
          <ul>{g.map((t, i) => { const p = place(gi, i); return <li key={i} className={p.className} style={p.style}>{t}</li> })}</ul>
        </div>
      ))}
    </div>
  )
}
