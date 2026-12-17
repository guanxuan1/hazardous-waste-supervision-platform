import { btn, esc, fmt, kv, tag } from '../../../components/operations/ui.js'
import { info, tons } from '../components/shared.js'
import { vehiclePlans } from '../domain/vehiclePlans.js'
import { routePlan } from '../domain/routePlan.js'

export function offerAssignment(r, c) {
  const options = vehiclePlans(r, c)
  const first = options.find((o) => !o.problems.length)
  const order = routePlan(r, c, first?.busy)
  const choose = (o) => {
    const trip = routePlan(r, c, o.busy)
    const adoption = o === first ? '采纳推荐' : '调整车辆'
    const action = `${adoption} · ${o.v.plate} · ${o.v.driver}${o.busy.length ? ' · 与 ' + o.busy.map((b) => b.id).join('、') + ' 拼车' : ''}`
    c.form(
      '确认派车 · ' + r.id,
      [
        {
          key: 'note',
          label: action,
          type: 'textarea',
          required: true,
          hint: `${r.slot}　装载后 ${tons(+r.amount + +o.v.capacity - o.remain)} / ${tons(o.v.capacity)}`,
          value: o === first ? '同类同向优先归并，按可用载重匹配' : '',
          placeholder: '填写调整推荐方案的原因',
          maxlength: 150,
        },
      ],
      (v) =>
        c.act('assign', 'batches', r.id, {
          plate: o.v.plate,
          driver: o.v.driver,
          note: `${action}；${trip.summary}；${v.note}`,
        }),
      '确认派车',
    )
  }
  c.modal(
    '车辆与配载 · ' + r.id,
    kv([
      ['企业', r.company],
      ['收运量', tons(r.amount) + ' · ' + r.code],
      ['预约', r.slot],
      ['终点', r.destination],
    ]) +
      info(
        first
          ? `推荐 ${first.v.plate}。${first.busy.length ? '同废物代码、时窗和去向，可合并运输。' : '满足资质及载重要求，优先匹配空余载重最少的车辆。'}${order.summary}`
          : '暂无可用运力。请查看下列冲突，调整运力后重试。',
      ) +
      `<div class="lg-fleet">${
        options
          .map(
            (o) => `<div>
      <div><b>${esc(o.v.plate)}　${esc(o.v.driver || '未分配')}</b>
      <small>可用 ${fmt(o.remain)} / ${tons(o.v.capacity)}　${esc(o.v.codes)}</small>
      ${o.problems.length ? '<small class="lg-issue">' + esc(o.problems.join(' · ')) + '</small>' : o.busy.length ? '<small>可与 ' + esc(o.busy.map((b) => b.id).join('、')) + ' 拼车</small>' : ''}</div>
      ${o.problems.length ? tag('不可派') : btn(o === first ? '选用推荐' : '选择', () => choose(o), o === first ? 'primary' : '')}</div>`,
          )
          .join('') || '暂无车辆档案'
      }</div>`,
  )
}
