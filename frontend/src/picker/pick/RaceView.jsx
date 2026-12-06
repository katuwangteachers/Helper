// The Race skin's picture (plan "skins", S3b / S3c / RC5: the map strip is gone, the finish line is wide, a crowd sits at the finish): a long course in a habitat, seen through a window the camera moves along.
// Moved out of SkinOverlay.jsx (decision D5). The pick is decided already; this only shows a race that ends on it.
// RC7: humor (commentators, emotes, signs, gate gag, WHEEE, photo finish; see raceHumor.js).
// S3c: Racers (2 to 12), Plot twist (terrain stretches that boost some animals) and scenery that loops in three small chunks.
import { useEffect, useMemo, useRef } from 'react'
import { useT } from '../../components/LangContext.jsx'
import AnimalArt from './raceAnimals.jsx'
import { Chunk, ZoneArt, ZONE_NAMES } from './raceScenery.jsx'
import { CourseChunk, Finish, Sky, chunkCount } from './raceCourse.jsx'
import Crowd from './raceCrowd.jsx'
import RaceRoster from './RaceRoster.jsx'
import { Booth, Photo, Signs } from './RaceHumor.jsx'
import { humorCss, humorOf } from './raceHumor.js'
import { ANIMAL_DATA, FIELD, LOOP, buildField, cleanPlace, cleanRacers, fieldCss, paceOf, standAt } from './raceField.js'
import { hashSeed, lineup, seeded } from './skins.js'

const PAL = ['#B08D57', '#F3DFB5', '#4682DC', '#2E62AA', '#8FB8F0', '#8C6B3E', '#2EA05A', '#E8C98A']
const first = (n) => String(n || '').split(/\s+/)[0]
const rng = (seq, name, tag) => seeded(hashSeed(`${seq}|${name}|${tag}`))
const col = (i) => PAL[(i * 3) % PAL.length]

export default function RaceView({ name, people, seq, phase, animal, twist = false, racers = FIELD.RDEF }) {
  const tr = useT()
  const lay = useMemo(() => {
    const h = cleanPlace(animal)
    const r = rng(seq, name, 'race')
    const { list, w } = lineup(people, name, cleanRacers(racers), r)
    const f = buildField({ habitat: h, count: list.length, w, rnd: r, twist: !!twist })
    const mid = (x) => x.y[0] + x.y[x.y.length >> 1]
    const order = f.racers.map((x) => x.i).sort((a, b) => mid(f.racers[a]) - mid(f.racers[b]))
    const sn = f.ride ? f.ride.snail : null; if (sn != null) order.push(order.splice(order.indexOf(sn), 1)[0])      // RC6: the riding snail is drawn on top of its mount
    const hum = humorOf(f, seeded(hashSeed(`${seq}|${name}|humor`)))          // its own seed: nothing else in the race changes
    return { h, list, f, hum, css: fieldCss(f) + humorCss(hum), order }
  }, [people, name, seq, animal, twist, racers])
  const { h, f, hum } = lay
  const root = useRef(null)
  const cols = useMemo(() => lay.list.map((_, i) => col(i)), [lay.list])
  // At the reveal everything that belongs to the run is at its end, whatever the computer did (a late start, a skip): the winner is over the line.
  useEffect(() => {
    if (phase !== 'reveal' || !root.current || !root.current.getAnimations) return
    root.current.getAnimations({ subtree: true }).forEach((a) => {
      const tg = a.effect && a.effect.target
      if (tg && tg.classList && tg.classList.contains('rc-anim') && a.playState === 'running') { try { a.finish() } catch (e) { /* already finished */ } }
    })
  }, [phase])
  const dim = (r) => phase === 'reveal' && !r.win
  return (
    <div className="rc-wrap" ref={root} data-end={phase === 'reveal' ? '' : undefined}>
    <RaceRoster f={f} list={lay.list} cols={cols} phase={phase} root={root} />
    <div className="rc-view" style={{ '--L': `${FIELD.L}em` }} data-h={h} data-crowd={f.racers.length > 8 ? 'many' : undefined} aria-hidden="true">
      <style>{lay.css}</style>
      {f.route ? (<>
        <Sky route={f.route} />
        {[0, 1, 2].map((li) => Array.from({ length: chunkCount(li) }, (_, j) => <CourseChunk key={`${li}${j}`} route={f.route} h={h} li={li} j={j} />))}
      </>) : (<>
        {[0, 1].map((li) => Array.from({ length: LOOP.C }, (_, j) => <Chunk key={`${li}${j}`} h={h} li={li} j={j} />))}
        {Array.from({ length: LOOP.C }, (_, j) => <Chunk key={`2${j}`} h={h} li={2} j={j} />)}
      </>)}
      <i className="rc-shade" />
      <div className="rc-world rc-cam rc-anim fx">
        {f.zones.map((z, k) => (
          <div key={k} className={`rc-zone z-k-${z.kind}`} style={{ left: `${z.x0}em`, width: `${z.x1 - z.x0}em` }}>
            {!f.route && <ZoneArt z={z} />}
            <span className="rc-zlab">{tr(ZONE_NAMES[z.kind])}</span>
          </div>
        ))}
        <i className="rc-start" />
        <Crowd h={h} seq={seq} ct={standAt(f)} />
        <span className="rc-gag fx" aria-hidden="true" style={{ left: `${(FIELD.S0 - 4) / 3}em`, top: `${(Math.min(...f.racers.map((r) => r.y[0])) - 9) / 3}em` }}>{hum.gate.e}</span>
        <Finish />
        <Signs hum={hum} tr={tr} ct={standAt(f)} />
        {lay.order.map((i) => {
          const r = f.racers[i]; const a = ANIMAL_DATA[r.animal]
          return (
            <div key={i} className={`rc-r rc-x${i} rc-anim fx rc-v${r.v}${dim(r) ? ' is-dim' : ''}${r.win ? ' is-win' : ''}`} style={{ '--c': col(i), '--sz': a.size, '--lp': `${Math.round(Math.max(0.12, Math.min(0.55, 0.5 / paceOf(r.animal))) * 100) / 100}s`, '--la': `${a.la}deg` }}>
              <span className="rc-size"><span className={`rc-bob g-${a.gait}`}><AnimalArt id={r.animal} n={i + 1} /></span></span>
              <span className="rc-tag"><i>{i + 1}</i><b className="rc-nm">{first(lay.list[i])}</b></span>
              {r.bo && <span className={`rc-boost rc-b${i} rc-anim fx`}>{'\u26A1'}</span>}
              {hum.emotes.filter((e) => e.i === i).map((e) => <span key={e.j} className="rc-em rc-anim fx" style={{ animationName: `rche${e.j}` }}>{e.e}</span>)}
              {hum.wheee && hum.wheee.i === i && <span className="rc-wh rc-anim fx" style={{ animationName: 'rchw' }}>{tr('WHEEE!')}</span>}
              {phase === 'reveal' && r.win && <em>{'\u{1F451}'}</em>}
            </div>
          )
        })}
        {f.ride && f.ride.hh && <div className={`rc-r rc-hh rc-anim fx${phase === 'reveal' ? ' is-dim' : ''}`} style={{ '--sz': ANIMAL_DATA.snail.size * 0.8, '--lp': '0.5s', '--la': `${ANIMAL_DATA.snail.la}deg` }}><span className="rc-size"><span className={`rc-bob g-${ANIMAL_DATA.snail.gait}`}><AnimalArt id="snail" n="" /></span></span>{hum.wheee && <span className="rc-wh rc-anim fx" style={{ animationName: 'rchw' }}>{tr('WHEEE!')}</span>}</div>}
        {!f.route && f.zones.filter((z) => z.kind === 'river' || z.kind === 'pads').map((z, k) => <i key={k} className="rc-zfront" style={{ left: `${z.x0}em`, width: `${z.x1 - z.x0}em` }} />)}
      </div>
      {h === 'arctic' && <div className="rc-snow" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 110}%`, '--t': `${5 + (i % 5)}s`, '--d': `${-i * 0.7}s` }} />)}</div>}
      <Booth hum={hum} phase={phase} tr={tr} />
      {phase === 'reveal' && hum.photo && <Photo tr={tr} />}
      {f.twist && <span className="rc-twist">{'\u26A1'} {tr('Plot twist')}</span>}
      <div className="rk-count fx"><b>3</b><b>2</b><b>1</b><b className="go">GO!</b></div>
    </div>
    </div>
  )
}
