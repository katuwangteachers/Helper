import { useEffect, useState } from 'react'
import './scenes.css'
import './places.css'
import './places3.css'
import './places4.css'
import './places5.css'
import '../../group/scenes/places6.css'
import Casino from './Casino.jsx'
import Table from './Table.jsx'
import Toys from './Toys.jsx'
import Arcade from './Arcade.jsx'
import Booth from './Booth.jsx'
import Studio from './Studio.jsx'
import Theatre from './Theatre.jsx'
import Cave from './Cave.jsx'
import Fair from './Fair.jsx'
import Pool from '../../group/scenes/Pool.jsx'
import Night from '../../group/scenes/Night.jsx'

// Skins that have their own place. Others still show the generic scene below.
const PLACES = { slot: Casino, roulette: Table, card: Table, deal: Table, gacha: Toys, claw: Arcade, scratch: Booth, balls: Studio, spotlight: Theatre, chest: Cave, balloon: Fair, pool: Pool, fireworks: Night }
export const hasPlace = (skin) => Boolean(PLACES[skin])

// The living background behind a skin (plan "skins"). S1: one generic scene (three drifting layers under a navy veil) tinted per skin;
// the real places (casino, arcade, theatre...) replace it skin by skin. Pauses while the tab is hidden; dims at the reveal.
export default function Scene({ skin, phase }) {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  useEffect(() => {
    const on = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const Place = PLACES[skin]
  return (
    <div className={`rk-scene${hidden ? ' paused' : ''}`} data-scene={skin} data-place={Place ? '' : undefined} data-phase={phase} aria-hidden="true">
      {Place ? <Place /> : <><i className="sc-far" /><i className="sc-mid" /><i className="sc-near" /></>}
    </div>
  )
}
