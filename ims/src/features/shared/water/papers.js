import { btn, esc, saveBlob } from '../../../components/operations/ui.js'
import { field } from '../record-controls.js'
import { waterRecord } from '../jurisdiction'

const titles = { annual: '表 1　零散工业废水年度计划转移申报表', pickup: '表 2　零散工业废水转移联单', agreement: '零散工业废水转移合同' }
const table = pairs => '<table>' + pairs.map(([key,val]) => '<tr><th>' + esc(key) + '</th><td>' +
  esc(val == null || val === '' ? '—' : String(val)) + '</td></tr>').join('') + '</table>'
const yes = v => v == null ? '待核' : v ? '是' : '否'
const join = (...args) => args.filter(v => v !== '' && v != null).join(' · ')

export function publishTemplate(c) {
  const center = c.data.companies.find(r => r.name === c.actorCompany)
  const old = center?.waterTemplate
  c.form('发布本单位合同模板', [
    field('templateTitle','模板名称','text',old?.title || titles.agreement),
    field('effectiveDay','生效日期','date',c.today,{max:c.today}),
    field('terms','合同条款（最多 2000 字）','textarea',old?.terms || '',{full:true,maxlength:2000}),
  ], v => c.act('publishWaterTemplate','dossiers','',{ ...v,company:c.actorCompany }), '发布新版本')
}

export function bindTemplate(c,editor) {
  const select = editor.elements.destination
  const hint = document.createElement('small')
  select.after(hint)
  const refresh = () => {
    const template = c.data.companies.find(r => r.name === select.value)?.waterTemplate
    hint.textContent = !select.value ? '选择后匹配合同模板' : template
      ? join(template.title,template.version,template.terms) : '暂无中心模板，使用通用格式并附签署原件'
    select.dataset.version = template?.version || ''
  }
  select.onchange = refresh
  refresh()
}

function lines(r) {
  const annual = r.kind === 'annual'
  const rows = annual ? r.planLines || [r] : r.items?.length ? r.items : [r]
  return rows.map((l,i) => table([
    ['明细 ' + (i+1) + ' · 废水类别',l.waterType],['批复年水量（吨）',l.limit],
    ['签订年水量（吨）',l.contractAmount == null ? null : Number(l.contractAmount).toFixed(4)],
    ...(annual ? [['年度计划转移量（吨）',l.amount],
      ['是否超过批复量',yes(l.limit == null || l.amount == null ? null : l.amount > l.limit)],
      ['是否超过签订量',yes(l.contractAmount == null || l.amount == null ? null : l.amount > l.contractAmount)]] : []),
  ])).join('')
}

export function paperBody(r, records) {
  const find = id => records.find(p => p.id === id)
  const plan = r.kind === 'pickup' ? find(r.parent) : r
  const contract = r.kind === 'agreement' ? r : find(r.agreementId || plan?.parent)
  const profile = find(r.profileId || contract?.profileId)
  const id = r.paperNo || '未签发 · ' + r.id
  const base = table([
    ['编号 / 版本',join(id,r.paperNo && ('V' + (r.paperVersion || 1)))],
    ['产废企业',r.company],['单位地址',profile?.address],
    ['处置企业 / 拟转移去向',r.destination],
    ['关联合同',join(contract?.reference,contract?.id || r.agreementId)],
    ['提交时间 / 签发时间',join(r.submittedAt,r.issuedAt)],
  ])
  const content = r.kind === 'pickup' ? table([
    ['关联计划',r.parent],['废水类别',r.waterType],['收运站点',r.station],
    ['预约日期 / 申请量（吨）',join(r.day,r.slot,r.amount)],
    ['车次 / 站序',join(r.tripNo,r.stopIndex)],['车牌 / 驾驶员',join(r.plate,r.driver)],
    [r.collected == null ? '核验日期 / 本站实测量（吨）' : '收运日期 / 本站实测量（吨）',
      join(r.collectDay || r.verifiedDay,r.collected ?? r.verifiedAmount)],['现场计量来源',r.collectSource || r.verifiedSource],
    ['现场偏差（吨） / 原因',join(r.siteDifference,r.differenceReason)],
    ['企业经办人 / 核量意见',join(r.handoverAgent,r.handoverDecision,r.handoverBasis,r.handoverAt)],
    ['接收编号 / 接收日期',join(r.receiveId,r.receiveDay)],['整车实收量（吨）',r.received],
    ['处理回执 / 处理日期',join(r.receipt,r.disposeDay)],['整车处理量（吨）',r.disposed],
    ['排放情况 / 处理去向',join(r.discharge,r.destinationAfter)],['本站对账量（吨）',r.billingAmount],
  ]) : r.kind === 'annual' ? table([
    ['计划年度',r.year],
    ['年度合计（吨）',r.amount],
  ]) + lines(r) + '<p>企业应确保本申报表填写的内容完整、真实、准确。</p>' :
    table([['模板名称 / 版本',join(r.contractTemplate?.title || '通用格式',r.contractTemplate?.version)],
      ['合同期限',join(r.start,r.expiry)],
      ['条款',r.contractTemplate?.terms || '详见双方签署的原件'],['超量说明',r.explanation]]) + lines(r)
  return '<div class="ww-paper"><h2>' + esc(titles[r.kind]) + '</h2>' + base + content +
    '<p>' + esc(join(r.filingOffice,r.filingReceipt,r.filedAt)) + '</p><small>本地演示 · 仅供业务核对，签章以归档原件为准</small></div>'
}

const style = 'body{font:15px/1.5 "Microsoft YaHei",sans-serif;color:#183b39;margin:2em auto;max-width:840px;padding:0 18px}' +
  'h2{text-align:center}table{border-collapse:collapse;margin:12px 0;width:100%;table-layout:fixed}td,th{padding:6px 12px;border:1px solid #86a09c;text-align:left;overflow-wrap:anywhere;white-space:pre-wrap}th{width:30%}tr{break-inside:avoid}' +
  'aside{position:fixed;top:45%;left:5%;right:5%;text-align:center;transform:rotate(-25deg);font-size:4vw;color:rgba(0,90,80,.13);pointer-events:none}@media print{aside{font-size:24pt}body{margin:0;font-size:11pt}}'

export function paperControls(c, r, back) {
  if (!Object.hasOwn(titles,r.kind) || c.role === '驾驶员') return ''
  const title = r.kind === 'annual' ? '表 1' : r.kind === 'pickup' ? '表 2' : '合同'
  const open = (version) => {
    const body = paperBody(waterRecord(c, version), c.data.dossiers)
    const save = () => {
      const name = version.paperNo + '-V' + (version.paperVersion || 1)
      saveBlob(name + '.html','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>' +
        esc(name) + '</title><style>' + style + '</style><body><aside>' + esc(name) + '</aside>' + body + '</body></html>', 'text/html;charset=utf-8')
    }
    c.modal(title + ' · ' + (version.paperNo || '预览未签发'),'<div class="flex">' + btn('返回详情',back) +
      (version.paperNo ? btn('下载编号水印件', save, 'primary') : '') + '</div>' + body)
  }
  const retry = r.kind !== 'annual' && r.paperNo && !r.filingReceipt && c.can('企业经办人','处置员')
    ? btn('重试平台内备案', () => c.act('retryWaterFiling','dossiers',r.id,{}), 'compact') : ''
  const versions = (r.paperHistory || []).map(p =>
    btn('V' + p.paperVersion + ' · ' + esc(p.status), () => open(p),'compact ghost')).join('')
  return retry + btn('预览' + title, () => open(r)) +
    (versions ? '<details class="ww-version"><summary>历史版本</summary>' + versions + '</details>' : '')
}
