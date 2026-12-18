import { esc, event, icon, tag } from '../../components/operations/ui.js'
import { card, deck, facts, feature } from '../shared/record-cards.js'

const time = (r) => r.events?.at(-1)?.time?.slice(0, 16) || r.date
const levels = ['高风险', '中风险', '低风险']

function lane(c, level, rows) {
  return `<section class="audit-lane" data-level="${esc(level)}">
  <h3><i></i>${esc(level)}<span>${rows.length} 单</span></h3>
  ${
    rows
      .map(
        (r) => `<button type="button" class="audit-ticket" ${event(() => c.alert(r))}>
    <span><small>${esc(r.id)}</small>${tag(r.status)}</span>
    <strong>${esc(r.company)}</strong>
    <span class="audit-reason">${esc(r.reason)}</span>
    <span><b>${icon('ShieldAlert', 16)}${esc(r.type)}</b><small>${esc(time(r))}</small>${icon('ArrowUpRight', 17)}</span>
  </button>`,
      )
      .join('') || '<div class="empty">暂无工单</div>'
  }
  </section>`
}

export function alertCards(c, rows, actions) {
  if (c.page === 'supervision')
    return {
      label: '风险看板',
      icon: 'Layers',
      key: 'record-view:supervision',
      size: Math.max(1, rows.length),
      render: (part) =>
        `<div class="lg-visual audit-lanes">${Array.from(
          new Set([...levels, ...part.map((r) => r.level)]),
          (level) =>
            lane(
              c,
              level,
              part.filter((r) => r.level === level),
            ),
        ).join('')}</div>`,
    }
  return deck(c, '工单卡', 'ShieldCheck', (r) =>
    card(c, r, {
      title: r.company,
      sub: r.zone + ' · ' + time(r),
      tone: r.level === '高风险' ? 'amber' : r.level === '中风险' ? 'violet' : 'blue',
      body:
        feature('ShieldAlert', r.level, r.type, r.reason) +
        facts([
          ['关联批次', r.batch || '—'],
          ['办理记录', (r.events?.length ?? 0) + ' 条'],
        ]),
      foot: tag(r.level),
      actions: actions(r),
    }),
  )
}
