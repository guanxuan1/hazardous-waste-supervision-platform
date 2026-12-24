import { esc } from '../../../components/operations/ui.js'
import { runtimeModels } from '../runtime-models.js'
import '../runtime-models.css'
import { platformTable } from '../platform-table.js'
import { suggested } from '../../registry/record-fields.js'

const models = {
  key: 'models',
  title: '模型',
  editors: ['运维员'],
  statuses: ['启用', '停用', '未接入'],
  fields: [
    { key: 'name', label: '模型名称' },
    suggested('type', '类型', ({ models }) => models.map((r) => r.type)),
    { key: 'version', label: '模型版本' },
    { key: 'note', label: '用途', type: 'textarea', required: false },
  ],
}

function versionCard(m) {
  const monitor = m.monitor.length ? m.monitor : ['当前权限内暂无监控样本']
  return `<article class="runtime-model">
    <h4>${esc(m.name)}</h4>
    <code>${esc(m.version || '暂无版本信息')}</code>
    <div>${monitor.map((item) => `<p>${esc(item)}</p>`).join('')}</div>
    <details><summary>输入、输出与使用限制</summary>
      <dl>${[['输入', m.input], ['输出', m.output], ['限制', m.limit]].map(([k, v]) =>
        `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    </details>
  </article>`
}

export default function ModelsPage(context) {
  const register = platformTable(context, models, {
    note: '下方新增、编辑及启停只更新手工登记记录，不会发布或切换运行算法。',
  })
  return `<div class="stack runtime-models">
    <section aria-label="运行模型">
      <h3>运行模型 <small>只读 · 当前账号可见范围 · ${esc(context.today)}</small></h3>
      <div class="runtime-model-grid">${runtimeModels(context).map(versionCard).join('')}</div>
    </section>
    <section aria-label="手工登记"><h3>手工登记</h3>${register}</section>
  </div>`
}
