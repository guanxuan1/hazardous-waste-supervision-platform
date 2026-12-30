import { btn, esc, fmt, kv } from '../../../components/operations/ui.js'
import { demoForm, isDemo } from '../../traceability/demo-pc.js'
import { canDispatch } from '../domain/stages.js'
import { info, tons } from '../components/shared.js'
import { vehicleLoad } from '../components/VehicleLoad.js'
import { vehiclePlans } from '../domain/vehiclePlans.js'
import { modes } from '../domain/routePlan.js'
import { requestVehicles } from '../domain/requestPlan'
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

export async function offerAssignment(r, c, reassign = false, alternatives = false) {
  if(r.evidence?.preflight?.length) return c.modal('暂不可派车 · '+r.id,
    '<p>'+esc(r.evidence.preflight.join('、'))+'</p><a class="btn primary" href="#governance/'+encodeURIComponent(r.id)+'">核对准入条件</a>')
  if (!canDispatch(c, r)) return c.toast('请由调度员办理')
  const label = reassign ? '改派' : '派车'
  const title = label + ' · ' + r.id
  c.modal(title, '<p role="status" data-vehicle-check>正在核对车辆、站序、预约窗口和司机工时…</p>')
  const revision = c.viewRevision?.()
  const loading = document.querySelector('#dialog [data-vehicle-check]')
  const current = () => c.inline ? revision === c.viewRevision() : loading?.isConnected
  let verified
  try {
    verified = await requestVehicles(r.id, c.version)
  } catch (error) {
    if (current()) c.modal(title, info(error.message) + btn('重试', () => offerAssignment(r, c, reassign)))
    return
  }
  if (!current()) return
  const options = vehiclePlans(r, c, verified).filter((o) => !reassign || o.v.plate !== r.plate)
  const first = options.find((o) => !o.problems.length)
  const summary = (t) => modes[t.metric] + ' · ' + t.km + ' 公里 · 行驶及作业 ' + t.mins +
    ' 分钟 · ' + t.order.map((id, i) => id + ' ' + t.eta[i]).join(' → ')
  const choose = (o) => {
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
          hint: `${r.slot}　装载后 ${tons(+r.amount + +o.v.capacity - o.remain)} / ${tons(o.v.capacity)} · ${summary(o.trip)}`,
          value: !reassign && o === first ? '已核对车辆、站序与作业时间' : '',
          placeholder: reassign ? '请填写改派原因' : '填写调整推荐方案的原因',
          maxlength: 150,
        },
      ],
      (v) =>
        c.act(reassign ? 'reassign' : 'assign', 'batches', r.id, {
          plate: o.v.plate,
          driver: o.v.driver,
          previewModel: verified.model,
          metric: o.trip.metric,
          note: v.note,
        }),
      '确认' + label,
    )
  }
  const eligible = options.filter((o) => !o.problems.length)
  const blocked = options.filter((o) => o.problems.length)
  const mobile = eligible.find(o => o.v.plate === c.demoDriverPlate)
  if (isDemo(c,r) && !reassign && !alternatives && mobile) {
    const { v, trip, busy, remain } = mobile
    const note = '东莞测试版 · 选用已接入的移动端司机和车辆，核对配载与预约时段'
    return demoForm(c, '确认派车 · '+r.id, [],
      () => c.act('assign', 'batches', r.id, {
        plate:v.plate, driver:v.driver, previewModel:verified.model, metric:trip.metric, note,
      }), '确认派车', () => [
        v.plate+' · '+v.driver+' · 司机移动端',
        r.company+' → '+r.destination,
        r.slot+' · '+r.waste+' '+tons(r.amount),
        '装载后 '+tons(+r.amount + +v.capacity - remain)+' / '+tons(v.capacity)+
          (busy.length ? ' · 与 '+busy.map(b => b.id).join('、')+' 拼车' : ''),
        summary(trip),
      ], [], { label:'查看其他车辆及冲突', open:() => offerAssignment(r,c,false,true) })
  }
  const tripDetails = kv([
    ['企业', r.company],
    ['收运量', tons(r.amount) + ' · ' + r.code],
    ['预约', r.slot],
    ['终点', r.destination],
  ])
  const guidance = first
    ? `推荐 ${first.v.plate}。${summary(first.trip)}`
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
