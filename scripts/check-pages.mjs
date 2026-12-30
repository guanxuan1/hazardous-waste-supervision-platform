import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const features = join(root, 'ims/src/features')
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
const json = (file) => JSON.parse(read(file))
const write = process.argv.includes('--write')
const icons = json(join(root, 'ims/src/components/icons/paths.json'))
const orders = new Set()
const routes = new Map()
const indexes = new Map()
const componentFiles = []
const rendererFiles = []
const entries = new Set()
const landings = new Map()

for (const dir of readdirSync(features, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const feature = dir.name
  const path = join(features, feature)
  const manifest = join(path, 'menu.json')
  const pages = join(path, 'pages')
  if (!existsSync(manifest) && !existsSync(pages)) continue
  assert(existsSync(pages) && existsSync(manifest), feature + ' 缺少 pages/ 或 menu.json')
  const menu = json(manifest)
  assert(Number.isInteger(menu.order) && !orders.has(menu.order), feature + ' 菜单顺序重复或未定义')
  orders.add(menu.order)
  assert(menu.title && menu.pages.length, feature + ' 缺少菜单标题或页面')
  if (feature !== 'workspace') {
    assert(Object.hasOwn(icons, menu.icon), feature + ' 菜单图标不存在')
    if (menu.portal !== false) landings.set(menu.order, menu.landing)
    assert(
      menu.pages.some(({ id }) => id === menu.landing),
      feature + ' 缺少有效的模块入口',
    )
  }
  assert(existsSync(join(root, 'frontend/public/assets', menu.banner + '.png')), feature + ' 头图不存在')
  const files = new Set(readdirSync(pages).filter((name) => /\.(?:[tj]sx?)$/.test(name)))
  // Historical controllers stay out of the D-1 page registry and the browser bundle.
  for (const id of menu.retired ?? []) {
    const name = id[0].toUpperCase() + id.slice(1) + 'Page'
    assert(files.delete(name + '.js') || files.delete(name + '.tsx'), '失效的历史页面登记 ' + id)
  }
  const lines = [
    '# ' + menu.title,
    '',
    '由 [menu.json](menu.json) 生成。修改入口后在仓库根运行 `node scripts/check-pages.mjs --write`。参阅[协作说明](../../../../CONTRIBUTING.md)。',
    '',
    '| 功能 | 本地预览 | 页面入口 |',
    '| --- | --- | --- |',
  ]
  for (const { id, title } of menu.pages) {
    assert(/^[a-z][a-zA-Z0-9]*$/.test(id) && title?.trim(), feature + ' 页面标识或标题无效')
    assert(!routes.has(id), `重复路由 #${id} (${routes.get(id)} / ${feature})`)
    routes.set(id, feature)
    const base = id[0].toUpperCase() + id.slice(1) + 'Page'
    const match = [base + '.tsx', base + '.js'].filter((file) => files.has(file))
    assert.equal(match.length, 1, feature + '/pages/' + base + ' 应有且仅有一个入口')
    const [file] = match
    files.delete(file)
    const target = file.endsWith('.tsx') ? componentFiles : rendererFiles
    // Workspace mounts the full-screen dispatch map with its own props.
    if (id !== 'dispatch') target.push({ id, path: '../features/' + feature + '/pages/' + file.replace(/\.tsx$/, '') })
    const code = read(join(pages, file))
    assert(/\bexport\s+default\b/.test(code), file + ' 缺少默认导出')
    // Only pages/ modules are route entries. Common hosts such as OperationPage are valid.
    const imports = Array.from(code.matchAll(/from\s*['"]([^'"]+)['"]/g), ([, target]) => target)
    assert(
      !imports.some((target) => /(?:^\.\/|\/pages\/)[^/]+Page(?:\.(?:js|tsx))?$/.test(target)),
      file + ' 应提取共用组件，避免依赖其他页面',
    )
    lines.push(`| ${title} | [#${id}](http://127.0.0.1:8791/ims/#${id}) | [${file}](pages/${file}) |`)
  }
  assert(!files.size, feature + ' 存在未登记的页面 ' + [...files].join(', '))
  indexes.set(join(path, 'README.md'), lines.join('\n') + '\n')
}

assert(routes.get('messages') === 'platform', '缺少业务通知入口')
assert(routes.get('workbench') === 'workspace' && !routes.has('home'), '缺少监管工作台或占用了旧首页地址')
const catalog = read(join(root, 'frontend/src/features/portal/content/catalog.ts'))
for (const [, id] of catalog.matchAll(/\broute:\s*['"]([^'"]+)['"]/g)) {
  assert(routes.has(id.split('/')[0]), '门户指向未知工作台页面 #' + id)
  entries.add(id)
}
for (const id of landings.values()) assert(entries.has(id), '门户缺少模块入口 #' + id)
const cards = Array.from(
  catalog.split('export const stages')[0].matchAll(/\broute:\s*['"]([^'"]+)['"]/g),
  (m) => m[1],
)
const ordered = [...landings].sort(([a], [b]) => a - b).map(([, page]) => page)
assert.deepEqual(cards, ordered, '门户卡片须依次对应公开展示的业务模块')
const workflow = read(join(root, 'frontend/src/features/portal/components/Workflow.tsx'))
for (const [, id] of workflow.matchAll(/<ImsLink\s+to="([^"]+)"/g)) {
  assert(routes.has(id), '门户流程指向未知工作台页面 #' + id)
  entries.add(id)
}
assert(entries.size, '未发现门户入口')
const pageImports = [...componentFiles,...rendererFiles].map(({id,path}) => "import " + id + " from '" + path + "'")
const directory = [
  '// 由 node scripts/check-pages.mjs --write 生成，仅导入已启用的页面。',
  "import type { ComponentType } from 'react'",
  "import type { View } from '../features/supervision/operations'",
  "import type { Renderer } from '../components/operations/OperationPage'",
  ...pageImports, '',
  'export const components: Record<string, ComponentType<View>> = { ' + componentFiles.map(c=>c.id).join(', ') + ' }',
  'export const controllers: Record<string, Renderer> = { ' + rendererFiles.map(c=>c.id).join(', ') + ' }', ''
]
indexes.set(join(root, 'ims/src/router/pageEntries.ts'), directory.join('\n'))
for (const [file, content] of indexes) {
  const stale = !existsSync(file) || read(file) !== content
  if (stale && write) writeFileSync(file, content)
  else assert(!stale, file + ' 页面索引未同步，请运行 node scripts/check-pages.mjs --write')
}
console.log(`已核对 ${orders.size} 组菜单、${routes.size} 个页面及 ${entries.size} 个门户目标。`)
