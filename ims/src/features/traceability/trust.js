import { btn, esc } from '../../components/operations/ui.js'
import './trust.css'

const indicator = (value) => `<b data-trust="${esc(value)}">${esc(value)}</b>`

export function trustCell(b) {
  if (!b.trust) return '暂无校验结果'
  return `<div class="trust-cell">${b.trust.layers
    .map((l) => `<span>${esc(l.name.slice(0, 2))} ${indicator(l.status)}</span>`)
    .join('')}</div>`
}

function layerPanel(layer, active) {
  const { name, status, passed, total, items } = layer
  return `<details data-layer="${esc(name)}" ${active ? 'open' : ''}>
    <summary><span>${esc(name)}</span>${indicator(status)}
      <small>已核验 ${esc(passed)} / ${esc(total)} 项</small></summary>
    ${items.map((item) => `<div class="trust-item"><span>${esc(item.name)}</span>${indicator(item.status)}
      <span>${esc(item.detail)}</span></div>`).join('')}
  </details>`
}

export function trustPanel(c, b) {
  if (!b.trust) return ''
  const { layers, status } = b.trust
  const issues = c.data.alerts.filter((a) => b.batchLinks?.['异常工单']?.includes(a.id))
  const active = layers.find((l) => l.status === status)
  return `<section class="trust-panel">
    <div class="bar"><strong>三层可信校验</strong>${indicator(status)}</div>
    <small>按当前可见证据统计，各层适用项全部核验后才通过。未接入的服务单独标注。</small>
    ${issues.map((a) => `<div class="trust-issue${a.status === '已办结' ? ' resolved' : ''}">${btn(esc(a.id + ' · ' + a.status), () => c.alert(a), 'compact')}
      <span>${esc([a.type, a.level, a.reason].filter(Boolean).join(' · '))}</span></div>`).join('')}
    ${layers.map((l) => layerPanel(l, l === active)).join('')}
  </section>`
}
