import { btn, esc, fmt, kv } from '../../../components/operations/ui.js'
import { info, tons } from '../components/shared.js'
import { vehicleLoad } from '../components/VehicleLoad.js'
import { vehiclePlans } from '../domain/vehiclePlans.js'
import { routePlan } from '../domain/routePlan.js'
import '../styles/vehicle-load.css'

function candidate(batch, option, recommended, choose) {
  const { v, busy, remain } = option
  const label = recommended ? '推荐车辆' : '可选车辆'
  const companion = busy.length
    ? '可与 ' + esc(busy.map((b) => b.id).join('、')) + ' 拼车'
    : '派车前可用 ' + tons(remain)
  return `<article class="lg-candidate${recommended ? ' lg-recommended' : ''}">
    ${vehicleLoad(batch, v, busy, label)}
    <div class="lg-candidate-actions">
      <div>
        <span>${companion}</span>
        <details><summary>准运代码</summary>${esc(v.codes || '未登记')}</details>
      </div>
      ${btn(recommended ? '选用推荐' : '选择', () => choose(option), recommended ? 'primary' : '')}
    </div>
  </article>`
}

function conflicts(blocked, canAssign) {
  if (!blocked.length) return ''
  const reasons = blocked.map(
    ({ v, remain, problems }) =>
      `<li>
      <div><b>${esc(v.plate)}</b> · ${esc(v.driver || '未分配')}
        <small>可用 ${fmt(remain)} / ${tons(v.capacity)} · ${esc(v.codes || '未登记准运代码')}</small>
      </div>
      <span>${esc(problems.join(' · '))}</span>
    </li>`,
  )
  return `<details class="lg-conflicts"${canAssign ? '' : ' open'}>
    <summary>不可派 ${blocked.length} 辆 · 冲突原因</summary>
    <ul>${reasons.join('')}</ul>
  </details>`
}

export function offerAssignment(r, c, reassign = false) {
  if (!c.can('调度员')) return c.toast('请由调度员办理')
  const options = vehiclePlans(r, c).filter((o) => !reassign || o.v.plate !== r.plate)
  const label = reassign ? '改派' : '派车'
  const first = options.find((o) => !o.problems.length)
  const order = routePlan(r, c, first?.busy)
  const choose = (o) => {
    const trip = routePlan(r, c, o.busy)
    const adoption = o === first ? '采纳推荐' : '调整车辆'
    const action = `${adoption} · ${o.v.plate} · ${o.v.driver}${o.busy.length ? ' · 与 ' + o.busy.map((b) => b.id).join('、') + ' 拼车' : ''}`
    c.form(
      '确认' + label + ' · ' + r.id,
      [
        {
          key: 'note',
          label: reassign ? '改派原因 · ' + action : action,
          type: 'textarea',
          required: true,
          hint: `${r.slot}　装载后 ${tons(+r.amount + +o.v.capacity - o.remain)} / ${tons(o.v.capacity)}`,
          value: !reassign && o === first ? '同类同向优先归并，按可用载重匹配' : '',
          placeholder: reassign ? '请填写改派原因' : '填写调整推荐方案的原因',
          maxlength: 150,
        },
      ],
      (v) =>
        c.act(reassign ? 'reassign' : 'assign', 'batches', r.id, {
          plate: o.v.plate,
          driver: o.v.driver,
          note: `${action}；${trip.summary}；${v.note}`,
        }),
      '确认' + label,
    )
  }
  const eligible = options.filter((o) => !o.problems.length)
  const blocked = options.filter((o) => o.problems.length)
  const tripDetails = kv([
    ['企业', r.company],
    ['收运量', tons(r.amount) + ' · ' + r.code],
    ['预约', r.slot],
    ['终点', r.destination],
  ])
  const guidance = first
    ? `推荐 ${first.v.plate}。${first.busy.length ? '同废物代码、时窗和去向，可合并运输。' : '满足资质及载重要求，优先匹配空余载重最少的车辆。'}${order.summary}`
    : options.length
      ? '暂无可用运力。请查看下列冲突，调整运力后重试。'
      : '暂无车辆档案'
  c.modal(
    (reassign ? '改派 · 原车 ' + r.plate + ' · ' : '车辆与配载 · ') + r.id,
    `<section class="lg-vehicle-choice">
      ${tripDetails}
      ${info(guidance)}
      <div class="lg-choice-count">
        <h3>可选车辆 <b>${eligible.length}</b><small> / ${options.length} 辆</small></h3>
        ${conflicts(blocked, !!first)}
      </div>
      <div class="lg-candidate-grid">
        ${eligible.map((o) => candidate(r, o, o === first, choose)).join('')}
      </div>
    </section>`,
  )
}
