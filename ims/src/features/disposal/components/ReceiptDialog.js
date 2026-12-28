import { btn, esc, icon, kv, saveBlob } from '../../../components/operations/ui.js'
import { systemName } from '../../../../../frontend/src/components/brand'
import { info, jump, tons } from '../../logistics/components/shared.js'
import { batchIndex } from '../../traceability/batch-index.js'

export function receipt(r, c) {
  const t = r.events?.findLast((e) => /处置/.test(e.action))
  const items = [
    ['产废企业', r.company],
    ['产废点', r.site],
    ['申报单号', r.id],
    ['联单编号', r.manifest || '暂未关联'],
    ['车辆', r.plate],
    ['接收处置单位', r.destination],
    ['签收净重', tons(r.received)],
    ['处置净重', tons(r.disposed)],
    ['处置方式', r.method],
    ['处置时间', t?.time],
  ]
  const printout = [
    systemName + '　处置回执登记摘要',
    '回执编号　' + r.receipt,
    '全链批次号　' + r.batchNo,
    '批次号 SHA-256　' + r.batchHash,
    ...Object.entries(r.batchLinks || {}).map(([key, refs]) => key + '　' + refs.join(' · ')),
    ...items.map((pair) => pair.join('　')),
    '演示数据，仅供核对，原始凭证须向签发方核验。',
  ].join('\r\n')
  c.modal(
    '处置凭证登记',
    `<div class="lg-ticket">${icon('FileCheck2', 32)}<div>回执编号<b>${esc(r.receipt)}</b></div></div>` +
      batchIndex(c, r) +
      kv(items) +
      info('此页为回执登记摘要，原始凭证须向签发方核验。') +
      `<div class="bar">${jump('反查源头', 'traceability', r.batchNo || r.id)}${btn('原始凭证（' + (r.files?.length || 0) + '）', () => c.detail(r.id), 'ghost compact')}${btn(icon('Download', 16) + '下载摘要', () => saveBlob('处置登记-' + r.id + '.txt', '\ufeff' + printout), 'primary')}</div>`,
  )
}
