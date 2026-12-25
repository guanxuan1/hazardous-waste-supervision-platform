import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// The optional browser run uses the same temporary database and negative cases as the API run.
// All pages share a single browser context. Only the browser manages login cookies.
export async function openWindows(origin) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({channel: process.env.WASTE_BROWSER || 'chrome', headless:true})
  try {
    const context = await browser.newContext({viewport:{width:1440, height:946}, reducedMotion:'reduce'})
    context.setDefaultTimeout(16000)
    const launch = await context.newPage()
    const errors = []
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
    await launch.goto(origin + '/#collaboration')
    const links = launch.getByRole('list', {name:'独立登录窗口'}).getByRole('link')
    await links.first().waitFor()
    assert.equal(await links.count(), 6)
    for (const width of [1440,390]) {
      await launch.setViewportSize({width,height:width === 390 ? 844 : 946})
      const dialog = launch.locator('dialog[open]')
      assert.ok(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth + 1))
      if (process.env.WASTE_SHOTS) await dialog.screenshot({path:join(process.env.WASTE_SHOTS,'windows-'+width+'.png')})
    }
    const pages = new Map()
    for (const role of ['企业','东部分局','东部中心调度员','司机','东部中心','西部分局']) {
      const index = pages.size
      const [page] = await Promise.all([context.waitForEvent('page'), links.nth(index).click()])
      await page.locator('form input[name=account]').waitFor()
      assert.equal(new URL(page.url()).hostname, 'desk' + (index + 1) + '.localhost')
      pages.set(role, page)
    }
    const steps = {
      reply:'回复作业时间', approve:'受理派车', acceptPickup:'确认接单', arrivePickup:'确认到达',
      collect:'确认收水', receive:'确认接收',
    }
    const client = role => async (path, body, expected = 200) => {
      const page = pages.get(role)
      if (path === 'account/login' && expected === 200) {
        await page.locator('form input[name=account]').fill(body.account)
        await page.locator('form input[name=password]').fill(body.password)
        const [result] = await Promise.all([
          page.waitForResponse(response => response.url().endsWith('/api/v1/account/login')),
          page.locator('.account-primary[type=submit]').click(),
        ])
        assert.equal(result.status(), 200, role + '登录')
        await page.locator('.account-warning:visible,.moduleNav:visible').first().waitFor()
        const enter = page.getByRole('button',{name:'进入工作台'})
        if (await enter.isVisible()) await enter.click()
        await page.locator('.moduleNav').waitFor()
        return page.evaluate(async () => (await (await fetch('/api/v1/account')).json()).data)
      }
      if (path === 'action' && expected === 200 && steps[body.action] &&
          (body.action !== 'approve' || role === '东部中心调度员')) {
        return submitTask(role, body)
      }
      const {status, result} = await page.evaluate(async ({path,body}) => {
        const response = await fetch('/api/v1/' + path, body ? {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
        } : {})
        return {status:response.status, result:await response.json()}
      }, {path,body})
      assert.equal(status, expected, [role, path, body?.action, result.message].filter(Boolean).join(' · '))
      if (status === 200) assert.equal(result.code, '0')
      return result.data
    }
    const submitTask = async (role,{id, action, fields}) => {
      const label = steps[action]
      const page = pages.get(role)
      await page.bringToFront()
      await page.locator('.dw-water-pickup').click()
      const inbox = page.locator('.water-hub .water-inbox')
      await inbox.getByLabel('筛选废水单据').fill(id)
      await inbox.locator('.wi-action').filter({hasText:label}).click()
      await page.locator('.water-hub .ww-row').filter({hasText:id}).getByText(label,{exact:true}).click()
      const editor = page.locator('#editor')
      await editor.waitFor()
      for (const [key, value] of Object.entries(fields)) {
        const field = editor.locator('[name="' + key + '"]')
        if (await field.evaluate(el => el.tagName === 'SELECT')) await field.selectOption(String(value))
        else await field.fill(String(value))
      }
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/v1/action')),
        editor.locator('button[type=submit]').click(),
      ])
      const result = await response.json()
      assert.equal(response.status(), 200, label + ' · ' + result.message)
      await editor.waitFor({state:'hidden'})
      await page.getByRole('button',{name:'关闭废水业务'}).click()
      console.log(role, id, '窗口同步并提交', label)
      return result.data
    }
    const checkLogout = async () => {
      const page = pages.get('企业')
      await page.reload()
      await page.locator('form input[name=account]').waitFor()
      const driver = pages.get('司机')
      await driver.reload()
      await driver.locator('.moduleNav').waitFor()
      assert.deepEqual(errors, [])
    }
    console.log('同一浏览器打开 6 个独立窗口')
    return {client,checkLogout,close:()=>browser.close()}
  } catch (error) {
    await browser.close()
    throw error
  }
}
