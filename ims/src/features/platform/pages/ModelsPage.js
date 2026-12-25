import { esc } from '../../../components/operations/ui.js'
import { runtimeModels } from '../runtime-models.js'
import '../runtime-models.css'
import { models } from '../resources.js'
import { registerRuntime, registrationTable } from '../model-register.js'

function versionCard(c, m) {
  const monitor = m.monitor.length ? m.monitor : ['当前权限内暂无监控样本']
  const reviewed = c.data.models.find((r) =>
    r.name === m.name && r.version === m.version && r.status === '已复核')
  return `<article class="runtime-model">
    <h4>${esc(m.name)}</h4>
    <code>${esc(m.version || '暂无版本信息')}</code>
    <div>${monitor.map((item) => `<p>${esc(item)}</p>`).join('')}</div>
    <details><summary>查看模型卡与适用边界</summary>
      <dl>${models.fields.filter((f) => !['name', 'version'].includes(f.key)).map(({ label, key }) =>
        `<dt>${label}</dt><dd>${esc(m[key])}</dd>`).join('')}
        <dt>复核人</dt><dd>${esc(reviewed?.reviewer || '当前范围无本版复核记录')}</dd>
      </dl>
      ${registerRuntime(c, m)}
    </details>
  </article>`
}

export default function ModelsPage(context) {
  const registry = context.can('运维员', '复核员')
    ? `<section aria-label="模型注册表">
        <p class="hint">运维员提交模型卡，另一账号复核。修订需登记新版本，保留原记录。登记和退役均不切换运行算法。</p>
        ${registrationTable(context)}
      </section>`
    : ''
  return `<div class="stack runtime-models">
    <section aria-label="运行模型">
      <h3>运行模型 <small>只读 · 当前账号可见范围 · ${esc(context.today)}</small></h3>
      <p class="hint"><strong>AI提示，仅供复核</strong>　由复核员核对证据并记录依据与结论，系统不会自动作出执法决定。</p>
      <div class="runtime-model-grid">${runtimeModels(context).map((m) => versionCard(context, m)).join('')}</div>
    </section>
    ${registry}
  </div>`
}
