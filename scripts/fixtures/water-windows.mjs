import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// The optional browser run uses the same temporary database and negative cases as the API run.
// Five windows share one browser context. Some driver edge cases use a separate API session.
export async function openWindows(origin) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({channel: process.env.WASTE_BROWSER || 'chrome', headless:true})
  try {
    const errors = []
    const newContext = async () => {
      const context = await browser.newContext({viewport:{width:1440, height:946}, reducedMotion:'reduce'})
      context.setDefaultTimeout(16000)
      context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
      return context
    }
    const context = await newContext()
    const launch = await context.newPage()
    await launch.goto(origin + '/#collaboration')
    const links = launch.getByRole('list', {name:'独立登录窗口'}).getByRole('link')
    await links.first().waitFor()
    const desks = [
      ['产废企业端', '企业', 'demo01'],
      ['处置企业端', '接收中心', 'demo05'],
      ['环境局端', '环境局', 'demo02'],
      ['产业中心端', '产业中心', 'demo03'],
    ]
    assert.equal(await links.count(), desks.length + 1)
    const mobile = links.nth(desks.length)
    assert.equal(await mobile.getAttribute('aria-label'), '打开司机移动端窗口')
    const [driver] = await Promise.all([context.waitForEvent('page'), mobile.click()])
    await driver.waitForURL('**/driver/')
    await driver.locator('.platform .identity').waitFor()
    const driverLogin = () => driver.evaluate(async () => (await (await fetch('/api/v1/account')).json()).data.user.account)
    assert.equal(await driverLogin(), 'demo04')
    for (const width of [1440,320,390]) {
      await launch.setViewportSize({width,height:width < 400 ? 844 : 946})
      const dialog = launch.locator('dialog[open]')
      assert.ok(await dialog.evaluate(el=>el.scrollWidth <= el.clientWidth + 1))
      if (process.env.WASTE_SHOTS) await dialog.screenshot({path:join(process.env.WASTE_SHOTS,'windows-'+width+'.png')})
      await launch.keyboard.press('Escape')
      await dialog.getByRole('button', {name:'多端协作'}).press('Enter')
      await links.first().waitFor()
    }
    const pages = new Map()
    for (const [index, [name, role, id]] of desks.entries()) {
      const link = links.nth(index)
      assert.equal(await link.getAttribute('aria-label'), '打开' + name + '窗口')
      const [page] = await Promise.all([context.waitForEvent('page'), link.click()])
      await page.locator('.moduleNav .nav-link[aria-current]').waitFor()
      assert.equal(await page.locator('.driver-nav, .section-bar nav').count(), 0)
      assert.equal(new URL(page.url()).hostname, 'desk' + (index + 1) + '.localhost')
      const profile = await page.evaluate(async () => (await (await fetch('/api/v1/account')).json()).data)
      assert.equal(profile.user.account, id, name + '一键登录')
      pages.set(role, page)
    }
    const steps = {
      dispatchPickup:'确认派车', confirmHandover:'认可实测量', receive:'确认整车接收',
      startProcessing:'开始处理', waterReceipt:'登记处理结果', reconcile:'发起对账', settle:'确认对账',
    }
    const client = role => async (path, body, expected = 200) => {
      const page = pages.get(role)
      if (path === 'account/login' && expected === 200) {
        const profile = await page.evaluate(async () => (await (await fetch('/api/v1/account')).json()).data)
        if (profile.user?.account === body.account) return profile
        if (profile.user) await client(role)('account/logout', {})
        await page.goto(new URL('/#login', page.url()).href)
        const account = page.locator('form input[name=account]')
        if (await account.inputValue() !== body.account) {
          await account.fill(body.account)
          await page.locator('form input[name=password]').fill(body.password)
        }
        const [result] = await Promise.all([
          page.waitForResponse(response => response.url().endsWith('/api/v1/account/login')),
          page.locator('.account-primary[type=submit]').click(),
        ])
        assert.equal(result.status(), 200, role + '登录')
        await page.locator('.account-warning:visible,.moduleNav .nav-link[aria-current]').first().waitFor()
        const enter = page.getByRole('button',{name:'进入工作台'})
        if (await enter.isVisible()) await enter.click()
        await page.locator('.moduleNav .nav-link[aria-current]').waitFor()
        return page.evaluate(async () => (await (await fetch('/api/v1/account')).json()).data)
      }
      if (path === 'action' && expected === 200) {
        if (steps[body.action]) return submitTask(role,body,steps[body.action])
        if (body.action==='approve' && role==='接收中心') {
          const order=(await client(role)('state')).data.dossiers.find(r=>r.id===body.id)
          if (order?.kind==='pickup') return submitTask(role,body,'受理收运')
        }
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
    const submitTask = async (role,{id, fields},label) => {
      const page = pages.get(role)
      await page.bringToFront()
      if (role === '产业中心') {
        await page.locator('.top .actor').click()
        await page.locator('.top .nav-popup a[href="#workbench"]').click()
      } else if (role === '环境局') {
        await page.locator('.moduleNav .nav-link').filter({hasText:'业务审批'}).click()
        await page.locator('.moduleNav .nav-popup a[href="#workbench"]').click()
      } else {
        await page.locator('.moduleNav .nav-link[href="#workbench"]').click()
      }
      await page.locator('.fleet-shell:visible [data-water-action="inbox"]').click()
      const inbox = page.locator('.water-hub .water-inbox')
      await inbox.getByLabel('筛选废水单据').fill(id)
      await inbox.locator('.wi-action').filter({hasText:label}).click()
      const detail = page.locator('.water-hub .ww-row, .water-hub .gov.ledger').filter({hasText:id})
      await detail.getByRole('button',{name:label,exact:true}).click()
      const editor = page.locator('#editor')
      await editor.waitFor()
      for (const [key, value] of Object.entries(fields)) {
        const field = editor.locator('[name="' + key + '"]')
        if (await field.evaluate(el => el.tagName === 'SELECT')) await field.selectOption(String(value))
        else await field.fill(String(value))
      }
      const [response] = await Promise.all([
        page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/api/v1/action')),
        editor.locator('button[type=submit]').click({timeout:4000}),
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
      const center = pages.get('产业中心')
      await center.reload()
      await center.locator('.moduleNav .nav-link').filter({hasText:'收运调度'}).waitFor()
      assert.equal((await client('产业中心')('account')).user.account, 'demo03')
      assert.equal(await driverLogin(), 'demo04')
      assert.deepEqual(errors, [])
    }
    // This scenario registers a different producer and uses the disposal company's owner.
    for (const role of ['企业','接收中心']) {
      await client(role)('account/logout', {})
      const page = pages.get(role)
      await page.goto(new URL('/#login', page.url()).href)
      await page.locator('form input[name=account]').waitFor()
    }
    console.log('五端窗口名称、顺序及一键登录通过，产业中心直接登录调度岗')
    return {client,checkLogout,close:()=>browser.close()}
  } catch (error) {
    await browser.close()
    throw error
  }
}
