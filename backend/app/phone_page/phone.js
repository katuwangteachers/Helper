// Katuwang phone page (s33). Plain JavaScript: no build step, no storage but one tab token, no service worker.
// Join with the QR (#link=...) or the 6-digit code, take or pick photos, send them one at a time to the laptop.
// Nothing comes back from the laptop except the language and "still connected" (phone to laptop only).
(function () {
  'use strict'

  var MAX_SIDE = 3200 // same limit as the laptop's reader (imageDataOf)
  var KEEP_FILE_UNDER = 3 * 1024 * 1024 // a small JPEG or PNG within the size limit is sent as it is
  var TOKEN_KEY = 'katuwang-phone-token'
  var RETRIES = [1500, 3500]

  var TEXT = {
    en: {
      joinTitle: 'Connect to the laptop', joinHint: 'Scan the QR code on the laptop again, or type the 6-digit code shown there.',
      codeLabel: 'Code', connect: 'Connect', connecting: 'Connecting…',
      bad: 'That code is wrong or has run out. Look at the laptop for a new one.',
      wait: 'Too many tries. Wait 30 seconds, then try again.',
      taken: 'Another phone is already connected. Disconnect it on the laptop first.',
      noReach: 'Could not reach the laptop. Join the same Wi-Fi as the laptop. If it still fails, allow Katuwang in Windows Firewall for private networks.',
      connectedTitle: 'Connected to the laptop', liveHint: 'Take a picture of each answer sheet. It goes to the Check page on the laptop.',
      lookAlt: 'The photo you just took', takePhoto: 'Take photo', pickPhotos: 'Pick photos', usePhoto: 'Use photo', retake: 'Retake',
      waiting: 'Waiting', sending: 'Sending…', sent: 'Sent', failed: 'Not sent', retry: 'Retry', disconnect: 'Disconnect',
      lost: 'You were disconnected. Scan a new QR code on the laptop.',
      badPicture: 'This picture could not be used. Set the camera to JPEG (Most Compatible) and try again.',
      tooBig: 'This picture is too big.',
      behind: 'The laptop is still reading earlier photos. Wait a moment, then tap Retry.',
      sentCount: '{n} sent', photoN: 'Photo {n}'
    },
    fil: {
      joinTitle: 'Kumonekta sa laptop', joinHint: 'I-scan muli ang QR code sa laptop, o i-type ang 6-digit na code na nakikita roon.',
      codeLabel: 'Code', connect: 'Kumonekta', connecting: 'Kumokonekta…',
      bad: 'Mali o paso na ang code. Tingnan ang laptop para sa bago.',
      wait: 'Napakaraming subok. Maghintay ng 30 segundo, saka subukan ulit.',
      taken: 'May ibang telepono nang nakakonekta. I-disconnect muna ito sa laptop.',
      noReach: 'Hindi maabot ang laptop. Sumali sa parehong Wi-Fi ng laptop. Kung ayaw pa rin, payagan ang Katuwang sa Windows Firewall para sa private networks.',
      connectedTitle: 'Nakakonekta sa laptop', liveHint: 'Kunan ng larawan ang bawat answer sheet. Mapupunta ito sa Check page ng laptop.',
      lookAlt: 'Ang larawang kakakuha mo lang', takePhoto: 'Kumuha ng larawan', pickPhotos: 'Pumili ng larawan', usePhoto: 'Gamitin', retake: 'Ulitin',
      waiting: 'Naghihintay', sending: 'Ipinapadala…', sent: 'Naipadala', failed: 'Hindi naipadala', retry: 'Subukan ulit', disconnect: 'I-disconnect',
      lost: 'Nadiskonekta ka. Mag-scan ng bagong QR code sa laptop.',
      badPicture: 'Hindi magamit ang larawang ito. Itakda ang camera sa JPEG (Most Compatible) at subukan ulit.',
      tooBig: 'Masyadong malaki ang larawang ito.',
      behind: 'Binabasa pa ng laptop ang mga naunang larawan. Maghintay sandali, saka pindutin ang Subukan ulit.',
      sentCount: '{n} naipadala', photoN: 'Larawan {n}'
    }
  }

  var $ = function (id) { return document.getElementById(id) }
  var lang = /^(fil|tl)/i.test(navigator.language || '') ? 'fil' : 'en'
  var token = ''
  var items = [] // { id, key, n, thumb, blob, status: 'wait' | 'send' | 'sent' | 'failed', note }
  var counter = 0
  var pumping = false
  var pending = null // the photo being looked at before it is used

  function t(key, vars) {
    var s = (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(String(vars[k]))
    return s
  }
  function applyLang() {
    document.documentElement.lang = lang
    var nodes = document.querySelectorAll('[data-t]')
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = t(nodes[i].getAttribute('data-t'))
    $('lookImg').alt = t('lookAlt')
    render()
  }
  function setLang(v) { v = v === 'fil' ? 'fil' : 'en'; if (v !== lang) { lang = v; applyLang() } }
  function show(which) {
    ['join', 'live', 'look'].forEach(function (id) { $(id).hidden = id !== which })
    var sent = items.filter(function (x) { return x.status === 'sent' }).length
    $('pill').hidden = which === 'join'
    $('pill').textContent = t('sentCount', { n: sent })
  }
  function say(id, text, ok) { var el = $(id); el.textContent = text || ''; el.className = 'msg' + (ok ? ' ok' : '') }

  function api(path, opts) {
    opts = opts || {}
    var headers = opts.headers || {}
    if (token) headers.Authorization = 'Bearer ' + token
    return fetch('/api/phone/' + path, { method: opts.method || 'GET', headers: headers, body: opts.body, cache: 'no-store' })
  }

  // ---------------------------------------------------------------- join
  function lostConnection(text) {
    token = ''
    try { sessionStorage.removeItem(TOKEN_KEY) } catch (e) { /* private mode */ }
    items = []
    say('joinMsg', text || '')
    show('join')
    applyLang()
  }

  function join(body) {
    $('go').disabled = true
    say('joinMsg', t('connecting'), true)
    return fetch('/api/phone/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (o) { return { r: r, o: o } }) })
      .then(function (x) {
        if (x.r.ok && x.o.token) {
          token = x.o.token
          try { sessionStorage.setItem(TOKEN_KEY, token) } catch (e) { /* private mode */ }
          setLang(x.o.lang)
          say('joinMsg', '')
          enterLive()
          return
        }
        var why = x.o.error
        say('joinMsg', t(why === 'wait' ? 'wait' : why === 'taken' ? 'taken' : 'bad'))
      })
      .catch(function () { say('joinMsg', t('noReach')) })
      .then(function () { $('go').disabled = false })
  }

  function enterLive() { show('live'); applyLang(); heartbeat(true) }

  // Every few seconds: still connected? did the laptop change its language?
  var beat = null
  function heartbeat(restart) {
    if (restart) { clearInterval(beat); beat = setInterval(function () { heartbeat(false) }, 5000) }
    if (!token) return
    api('me').then(function (r) {
      if (r.status === 401) { clearInterval(beat); lostConnection(t('lost')); return }
      return r.json().then(function (o) { setLang(o.lang) })
    }).catch(function () { /* a blip: the next beat tries again */ })
  }
  function hasFailed() { return items.some(function (x) { return x.status === 'failed' }) }

  // ---------------------------------------------------------------- pictures
  function decode(file) {
    var viaBitmap = typeof createImageBitmap === 'function'
      ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return null })
      : Promise.resolve(null)
    return viaBitmap.then(function (bmp) {
      if (bmp) return bmp
      return new Promise(function (ok, no) {
        var url = URL.createObjectURL(file)
        var img = new Image()
        img.onload = function () { URL.revokeObjectURL(url); ok(img) }
        img.onerror = function () { URL.revokeObjectURL(url); no(new Error('bad')) }
        img.src = url
      })
    })
  }
  function toBlob(canvas, type, q) { return new Promise(function (ok) { canvas.toBlob(ok, type, q) }) }

  // -> { blob, thumb }: at most MAX_SIDE on the long side, JPEG 0.9, turned upright; a small thumbnail for the list.
  function prepare(file) {
    return decode(file).then(function (img) {
      var w = img.width || img.naturalWidth, h = img.height || img.naturalHeight
      if (!w || !h) throw new Error('bad')
      var thumbCanvas = document.createElement('canvas')
      var k0 = 96 / Math.max(w, h)
      thumbCanvas.width = Math.max(1, Math.round(w * k0)); thumbCanvas.height = Math.max(1, Math.round(h * k0))
      thumbCanvas.getContext('2d').drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height)
      var thumb = thumbCanvas.toDataURL('image/jpeg', 0.6)
      var k = Math.min(1, MAX_SIDE / Math.max(w, h))
      if (k === 1 && file.size <= KEEP_FILE_UNDER && /^image\/(jpeg|png)$/.test(file.type)) return { blob: file, thumb: thumb }
      var c = document.createElement('canvas')
      c.width = Math.round(w * k); c.height = Math.round(h * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      if (img.close) img.close()
      return toBlob(c, 'image/jpeg', 0.9).then(function (blob) { if (!blob) throw new Error('bad'); return { blob: blob, thumb: thumb } })
    })
  }

  function newKey() {
    var a = new Uint8Array(12)
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a)
    else for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256)
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2) }).join('')
  }

  function enqueue(files) {
    var list = Array.prototype.slice.call(files || [])
    return list.reduce(function (chain, file) {
      return chain.then(function () {
        return prepare(file).then(function (p) {
          counter += 1
          items.unshift({ id: 'i' + counter, key: newKey(), n: counter, thumb: p.thumb, blob: p.blob, status: 'wait', note: '' })
          render(); pump()
        }, function () { say('liveMsg', t('badPicture')) })
      })
    }, Promise.resolve())
  }

  function send(item) {
    return api('photo', { method: 'POST', headers: { 'Content-Type': item.blob.type || 'image/jpeg', 'X-Photo-Key': item.key }, body: item.blob })
      .then(function (r) {
        if (r.ok) return 'sent'
        if (r.status === 401) { lostConnection(t('lost')); return 'lost' }
        item.note = t(r.status === 413 ? 'tooBig' : r.status === 415 ? 'badPicture' : r.status === 429 ? 'behind' : 'noReach')
        return 'failed'
      })
  }
  function trySend(item, attempt) {
    return send(item).catch(function () { return 'net' }).then(function (res) {
      if (res === 'net') {
        if (attempt < RETRIES.length) return new Promise(function (ok) { setTimeout(ok, RETRIES[attempt]) }).then(function () { return trySend(item, attempt + 1) })
        item.note = t('noReach'); return 'failed'
      }
      return res
    })
  }

  function pump() {
    if (pumping) return
    pumping = true
    var next = function () {
      var item = items.slice().reverse().find(function (x) { return x.status === 'wait' }) // oldest first
      if (!item || !token) { pumping = false; render(); return }
      item.status = 'send'; render()
      trySend(item, 0).then(function (res) {
        if (res === 'lost') { pumping = false; return }
        item.status = res === 'sent' ? 'sent' : 'failed'
        if (res === 'sent') item.blob = null // free the memory
        say('liveMsg', hasFailed() ? item.note : '')
        render(); next()
      })
    }
    next()
  }

  function render() {
    var ul = $('list')
    ul.textContent = ''
    items.forEach(function (x) {
      var li = document.createElement('li')
      var img = document.createElement('img'); img.src = x.thumb; img.alt = ''
      var what = document.createElement('div'); what.className = 'what'
      what.appendChild(document.createTextNode(t('photoN', { n: x.n })))
      var state = document.createElement('small'); state.className = 'state ' + x.status
      state.textContent = t(x.status === 'wait' ? 'waiting' : x.status === 'send' ? 'sending' : x.status === 'sent' ? 'sent' : 'failed')
      what.appendChild(state)
      li.appendChild(img); li.appendChild(what)
      if (x.status === 'failed' && x.blob) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = t('retry')
        b.onclick = function () { x.status = 'wait'; say('liveMsg', ''); render(); pump() }
        li.appendChild(b)
      }
      ul.appendChild(li)
    })
    var sent = items.filter(function (x) { return x.status === 'sent' }).length
    $('pill').textContent = t('sentCount', { n: sent })
  }

  // ---------------------------------------------------------------- buttons
  function look(file) {
    if (pending) URL.revokeObjectURL(pending.url)
    pending = { file: file, url: URL.createObjectURL(file) }
    $('lookImg').src = pending.url
    show('look')
  }
  function closeLook() { if (pending) { URL.revokeObjectURL(pending.url); pending = null } $('lookImg').removeAttribute('src') }

  $('go').onclick = function () { var pin = $('pin').value.replace(/\D/g, ''); if (pin.length === 6) join({ pin: pin }); else say('joinMsg', t('bad')) }
  $('pin').onkeydown = function (e) { if (e.key === 'Enter') $('go').click() }
  $('take').onclick = function () { say('liveMsg', ''); $('camIn').click() }
  $('pick').onclick = function () { say('liveMsg', ''); $('pickIn').click() }
  $('camIn').onchange = function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) look(f) }
  $('pickIn').onchange = function (e) { var fs = e.target.files; var list = Array.prototype.slice.call(fs || []); e.target.value = ''; if (list.length) enqueue(list) }
  $('use').onclick = function () { var f = pending && pending.file; closeLook(); show('live'); if (f) enqueue([f]) }
  $('again').onclick = function () { closeLook(); show('live'); $('camIn').click() }
  $('leave').onclick = function () { api('leave', { method: 'POST' }).catch(function () {}).then(function () { clearInterval(beat); lostConnection('') }) }

  // ---------------------------------------------------------------- start
  function start() {
    applyLang()
    var m = /[#&]link=([A-Za-z0-9_-]+)/.exec(location.hash || '')
    if (m) {
      history.replaceState(null, '', location.pathname) // the ticket leaves the address bar
      show('join'); join({ ticket: m[1] }); return
    }
    var saved = ''
    try { saved = sessionStorage.getItem(TOKEN_KEY) || '' } catch (e) { /* private mode */ }
    if (saved) {
      token = saved
      api('me').then(function (r) {
        if (!r.ok) throw new Error('gone')
        return r.json().then(function (o) { setLang(o.lang); enterLive() })
      }).catch(function () { lostConnection('') })
      show('live'); return
    }
    show('join')
  }
  start()
})()
