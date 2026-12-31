import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
const windows = process.platform === 'win32'
const mode = process.argv[2] || 'dev'
const db = resolve(process.env.WASTE_DB || 'data/preview-dongguan.sqlite3')
const jar = 'backend/waste-bootstrap/target/waste-bootstrap.jar'
const projects = ['frontend', 'ims']
const running = new Set()
let closing = false
const origin = (port) => 'http://127.0.0.1:' + port
const ports = {
  portal: Number(process.env.WASTE_PORTAL_PORT || 5175),
  ims: Number(process.env.WASTE_IMS_PORT || 5176),
  api: Number(process.env.WASTE_API_PORT || 18091),
  preview: Number(process.env.WASTE_PORT || 8791),
}

function child(cwd, cmd, args, options = {}) {
  return spawn(cmd, args, { cwd, windowsHide: true, stdio: 'inherit', ...options })
}
async function run(cwd, cmd, args) {
  const job = windows
    ? child(cwd, 'cmd.exe', ['/d', '/c', cmd + '.cmd', ...args])
    : cmd === 'mvnw' ? child(cwd, 'sh', ['mvnw', ...args]) : child(cwd, cmd, args)
  const [exit] = await once(job, 'exit')
  if (exit !== 0) throw new Error(cwd + ' ' + cmd + ' failed (' + exit + ')')
}
async function build() {
  await import('./check-pages.mjs')
  if (mode === 'check' && existsSync('driver/tests')) await run('driver', 'npm', ['test'])
  for (const project of projects) {
    await run(project, 'npm', ['ci', '--no-audit', '--no-fund'])
    if (mode === 'check') {
      if (project === 'ims' || existsSync(join(project, 'tests'))) await run(project, 'npm', ['test'])
      else console.warn(project + ': local Vitest sources unavailable; unit tests skipped')
    }
    if (mode !== 'dev') await run(project, 'npm', ['run', 'build'])
  }
  await run('backend', 'mvnw', ['-B', '-ntp', 'clean', 'package'])
}
async function available(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port ' + port)
  const s = createServer()
  s.listen(port, '127.0.0.1')
  try {
    await once(s, 'listening')
  } catch {
    throw new Error('端口已占用或无法使用 ' + port)
  }
  await new Promise((resolve) => s.close(resolve))
}
function stop(code) {
  if (closing) return
  closing = true
  if (process.connected) process.disconnect()
  process.exitCode = code
  for (const p of running) p.kill()
}
function launch(cwd, cmd, args, env = process.env) {
  const job = child(cwd, cmd, args, { env })
  running.add(job)
  job.once('error', (error) => {
    console.error(error.message)
    stop(1)
  })
  job.once('exit', (code) => {
    running.delete(job)
    if (!closing) stop(code || 1)
  })
}
async function ready(url) {
  for (let retry = 0; retry < 120 && !closing; retry++) {
    try {
      const result = await fetch(url, { signal: AbortSignal.timeout(1500) })
      if (result.ok) {
        if (url.endsWith('/health')) {
          const json = await result.json()
          if (json.code === '0' && json.data?.app === 'waste-supervision') return
        } else {
          await result.text()
          return
        }
      }
    } catch {
      /* startup */
    }
    await delay(400)
  }
  if (!closing) throw new Error('服务启动超时 ' + url)
}
async function start(dev) {
  const { portal, ims, api, preview } = ports
  const port = dev ? api : preview
  const needed = dev ? [portal, ims, api] : [preview]
  if (new Set(needed).size !== needed.length) throw new Error('各服务需要独立端口')
  for (const number of needed) await available(number)
  if (
    !process.argv.includes('--skip-build') ||
    !existsSync(jar) ||
    (!dev && !existsSync('frontend/dist/driver/index.html')) ||
    projects.some((p) => !existsSync(join(p, dev ? 'node_modules/vite/bin/vite.js' : 'dist/index.html')))
  )
    await build()
  // In development Vite serves /driver/ from source, without a portal dist directory.
  const assets = dev
    ? ['--waste.driver=vite']
    : ['--waste.portal=' + resolve('frontend/dist'), '--waste.ims=' + resolve('ims/dist')]
  if (process.send) process.once('disconnect', () => stop(0))
  process.on('SIGINT', () => stop(0))
  process.on('SIGTERM', () => stop(0))
  const demo = !process.env.WASTE_DB && (!process.env.WASTE_SCENARIO || process.env.WASTE_SCENARIO === 'dongguan')
  const env = demo ? { ...process.env, WASTE_SCENARIO: 'dongguan' } : process.env
  launch(root, 'java', ['-jar', jar, '--server.port=' + port, '--waste.db=' + db,
    '--waste.demo-logins=' + demo, ...assets], env)
  await ready(origin(port) + '/api/v1/health')
  if (closing) return
  if (dev) {
    const env = {
      ...process.env,
      WASTE_API_ORIGIN: origin(api),
      WASTE_IMS_ORIGIN: origin(ims),
      WASTE_PORTAL_ORIGIN: origin(portal),
    }
    for (const p of ['ims', 'frontend']) {
      launch(
        p,
        process.execPath,
        ['node_modules/vite/bin/vite.js', '--port', String(p === 'ims' ? ims : portal)],
        env,
      )
    }
    await ready(origin(portal) + '/ims/')
  }
  if (!closing)
    console.log(
      '门户 ' +
        origin(dev ? portal : preview) +
        '/    工作台 ' +
        origin(dev ? portal : preview) +
        '/ims/#registry',
    )
}
try {
  if (mode === 'build' || mode === 'check') await build()
  else if (mode === 'dev' || mode === 'preview') await start(mode === 'dev')
  else throw new Error('Usage: node scripts/workspace.mjs dev|preview|build|check [--skip-build]')
} catch (error) {
  console.error(error.message)
  stop(1)
}
