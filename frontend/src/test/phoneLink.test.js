import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hostOf, phoneAddress, phoneUrl, formatPin, pickBase, qrShape, photoFile, extOf, drainInbox, makeTicket, getStatus, getLanUrls, TICKET_REFRESH_MS } from '../lib/phoneLink.js'
import { FIL } from '../lib/lang.js'

test('address and QR text: the ticket sits after the # and the short address has no scheme', () => {
  assert.equal(hostOf('http://192.168.1.5:5000/'), '192.168.1.5:5000')
  assert.equal(phoneAddress('http://192.168.1.5:5000'), '192.168.1.5:5000/phone')
  assert.equal(phoneAddress(''), '')
  assert.equal(phoneUrl('http://192.168.1.5:5000', 'abc_DEF-1'), 'http://192.168.1.5:5000/phone#link=abc_DEF-1')
  assert.equal(phoneUrl('', 'abc'), '')
  assert.equal(phoneUrl('http://10.0.0.2:5000', ''), '')
  assert.equal(formatPin('123456'), '123 456')
  assert.equal(formatPin(''), '')
  assert.ok(TICKET_REFRESH_MS < 60000) // always renewed before the server forgets it
})

test('pickBase keeps the chosen address while it exists, else the first', () => {
  const urls = ['http://192.168.1.5:5000', 'http://192.168.137.1:5000']
  assert.equal(pickBase(urls, 'http://192.168.137.1:5000'), 'http://192.168.137.1:5000')
  assert.equal(pickBase(urls, 'http://1.2.3.4:5000'), urls[0])
  assert.equal(pickBase([], ''), '')
  assert.equal(pickBase(null, ''), '')
})

test('the QR for a real ticket link fits and is square', () => {
  const link = phoneUrl('http://192.168.100.200:5000', 'x'.repeat(22))
  const q = qrShape(link)
  assert.ok(q && q.size >= 21 && q.size <= 57 && q.runs.length > 20)
  assert.ok(q.runs.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= q.size && r.y < q.size))
  assert.equal(qrShape(''), null)
  assert.equal(qrShape('x'.repeat(400)), null)
})

test('photoFile names pictures in order and keeps png or jpeg', () => {
  assert.equal(extOf('image/png'), 'png')
  assert.equal(extOf('image/jpeg'), 'jpg')
  const f = photoFile(new Blob(['a'], { type: 'image/png' }), 7)
  assert.equal(f.name, 'phone-007.png')
  assert.equal(f.type, 'image/png')
})

// A fake PC: an inbox of pictures that can be fetched and deleted.
function fakePc(ids, { failFetch = [], failDelete = false } = {}) {
  const inbox = new Map(ids.map((id) => [id, new Blob([id], { type: 'image/jpeg' })]))
  const log = []
  const fetchFn = async (url, opts = {}) => {
    const method = opts.method || 'GET'
    log.push(`${method} ${url}`)
    if (url === '/api/phone/inbox') return new Response(JSON.stringify([...inbox.keys()].map((id) => ({ id, size: 1 }))), { status: 200 })
    const id = decodeURIComponent(url.split('/').pop())
    if (method === 'DELETE') { if (failDelete) throw new Error('offline'); inbox.delete(id); return new Response(null, { status: 204 }) }
    if (failFetch.includes(id)) return new Response('x', { status: 500 })
    return new Response(inbox.get(id), { status: 200 })
  }
  return { inbox, log, fetchFn }
}

test('drainInbox hands every picture over, then deletes it', async () => {
  const pc = fakePc(['p1', 'p2'])
  const got = []
  const n = await drainInbox({ fetchFn: pc.fetchFn, seen: new Set(), count: 4, onFile: (f) => got.push(f.name) })
  assert.equal(n, 2)
  assert.deepEqual(got, ['phone-005.jpg', 'phone-006.jpg'])
  assert.equal(pc.inbox.size, 0)
  // the picture is handed over BEFORE it is deleted
  assert.ok(pc.log.indexOf('GET /api/phone/photo/p1') < pc.log.indexOf('DELETE /api/phone/photo/p1'))
})

test('drainInbox never hands the same picture over twice, even when the delete fails', async () => {
  const pc = fakePc(['p1'], { failDelete: true })
  const seen = new Set(); const got = []
  await drainInbox({ fetchFn: pc.fetchFn, seen, onFile: (f) => got.push(f.name) })
  await drainInbox({ fetchFn: pc.fetchFn, seen, onFile: (f) => got.push(f.name) })
  assert.equal(got.length, 1)
  assert.equal(pc.inbox.size, 1) // still on the PC; the next round will delete it
})

test('drainInbox leaves a picture it could not fetch for the next round', async () => {
  const pc = fakePc(['p1', 'p2'], { failFetch: ['p1'] })
  const got = []
  const n = await drainInbox({ fetchFn: pc.fetchFn, seen: new Set(), onFile: (f) => got.push(f) })
  assert.equal(n, 1)
  assert.deepEqual([...pc.inbox.keys()], ['p1'])
})

test('server answers: ticket, busy, status, addresses, and errors', async () => {
  const reply = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status })
  assert.deepEqual(await makeTicket('fil', reply(200, { ticket: 't', pin: '123456', expiresIn: 60 })), { ticket: 't', pin: '123456', expiresIn: 60 })
  assert.deepEqual(await makeTicket('en', reply(409, { error: 'x' })), { connected: true })
  await assert.rejects(makeTicket('en', reply(500, {})))
  assert.deepEqual(await getStatus(reply(200, { connected: true, waiting: 2, received: 9, lang: 'fil' })), { connected: true, waiting: 2, received: 9, lang: 'fil' })
  await assert.rejects(getStatus(reply(403, {})))
  assert.deepEqual(await getLanUrls(reply(200, { port: 5000, urls: ['http://10.0.0.2:5000'] })), ['http://10.0.0.2:5000'])
  assert.deepEqual(await getLanUrls(reply(200, {})), [])
})

test('the language body of the ticket request carries the laptop language', async () => {
  let sent
  await makeTicket('fil', async (url, opts) => { sent = JSON.parse(opts.body); return new Response(JSON.stringify({ ticket: 't', pin: '1', expiresIn: 60 }), { status: 200 }) })
  assert.deepEqual(sent, { lang: 'fil' })
})

test('every new text of the Connect a phone pop-up has a Filipino line', async () => {
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../components/PhoneLinkDialog.jsx', import.meta.url), 'utf8') + readFileSync(new URL('../pages/CheckPage.jsx', import.meta.url), 'utf8')
  const texts = new Set()
  for (const m of src.matchAll(/tr\('((?:[^'\\]|\\.)*)'\)/g)) texts.add(m[1].replace(/\\'/g, "'"))
  for (const m of src.matchAll(/'((?:[^'\\]|\\.)*\{n\}(?:[^'\\]|\\.)*)'/g)) if (/photo/.test(m[1])) texts.add(m[1]) // the counted texts
  const need = ['Connect a phone', 'Phone connected', 'From phone', 'Disconnect', '{n} photo', '{n} photos', '{n} photo received', '{n} photos received', 'Address', 'Code', 'QR code', 'Making a code…']
  for (const k of need) assert.ok(texts.has(k), `not used any more: ${k}`)
  const missing = [...texts].filter((s) => FIL[s] === undefined)
  assert.deepEqual(missing, [])
})
