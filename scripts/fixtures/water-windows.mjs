import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// The optional browser run uses the same temporary database and negative cases as the API run.
// The four workspaces share a browser context. A separate context tests a second disposal employee.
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
      ['处置企业端', '东部中心', 'demo05'],
      ['环境分局端', '东部分局', 'demo02'],
      ['产业中心端', '产业中心', 'demo08'],
    ]
    assert.equal(await links.count(), desks.length)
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
      await page.waitForFunction(() => document.querySelector('form input[name=password]')?.value)
      assert.equal(new URL(page.url()).hostname, 'desk' + (index + 1) + '.localhost')
      assert.equal(await page.locator('form input[name=account]').inputValue(), id)
      assert.ok(await page.locator('form input[name=password]').inputValue() === '123456' + id.slice(-2), name + '自动填密')
      pages.set(role, page)
    }
    // A dispatcher employed by the signing company has separate permissions from its owner.
    const employee = await (await newContext()).newPage()
    await employee.goto(origin + '/#login')
    pages.set('东部中心调度员', employee)
    const steps = {
      reply:'回复作业时间', approve:'受理派车', receive:'确认接收',
      waterReceipt:'登记处理回执', reconcile:'发起对账', settle:'确认对账',
    }
    const client = role => async (path, body, expected = 200) => {
      const page = pages.get(role)
      if (path === 'account/login' && expected === 200) {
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
      if (role === '企业') await page.getByRole('button',{name:'我的废水台账',exact:true}).click()
      else await page.locator('.dw-water-pickup').click()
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
      const center = pages.get('产业中心')
      await center.reload()
      await center.locator('.moduleNav').waitFor()
      assert.equal((await client('产业中心')('account')).user.account, 'demo08')
      assert.deepEqual(errors, [])
    }
    assert.equal((await client('产业中心')('account/login', {account:'demo08'})).user.account, 'demo08')
    console.log('四端窗口名称、顺序及自动填充通过，产业中心独立登录')
    return {client,checkLogout,close:()=>browser.close()}
  } catch (error) {
    await browser.close()
    throw error
  }
}
