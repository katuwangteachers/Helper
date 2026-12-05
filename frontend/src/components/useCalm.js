import useEffects from './useEffects.js'

// sky S2: Calm on the sign-in page is now the same setting as Settings > Effects and animation (kept as katuwang.effects).
//   on       effects are off, by the person's choice, by Automatic, or because the computer asks for less motion
//   chosen   on, and the computer is not the reason (so the button can switch it back)
//   reduced  the computer asks for less motion (the button is disabled)
// toggle: Off <-> Always on. (The old katuwang.calm key is only read once, as Off; see lib/effects.js.)
export default function useCalm() {
  const fx = useEffects()
  const on = fx.level === 'off'
  return { chosen: on && !fx.reduced, reduced: fx.reduced, on, toggle: () => fx.setChoice(on ? 'on' : 'off') }
}
