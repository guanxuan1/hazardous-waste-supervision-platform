import { esc, event, icon, sum, tag } from '../../../components/operations/ui.js'
import { info, jump, tons } from '../../logistics/components/shared.js'
import { groupByFacility } from '../domain/ledger.js'

export function facilityCards(c, rows, name, quantity, detailQuantity = quantity) {
  const group = groupByFacility(rows, quantity)
  if (!group.length) return ''
  const total = sum(group, 'total')
  return `<div class="lg-facilities">${group
    .map(
      (g) => `<button type="button" ${event(() =>
        c.modal(
          g.name,
          info(`${name} ${tons(g.total)}。点击批次编号查看来源及经办记录。`) +
            `<div class="lg-samples">${g.batches.map((r) => `<div class="bar">${jump(esc(r.id), 'traceability', r.id)}${tag(r.status)}<b>${tons(detailQuantity(r))}</b></div>`).join('')}</div>`,
        ),
      )}>
  <span class="bar"><b>${esc(g.name)}</b>${icon('ArrowUpRight', 18)}</span>
  <span class="lg-meter"><i style="width:${(g.total / (total || 1)) * 100}%"></i></span>
  <span>${name} ${tons(g.total)}　占比 ${total ? ((g.total / total) * 100).toFixed(1) + '%' : '—'}</span></button>`,
    )
    .join('')}</div>`
}
