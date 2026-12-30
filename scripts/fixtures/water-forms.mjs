import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function verifyWaterForms(origin,cookie,plan,agreement,pickup,drafts) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch({channel:process.env.WASTE_BROWSER || 'chrome',headless:true})
  const out=process.env.WASTE_SHOTS
  const page=await browser.newPage({viewport:{width:1500,height:970},reducedMotion:'reduce'})
  const snap=async name=>{ if(out) {await mkdir(out,{recursive:true});await page.screenshot({path:join(out,name+'.png')})} }
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5500)
  const go=async kind=>{
    await page.goto(origin+'/ims/#water/'+kind)
    await page.locator('.ww-desk[data-water-kind="'+kind+'"]:visible').waitFor()
  }
  const button=name=>page.getByRole('button',{name,exact:true}).first()
  const close=async()=>{await page.keyboard.press('Escape'); await page.locator('#editor').waitFor({state:'hidden'})}
  const form=page.locator('#editor')
  try {
    await page.context().addCookies([{name:cookie.split('=')[0],value:cookie.slice(cookie.indexOf('=')+1),url:origin}])
    await page.goto(origin+'/ims/#outfall/outlet')
    await page.locator('.ww-desk[data-water-kind="outlet"]').waitFor()
    assert.equal(await button('新增处理排放').count(),0)
    await page.locator('[data-water-inbox]:visible').click()
    const drawer=page.locator('dialog.water-hub[open]')
    await drawer.locator('.wh-nav').waitFor()
    const tabs = await drawer.locator('[data-water-tab]').evaluateAll(nodes=>nodes.map(n=>n.dataset.waterTab).filter(k=>k!=='inbox'))
    await drawer.locator('.wh-close').click()
    await drawer.waitFor({state:'hidden'})
    assert.deepEqual(tabs, ['filing','agreement','annual','pickup','manifest','outlet'])
    await go('annual')
    await button('新增年度转移计划').click()
    await form.locator('[name=parent]').selectOption(plan.parent)
    assert.equal(await form.locator('[data-key=pollutants],[data-key=monthAmount]').count(),0)
    for(const [i,line] of plan.planLines.entries()) {
      const row=form.locator('.ww-annual .ww-line').nth(i)
      await row.locator('select').selectOption(line.waterType)
      await row.locator('[data-key=amount]').fill(String(line.amount))
    }
    assert.match(await form.innerText(),/135 吨/)
    await snap('01-plan')
    await form.locator('.ww-annual .ww-line').first().locator('[data-key=amount]').fill('101')
    assert.match(await form.innerText(),/超过批复量.*超过签订量/)
    await snap('07-excess')
    await page.setViewportSize({width:390,height:844})
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await snap('08-mobile')
    await page.setViewportSize({width:1500,height:970})
    await close()
    const download=async (btn,name)=>{
      const [d]=await Promise.all([page.waitForEvent('download'),btn.click()])
      if(out) await d.saveAs(join(out,name))
      return readFile(await d.path())
    }
    const xlsx=await download(button('导出 Excel'),'plans.xlsx')
    assert.equal(xlsx.toString('ascii',0,2),'PK')
    await button('更多筛选').click()
    const annual = page.locator('.ww-desk[data-water-kind="annual"]:visible')
    const selectFilter = (k, v) => annual.locator('[data-filter="'+k+'"]').selectOption(v)
    await selectFilter('status','通过审核')
    for (const key of ['from','to']) await annual.locator('[data-filter="'+key+'"]').fill(plan.date)
    assert.equal(await page.locator('[data-water-row="'+plan.id+'"]').count(),1)
    await download(button('导出 Excel'),'filtered.xlsx')
    await snap('09-filter')
    for(const [kind,id,label,file] of [['annual',plan.id,'表 1','02-annual'],['agreement',agreement,'合同','03-contract'],['manifest',pickup,'表 2','04-manifest']]){
      await go(kind)
      if(kind==='agreement') await page.locator('.ww-desk[data-water-kind="agreement"]:visible input[type=search]').fill(id)
      await page.locator('.ww-desk[data-water-kind="'+kind+'"]:visible [data-water-row="'+id+'"] .ww-number').click()
      await button('预览'+label).click()
      await page.locator('.ww-paper').waitFor()
      await snap(file)
      const doc=(await download(button('下载编号水印件'),file+'.html')).toString('utf8')
      assert.ok(doc.includes(id) && doc.includes('本地演示') && doc.includes('<aside>'))
      if(kind==='agreement') assert.equal((await download(button('下载编号水印件'),'contract-repeat.html')).toString('utf8'),doc)
      if(kind==='manifest') assert.ok(doc.includes('整车实收量') && doc.includes('本站对账量') && !doc.includes('司机电话'))
      if(kind==='annual') assert.ok(doc.includes('漂洗废水') && doc.includes('清洗废水'))
      await close()
    }
    await go('pickup')
    await button('新增收运申请').click()
    assert.equal(await form.locator('[name=phone],[name=contact],[name=declarationBasis],[name=characteristics]').count(),0)
    await form.locator('[name=parent]').selectOption(plan.id)
    await form.locator('[name=waterType]').selectOption('漂洗废水')
    assert.match(await form.innerText(),/可用 50 吨/)
    await snap('05-pickup')
    await close()
    await go('agreement')
    await button('新增转移合同').click()
    assert.equal(await form.locator('[name=contractType],[name=signedDay]').count(),0)
    await close()
    const agreements = page.locator('.ww-desk[data-water-kind="agreement"]:visible')
    await agreements.locator('input[type=search]').fill('')
    await agreements.locator('[data-filter="status"]').selectOption('草稿')
    assert.equal(await agreements.locator('[data-water-row]').count(),10)
    const total=Number((await agreements.locator('.ww-pages').innerText()).match(/共 (\d+) 条/)[1])
    assert.ok(total >= 14)
    await download(agreements.locator('.ww-excel'),'drafts.xlsx')
    console.log('合同草稿首屏 10 条，筛选命中',total,'条')
    assert.equal(await button('批量提交').count(), 0)
    for (const id of drafts) {
      await agreements.locator('input[type=search]').fill(id)
      await agreements.locator('[data-water-row="'+id+'"]').getByRole('button',{name:'提交',exact:true}).click()
      await form.waitFor()
      const [result]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/api/v1/action')), form.locator('[type=submit]').click(),
      ])
      assert.equal(result.status(),id===drafts[2]?400:200)
      if (id===drafts[2]) {
        await form.getByText(/转移合同/).last().waitFor()
        await snap('06-missing-file')
        await close()
      } else await form.waitFor({state:'hidden'})
    }
    assert.deepEqual(errors,[])
    console.log('浏览器已验证精简表单、两行计划、三种水印文书、Excel、收运选行与缺合同附件拦截')
  } catch(e) {
    await snap('failed')
    console.error('页面错误',errors,(await page.locator('body').innerText()).slice(-300))
    throw e
  } finally {await browser.close()}
}
