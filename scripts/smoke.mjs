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
const page = await (await get('/')).text()
const files = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)]
assert.ok(files.length >= 2, 'Portal missing assets')
for (const [, url] of files) await (await get(url)).arrayBuffer()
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
for (const path of ['/ims', '/ims/', '/ims/index.html', '/app.html']) {
  const res = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
  assert.equal(res.status, 302, path)
  assert.equal(new URL(res.headers.get('location'), base).href, base + '/#login', path)
  assert.match(res.headers.get('cache-control') ?? '', /no-store/, path)
}
const health = await (await get('/api/v1/health')).json()
assert.equal(health.code, '0')
assert.equal(health.data.app, 'waste-supervision')
const profile = await (await get('/api/v1/account')).json()
assert.equal(profile.data.user, null)
for (const path of ['state', 'trace', 'models/dispatch', 'models/forecast', 'file/unknown', 'account/registrations']) {
  const res = await fetch(base + '/api/v1/' + path, { signal: AbortSignal.timeout(10000) })
  assert.equal(res.status, 401, path)
  assert.match(res.headers.get('cache-control') ?? '', /no-store/, path)
  assert.equal((await res.json()).data, null, path)
}
console.log('Portal and assets OK. 4 anonymous page requests redirected, 6 business queries denied.')
