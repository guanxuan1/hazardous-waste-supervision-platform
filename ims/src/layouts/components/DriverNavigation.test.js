import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { identify } from '../../router/navigation'
import { DriverManifestViews, DriverNavigation } from './DriverNavigation'

function navigation(path, role = '驾驶员') {
  const [page, search] = path.split('?')
  const context = {
    ...identify(page, search ? '?' + search : ''),
    role,
    current: { role },
    data: { dossiers: [{ id: 'YW-001', kind: 'pickup' }] },
  }
  const render = component => renderToStaticMarkup(createElement(component, { context }))
  return { bottom: render(DriverNavigation), views: render(DriverManifestViews) }
}

it.each([
  ['workbench', 'workbench'],
  ['water/pickup', 'water/pickup'],
  ['outfall/YW-001', 'water/pickup'],
  ['water/manifest', 'water/manifest'],
  ['traceability/YW-001?view=list', 'water/manifest'],
  ['governance/YW-001', 'water/manifest'],
  ['messages', 'messages'],
])('驾驶员从 %s 打开时只选中一个底部入口', (path, current) => {
  const { bottom, views } = navigation(path)
  expect([...bottom.matchAll(/href="#([^"]+)"/g)].map(match => match[1]))
    .toEqual(['workbench', 'water/pickup', 'water/manifest', 'messages'])
  expect(bottom.match(/aria-current=/g)).toHaveLength(1)
  expect(bottom).toContain('href="#' + current + '" aria-current="location"')
  if (path.startsWith('traceability')) {
    expect(views).toContain('href="#water/manifest"')
    expect(views).toContain('返回收水联单')
  } else if (current === 'water/manifest') {
    expect(views).toContain('href="#water/manifest" aria-current="page"')
    expect(views).toContain('溯源球')
    expect(views).toContain('联单列表')
  } else expect(views).toBe('')
})

it('独立司机窗口从溯源球返回移动端对应页签', () => {
  vi.stubGlobal('location', { hostname: 'driver.localhost' })
  try {
    const { bottom, views } = navigation('traceability/YW-001')
    expect(bottom).toContain('href="/driver/"')
    expect(bottom).toContain('href="/driver/#water/pickup"')
    expect(bottom).toContain('href="/driver/#water/manifest" aria-current="location"')
    expect(bottom).toContain('href="/driver/#messages"')
    expect(views).toContain('href="/driver/#water/manifest"')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('其他岗位不显示司机导航', () => {
  expect(navigation('water/manifest', '企业经办人')).toEqual({ bottom: '', views: '' })
})
