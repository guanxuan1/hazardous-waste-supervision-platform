import { btn, delta, kv } from '../../../components/operations/ui.js'
import { attachments, exportEvidence } from '../../traceability/batch-evidence.js'
import { batchIndex } from '../../traceability/batch-index.js'
import { info, tons } from '../components/shared.js'

export function openReceipt(row, c) {
  const record = row.events.findLast((e) => e.action.includes('签收'))
  const files = row.files.filter((f) => /签收|回单|磅单/.test(f.name + ' ' + f.note))
  const difference = delta(row)
  const summary = kv([
    ['接收单位', row.destination],
    ['签收时间', record?.time],
    ['车牌 · 司机', row.plate + ' · ' + row.driver],
    ['电子联单', row.manifest],
    ['交接净重', tons(row.handover)],
    ['实收量', tons(row.received)],
    ['差异（交接 − 实收）', tons(difference)],
    ['签收岗位', record?.role],
    ['签收记录', record?.note],
    ['处置回执号', row.receipt],
  ])
  c.modal(
    '签收回单 · ' + row.id,
    batchIndex(c, row) +
      summary +
      (attachments({ ...row, files }) || info('暂无签收附件，此处展示系统登记的签收记录。')) +
      `<div class="bar">${btn('批次详情', () => c.detail(row.id))}${btn('导出记录', () => exportEvidence(row), 'primary')}</div>`,
  )
}
