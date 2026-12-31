// Package the same local WXML, styles and page logic for both the browser and WeChat.
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const src = join(root, 'miniprogram')
const script = name => readFileSync(join(root, 'scripts', name), 'utf8')

export function driverPreview(offline = false) {
  const files = {}
  // The online window must never contain the offline sample orders, contacts or road snapshots.
  const online = /^\/(app\.(json|wxss)|pages\/platform\/index\.(js|json|wxml|wxss)|lib\/(platform|d1|desk|driver-fields|practice)\.js|assets\/[\w.-]+)$/
  for (const entry of readdirSync(src, { recursive:true, withFileTypes:true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    const name = '/' + relative(src, path).replaceAll('\\', '/')
    if (!offline && !online.test(name)) continue
    const content = readFileSync(path)
    files[name] = name.startsWith('/assets/')
      ? 'data:image/' + (name.endsWith('png') ? 'png' : 'svg+xml') + ';base64,' + content.toString('base64')
      : content.toString('utf8')
  }
  const bundle = JSON.stringify(files).replaceAll('<','\\u003c')
  return script('preview-shell.html').replace('/*PREVIEW*/', () =>
    'const files=' + bundle + '\n' + script('preview-runtime.js'))
}
