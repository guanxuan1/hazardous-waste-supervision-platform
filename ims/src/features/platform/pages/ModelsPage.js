import { esc } from '../../../components/operations/ui.js'
import { runtimeModels } from '../runtime-models.js'
import '../runtime-models.css'
import { registrationTable, registerRuntime } from '../model-register.js'
import { models } from '../resources.js'

function versionCard(m,context) {
  const monitor = m.monitor.length ? m.monitor : ['当前权限内暂无监控样本']
  return `<article class="runtime-model">
    <h4>${esc(m.name)}</h4>
    <code>${esc(m.version || '暂无版本信息')}</code>
    <div>${monitor.map((item) => `<p>${esc(item)}</p>`).join('')}</div>
    ${registerRuntime(context,m)}
    <details><summary>查看模型卡与适用边界</summary>
      <dl>${models.fields.filter((f) => !['name', 'version'].includes(f.key)).map(({ label, key }) =>
        `<dt>${label}</dt><dd>${esc(m[key])}</dd>`).join('')}
      </dl>
    </details>
  </article>`
}

export default function ModelsPage(context) {
  return `<div class="stack runtime-models">
    <section aria-label="运行模型">
      <h3>运行模型 <small>登记版本不自动切换运行规则 · 当前账号可见范围 · ${esc(context.today)}</small></h3>
      <div class="runtime-model-grid">${runtimeModels(context).map(m=>versionCard(m,context)).join('')}</div>
    </section>
    ${context.can('运维员','复核员') ? registrationTable(context) : ''}
  </div>`
}
