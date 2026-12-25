import qrcode from 'qrcode-generator'
import { btn, esc, fmt } from '../../components/operations/ui.js'
import { field, note } from '../shared/record-controls.js'
import './batch-index.css'
import { trustPanel } from './trust.js'

const water = (b) => b.kind === 'pickup'

function register(c, b, fields) {
  c.form(
    '登记关联单据 · ' + b.id,
    [
      ...fields.map(([key, label]) =>
        field(key, label, 'text', '', {
          required: false,
          maxlength: 100,
          placeholder: '有原单时填写，登记后不可覆盖',
        }),
      ),
      note('登记依据'),
    ],
    (values) => c.act('linkRecords', water(b) ? 'dossiers' : 'batches', b.id, values),
    '确认登记',
  )
}

function registration(c, b) {
  if (!c.can('处置员') || b.received == null) return ''
  const fields = []
  if (!b.inboundNo) fields.push(['inboundNo', '外部入库单号'])
  if (!b.settlementNo && b.receipt && (!water(b) || b.billing === '已确认')) {
    fields.push(['settlementNo', '外部结算单号'])
  }
  return fields.length ? btn('登记关联单据', () => register(c, b, fields), 'compact') : ''
}

function qrImage(number) {
  const url = new URL(location.pathname, location.origin)
  url.hash = 'traceability/' + number
  const qr = qrcode(0, 'M')
  qr.addData(url.href)
  qr.make()
  return qr.createDataURL(6, 24)
}

function entries(b) {
  return Object.entries(b.batchLinks || {})
    .map(([key, refs]) => {
      const empty = key === '异常工单' ? '暂无工单' : '待关联'
      return `<div><dt>${esc(key)}</dt><dd>${refs.length ? esc(refs.join(' · ')) : '<small>' + empty + '</small>'}</dd></div>`
    })
    .join('')
}

function readings(b) {
  const source = water(b) ? b.collected : b.handover
  const reading = (value, origin) =>
    value == null ? '待计量' : fmt(value) + ' 吨' + (origin ? ' · ' + origin : '')
  return esc(
    '收运 ' +
      reading(source, b.collectSource || b.handoverSource) +
      '　→　接收 ' +
      reading(b.received, b.receiveSource),
  )
}

export function batchIndex(c, b, expanded = false) {
  if (!b.batchNo) return ''
  const number = esc(b.batchNo)
  const image = qrImage(b.batchNo)
  const pending = b.batchPending
    ? `<small class="bi-note">${esc(b.batchPending)}待核 · 暂用 TMP 代码${water(b) && b.batchPending.includes('品类') ? '。在基础档案的废水代码中补录‘' + esc(b.waterType) + '’并启用，唯一匹配后自动更新，旧号仍可查。' : ''}</small>`
    : ''
  return trustPanel(c, b) + `<section class="batch-index">
    <div class="bi-top">
      <a class="bi-code" href="${image}" download="${number}.gif" title="下载批次二维码">
        <img alt="批次二维码" src="${image}" width="120" height="120">下载二维码
      </a>
      <div class="bi-info">
        <div class="bar"><strong>全链批次号</strong>${registration(c, b)}</div>
        <code class="bi-number">${number}</code>
        ${pending}
        <span>${readings(b)}</span>
        <small>批次号摘要 · SHA-256</small><code>${esc(b.batchHash)}</code>
      </div>
    </div>
    <details ${expanded ? 'open' : ''}>
      <summary>关联单据与证据</summary>
      <dl>${entries(b)}</dl>
      <small>预约、派车、计量${water(b) ? '' : '和入库台账'}可使用平台内部编号。外部入库单、结算单由人工登记。</small>
    </details>
  </section>`
}

export function batchNumber(r) {
  return `<span class="bi-cell">${esc(r.batchNo || r.id)}</span>`
}

export function matchesBatch(r, id) {
  return Boolean(id && (r.id === id || r.batchNo === id || r.previousBatchNos?.includes(id)))
}
