import { csv, delta, esc, fmt, icon, pct } from '../../components/operations/ui.js'
import { field, note } from '../shared/record-controls.js'

export function addEvidence(b, c, collection = 'batches', fixed = '') {
  const f = c.form(
    '添加原始凭证',
    [
      fixed ? field('purpose', '附件用途', 'text', fixed, { displayOnly: true }) :
        field('purpose','附件用途','select','其他佐证',{options:['其他佐证',
        ...(c.can('企业经办人','驾驶员','处置员')&& (b.kind==='pickup'||b.plate)?['现场影像']:[]),
        ...(b.receipt&&c.can('处置员')?['处置凭证']:[])]}),
      field('attachment', '选择文件', 'file', '', {
        full: true,
        accept: '.pdf,.jpg,.jpeg,.png',
        hint: 'PDF、PNG 或 JPEG，大小不超过 1 MB。仅使用虚构演示文件。',
      }),
      ...(b.kind === 'pickup' && fixed ? [] : [note('原件类型与提交依据')]),
    ],
    async (v) => {
      const file = f.elements.attachment.files[0]
      if (file.size > 1048576) throw Error('文件超过 1 MB')
      const dataURL = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(Error('读取失败'))
        reader.readAsDataURL(file)
      })
      await c.act('upload', collection, b.id, { name: file.name, purpose:fixed || v.purpose, ...(v.note ? {note:v.note} : {}), dataURL })
    },
    '上传凭证',
  )
}

export function quantities(b) {
  return `<div class="steps">${[
    ['申报', b.amount],
    ['交接', b.handover],
    ['签收', b.received],
    ['处置', b.disposed],
  ]
    .map(
      ([k, v]) =>
        `<div class="${v == null ? 'pending' : ''}"><small>${k}</small><strong>${v == null ? '待登记' : fmt(v) + ' 吨'}</strong></div>`,
    )
    .join('')}</div>
 <small>包装件数 · ${esc(b.packages ?? '未登记')}　预计体积 · ${b.volume == null ? '未登记' : fmt(b.volume) + ' m³'}</small>
 <small>交接来源 · ${esc(b.handoverSourceSimulated ? '模拟过磅' : b.handoverSource || '未登记')}　签收来源 · ${esc(b.receiveSourceSimulated ? '模拟过磅' : b.receiveSource || '未登记')}</small>
 ${delta(b) == null ? '<small>交接或签收记录不全，暂无法校验。</small>' : `<p class="hint ${delta(b) !== 0 ? 'warning' : ''}">${icon('Scale')}交接量 − 签收量 = ${fmt(delta(b))} 吨　绝对偏差率 ${pct(b)}</p>`}`
}

export function attachments(b) {
  return (b.files || [])
    .map(
      (f) =>
        `<a class="file" download href="/api/v1/file/${encodeURIComponent(f.id)}">${icon('FileDown')}<span>${esc(f.purpose||'历史附件')} · ${esc(f.name)}　${esc(f.note)}<small>${esc(f.time)}　SHA-256　${esc(f.sha256)}</small></span></a>`,
    )
    .join('')
}

export function exportEvidence(b) {
  const identity = [b.batchNo, b.id]
  csv(b.batchNo || b.id, [
    ['全链批次号', '申报单号', '操作', '时间', '岗位', '记录'],
    [...identity, '批次号 SHA-256', '', '', b.batchHash],
    ...(b.trust?.layers || []).flatMap((l) => [
      [...identity, l.name, '', '', l.status + ' · 已核验 ' + l.passed + '/' + l.total + ' 项'],
      ...l.items.map((i) => [...identity, l.name + ' · ' + i.name, '', '', i.status + ' · ' + i.detail]),
    ]),
    ...Object.entries(b.batchLinks || {}).map(([key, refs]) => [...identity, key, '', '', refs.join(' · ')]),
    ...(b.events || []).map((r) => [...identity, r.action, r.time, r.role, r.note]),
    ...(b.files || []).map((r) => [...identity, '附件', r.time, r.role, r.name + ' ' + r.sha256]),
  ])
}
