// Starts an isolated SQLite demo. No credentials, alert records or files from the user's database are used.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

export async function withReviewSession(run) {
  const dir = await mkdtemp(join(tmpdir(), 'waste-review-'))
  const server = spawn('java', [
    '-jar', 'backend/waste-bootstrap/target/waste-bootstrap.jar', '--server.port=0',
    '--waste.portal=' + join(process.cwd(), 'frontend', 'dist'),
    '--waste.ims=' + join(process.cwd(), 'ims', 'dist'),
    '--waste.initial-dir=' + dir, '--waste.db=' + join(dir, 'demo.sqlite3'),
  ], { windowsHide: true, env: { ...process.env, WASTE_SCENARIO: 'park' } })
  let logs = ''
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => { logs += chunk })
  try {
    for (let i = 0; i < 300 && !logs.includes('Started WasteApplication') && server.exitCode == null; i++)
      await wait(100)
    const port = logs.match(/Tomcat started on port (\d+)/)?.[1]
    assert.ok(port, logs)
    const base = 'http://127.0.0.1:' + port + '/api/v1/'
    const file = (await readdir(dir)).find((n) => n.startsWith('platform-') && n.endsWith('.txt'))
    const accounts = new Map((await readFile(join(dir, file), 'utf8')).trim().split('\n').slice(4).map((l) => l.split('\t')))
    const sessions = new Map()
    const login = async (account) => {
      const res = await fetch(base + 'account/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account, password: accounts.get(account) }),
      })
      assert.equal(res.status, 200, account + ' login')
      sessions.set(account, res.headers.get('set-cookie').split(';')[0])
    }
    for (let i = 0; i < 9; i++) await login('demo0' + i)
    const anonymous = await fetch(base + 'state')
    assert.equal(anonymous.status, 401)
    assert.equal((await anonymous.json()).data, null)
    const read = async (actor) => {
      assert.ok(sessions.has(actor), 'Missing login for ' + actor)
      const r = await fetch(base + 'state', { headers: { Cookie: sessions.get(actor) } })
      assert.equal(r.status, 200)
      return (await r.json()).data
    }
    const request = async (actor, body, expected = 200) => {
      const r = await fetch(base + 'action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(actor ? { Cookie: sessions.get(actor) } : {}) },
        body: JSON.stringify(body),
      })
      const result = await r.json()
      assert.equal(r.status, expected, body.action + ' ' + result.message)
      assert.equal(result.code === '0', expected === 200)
      return result.data
    }
    return await run({ read, request, base, sessions, login })
  } finally {
    if (server.exitCode == null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}
