import { STORES } from '../src/db/db.js'

const indexes = Object.fromEntries(
  Object.entries(STORES).map(([store, definitions]) => [
    store,
    Object.fromEntries(definitions),
  ]),
)
const records = new Map(Object.keys(STORES).map((store) => [store, new Map()]))

function response(payload, status = 200) {
  if (status === 204) return new Response(null, { status })
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function parseBody(options) {
  return options.body ? JSON.parse(options.body) : undefined
}

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input, 'http://localhost')
  const method = options.method || 'GET'
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const store = parts[2]

  if (parts[2] === 'import' && method === 'POST') {
    const snapshot = parseBody(options)
    if (snapshot?.app !== 'katuwang' || !snapshot.data) return response({ error: 'invalid' }, 400)
    for (const [name, bucket] of records) {
      bucket.clear()
      for (const row of snapshot.data[name] || []) bucket.set(row.id, row)
    }
    return response({ status: 'ok' })
  }

  if (parts[2] === 'migrate' && method === 'POST') {
    const payload = parseBody(options)
    for (const [name, rows] of Object.entries(payload.data)) {
      if (!records.has(name)) continue
      for (const row of rows) {
        if (!records.get(name).has(row.id)) records.get(name).set(row.id, row)
      }
    }
    return response({ status: 'ok' })
  }

  const bucket = records.get(store)
  if (!bucket) return response({ error: 'not found' }, 404)
  if (parts.length === 3 && method === 'GET') return response([...bucket.values()])
  if (parts.length === 3 && method === 'DELETE') {
    bucket.clear()
    return response(undefined, 204)
  }
  if (parts[3] === 'by-index' && method === 'GET') {
    const indexName = parts[4]
    const key = indexes[store][indexName]
    if (!key) return response({ error: 'not found' }, 404)
    const value = JSON.parse(url.searchParams.get('value'))
    return response([...bucket.values()].filter((row) => row[key] === value))
  }

  const id = parts[3]
  if (method === 'GET') return bucket.has(id) ? response(bucket.get(id)) : response({}, 404)
  if (method === 'PUT') {
    const row = parseBody(options)
    if (row.id !== id) return response({ error: 'mismatched id' }, 400)
    bucket.set(id, row)
    return response(row)
  }
  if (method === 'DELETE') {
    bucket.delete(id)
    return response(undefined, 204)
  }
  return response({ error: 'not found' }, 404)
}

export function resetDatabase() {
  for (const bucket of records.values()) bucket.clear()
}

export function setLegacyIndexedDb(data) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  const stores = new Map(Object.entries(data))
  const legacyDb = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    transaction(store) {
      return {
        objectStore() {
          return {
            getAll() {
              const request = { result: stores.get(store) }
              queueMicrotask(() => request.onsuccess?.())
              return request
            },
          }
        },
      }
    },
    close() {},
  }
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    value: {
      open() {
        const request = { result: legacyDb }
        queueMicrotask(() => request.onsuccess?.())
        return request
      },
    },
  })
  return () => {
    if (original) Object.defineProperty(globalThis, 'indexedDB', original)
    else delete globalThis.indexedDB
  }
}
