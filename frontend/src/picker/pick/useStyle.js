import { useCallback, useState } from 'react'
import { cleanGskin } from '../group/groupSkins.js'
import { cleanPlace, cleanRacers, cleanSkin, cleanSpeed } from './skins.js'

const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

// The chosen skin, speed and race place (an old saved animal moves to its habitat), Plot twist and the number of racers, remembered on this device.
export default function useStyle() {
  const [skin, setSkinState] = useState(() => cleanSkin(read('picker.skin')))
  const [speed, setSpeedState] = useState(() => cleanSpeed(read('picker.speed')))
  const [animal, setAnimalState] = useState(() => cleanPlace(read('picker.animal')))
  const setAnimal = useCallback((v) => { const c = cleanPlace(v); setAnimalState(c); write('picker.animal', c) }, [])
  const [twist, setTwistState] = useState(() => read('picker.twist') === '1')
  const setTwist = useCallback((v) => { setTwistState(!!v); write('picker.twist', v ? '1' : '0') }, [])
  const [racers, setRacersState] = useState(() => cleanRacers(read('picker.racers')))
  const setRacers = useCallback((v) => { const c = cleanRacers(v); setRacersState(c); write('picker.racers', String(c)) }, [])
  const [gskin, setGskinState] = useState(() => cleanGskin(read('picker.gskin')))
  const setGskin = useCallback((v) => { const c = cleanGskin(v); setGskinState(c); write('picker.gskin', c) }, [])
  const setSkin = useCallback((v) => { const c = cleanSkin(v); setSkinState(c); write('picker.skin', c) }, [])
  const setSpeed = useCallback((v) => { const c = cleanSpeed(v); setSpeedState(c); write('picker.speed', c) }, [])
  return { skin, speed, animal, twist, racers, gskin, setGskin, setSkin, setSpeed, setAnimal, setTwist, setRacers }
}
