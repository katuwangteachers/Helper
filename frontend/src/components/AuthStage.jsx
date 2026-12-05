import { useRef } from 'react'
import LoginClock from './LoginClock.jsx'
import LoginScene from './LoginScene.jsx'
import useMinuteClock from './useMinuteClock.js'
import { StageNow } from './stageNow.js'
import useStagePause from './useStagePause.js'
import useMoonOffset from './useMoonOffset.js'
import { flagUp } from '../lib/clockText.js'
import { sceneLife } from '../lib/sceneLife.js'
import { skyAt, skyVars } from '../lib/skyScene.js'
import './authStage.css'
import './authMotion.css'

// lively L1 to L4: the stage behind every sign-in screen.
//   data-mood    dawn | day | golden | night from the height of the sun (lib/sky.js, lib/skyScene.js); the scene and the clock colours follow it (loginScene.css)
//   style        --scene-sun-x/y and --scene-moon-x/y/o: the real sun and moon for this minute; they glide for 60 s (authMotion.css) and jump when effects are off
//   data-flag    up | down from the school week (Monday raising to Friday retreat; down on the weekend); the flag rises or sinks in loginScene.css
//   data-walkers 0-3 pupils on the path by the hour; data-gate open | closed; data-curfew on | off (lib/sceneLife.js: school days, weekends, curfew)
//   data-calm    on = nothing moves (the person's Calm choice or the computer's "reduce motion")
//   data-paused  on = the window is hidden or the form has had focus for a minute: the scene settles
//   data-unlock  on = the short "unlock" after a right password
//   scene layer  decoration only, aria-hidden, behind everything
//   clock        time, date, greeting, top left; LAST in page order so the Tab order of the form is unchanged
export default function AuthStage({ children, calm = false, unlocking = false }) {
  const now = useMinuteClock()
  const ref = useRef(null)
  const { paused } = useStagePause(ref)
  const life = sceneLife(now)
  const moonOffset = useMoonOffset()
  const sky = skyAt(now, undefined, moonOffset)
  return (
    <div ref={ref} className="auth-back auth-stage" data-mood={sky.mood} style={skyVars(sky)} data-flag={flagUp(now) ? 'up' : 'down'} data-walkers={life.walkers} data-gate={life.gate} data-curfew={life.curfew ? 'on' : 'off'} data-calm={calm ? 'on' : 'off'} data-paused={paused ? 'on' : 'off'} data-unlock={unlocking ? 'on' : 'off'}>
      <div className="auth-scene" aria-hidden="true"><LoginScene paused={paused} calm={calm} moon={sky.moon.shape} /></div>
      <StageNow.Provider value={now}>{children}</StageNow.Provider>
      <div className="auth-clock-slot"><LoginClock now={now} mood={sky.mood} /></div>
    </div>
  )
}
