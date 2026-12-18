// Read-only checks against the running local preview.
import assert from 'node:assert/strict'
const port = Number(process.env.WASTE_PORT || 8791)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid WASTE_PORT')
const base = 'http://127.0.0.1:' + port
async function get(path) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(10000) })
  assert.equal(response.status, 200, path)
  return response
}
for (const path of ['/', '/ims/']) {
  const page = await (await get(path)).text()
  const files = [...page.matchAll(/(?:src|href)="(\/(?:ims\/)?assets\/[^"]+\.(?:js|css))"/g)]
  assert.ok(files.length >= 2, path + ' missing assets')
  for (const [, url] of files) await (await get(url)).arrayBuffer()
}
for (const model of ['spine', 'chainlink', 'flower']) {
  const file = await get('/assets/active/' + model + '.raw')
  const data = await file.arrayBuffer()
  const [points, indices] = new Uint32Array(data, 0, 2)
  assert(points > 0 && data.byteLength === 8 + 4 * ((indices ? 8 : 6) * points + indices), model)
}
for (const weight of [400, 700]) {
  const font = await get('/assets/active/NB-' + weight + '.woff2')
  assert((await font.arrayBuffer()).byteLength > 0)
}
assert.ok((await (await get('/app.html')).text()).includes('/ims/'))
const health = await (await get('/api/v1/health')).json()
assert.equal(health.code, '0')
assert.equal(health.data.app, 'waste-supervision')
const state = await (await get('/api/v1/state')).json()
assert.equal(state.code, '0')
assert.ok(Number.isInteger(state.data.version))
for (const key of ['batches', 'alerts', 'companies', 'users', 'logs'])
  assert.ok(Array.isArray(state.data.data[key]))
console.log('Portal, IMS, original URL, static assets and /api/v1 OK')
