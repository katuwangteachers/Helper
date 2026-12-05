// lively L5: frame-time check of the sign-in page. Open the sign-in page, open the browser console, paste ALL of this and press Enter.
// It watches 10 seconds of real frames and prints the average, the 95th percentile, the worst frame and how many frames missed 60 fps.
// Good: average under 17 ms, 95th percentile under 25 ms, fewer than 5% slow frames. Run it once with Calm off and once with Calm on to see the cost of the scenery.
(() => {
  const t = [], T0 = performance.now(); let last = T0
  const tick = (now) => {
    t.push(now - last); last = now
    if (now - T0 < 10000) return requestAnimationFrame(tick)
    t.shift()
    const s = [...t].sort((a, b) => a - b), avg = t.reduce((a, b) => a + b, 0) / t.length
    const slow = t.filter((x) => x > 20).length
    console.log(`frames ${t.length} | avg ${avg.toFixed(1)} ms | p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)} ms | worst ${s[s.length - 1].toFixed(1)} ms | slow ${(100 * slow / t.length).toFixed(1)}%`)
  }
  requestAnimationFrame(tick)
  console.log('Measuring 10 s. Leave the window in front and do not click.')
})()
