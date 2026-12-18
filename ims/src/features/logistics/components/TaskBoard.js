import { btn, esc, icon, sum } from '../../../components/operations/ui.js'
import { stages } from '../domain/stages.js'
import { actionFor } from './BatchTable.js'
import { tone } from './BatchCard.js'
import { tons } from './shared.js'

const next = {
  待派车: 'dispatch',
  已派车: 'handover',
  在途: 'dispatch/in-transit',
  已签收: 'disposal',
  已处置: 'receipts',
}

function task(row, c) {
  return `<article class="queue-job" data-batch="${esc(row.id)}" ${row.id === c.pageId ? 'aria-current="true"' : ''}>
   <button type="button" class="queue-name" ${c.event(() => c.detail(row.id))}>
    <small>${esc(row.id)} ${icon('ArrowUpRight', 14)}</small>
    <strong>${esc(row.company)}</strong>
    <span>${esc(row.waste)} · ${tons(row.amount)}</span>
   </button>
   <div class="queue-stop">${icon('CalendarDays', 15)}${esc(row.slot?.slice(5) || '时段待确认')}</div>
   <div class="queue-stop">${icon('MapPin', 15)}${esc(row.destination || '未指定接收单位')}</div>
   <footer><span>${esc(row.plate || '未派车')}</span>${actionFor(row, c) || btn('详情', () => c.detail(row.id), 'ghost compact')}</footer>
 </article>`
}

function board(rows, c) {
  const groups = stages.slice(1).map((status) => ({ status, items: rows.filter((r) => r.status === status) }))
  queueMicrotask(() => {
    const panel = document.querySelector('.task-lanes')
    if (!panel) return
    const target = panel.querySelector('.queue-job[aria-current]') ?? panel.querySelector('.queue-job')
    const lane = target?.closest('.task-lane')
    if (lane && lane.offsetLeft + lane.offsetWidth > panel.clientWidth) panel.scrollLeft = lane.offsetLeft
  })
  const shortcuts = groups
    .map(({ status, items }, i) => {
      const jump = c.event(() => {
        const panel = document.querySelector('.task-lanes')
        const lane = panel.children[i]
        panel.scrollLeft = lane.offsetLeft
        lane.querySelector('a').focus({ preventScroll: true })
      })
      return `<button type="button" data-tone="${tone(status)}" ${jump}>${status}<b>${items.length}</b></button>`
    })
    .join('')
  return `<div class="task-jumps" role="group" aria-label="定位任务阶段">${shortcuts}</div>
    <div class="task-lanes" tabindex="0" role="region" aria-label="各办理阶段任务">
  ${groups
    .map(
      ({ status, items }) => `<section class="task-lane" data-tone="${tone(status)}">
    <header>
     <a href="#${next[status]}">${status} <b>${items.length}</b>${icon('ArrowUpRight', 16)}</a>
     <small>申报合计　${tons(sum(items, 'amount'))}</small>
    </header>
    ${
      items
        .slice(0, 3)
        .map((row) => task(row, c))
        .join('') || '<p>暂无任务</p>'
    }
    ${
      items.length > 3
        ? `<details><summary><span>展开其余 ${items.length - 3} 批</span><span>收起</span>${icon('ChevronDown', 15)}</summary>
     ${items
       .slice(3)
       .map((row) => task(row, c))
       .join('')}
    </details>`
        : ''
    }
   </section>`,
    )
    .join('')}
 </div>`
}

export const kanban = (c) => ({
  label: '看板',
  icon: 'Layers',
  size: Number.MAX_SAFE_INTEGER,
  render: (rows) => board(rows, c),
})
