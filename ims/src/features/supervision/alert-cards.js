import { esc, event, icon, tag } from '../../components/operations/ui.js'
import { card, deck, facts, feature } from '../shared/record-cards.js'
import { levels } from './risk-overview.js'

const time = (r) => r.events?.at(-1)?.time?.slice(0, 16) || r.date
function lane(c, level, rows) {
  return `<section class="sv-group" data-risk="${esc(level)}">
    <h3><i></i>${esc(level)}<small>${rows.length} 单</small></h3>
    ${rows
      .map(
        (r) => `<button type="button" class="sv-ticket" ${event(() => c.alert(r))}>
      <span><strong>${esc(r.type)}</strong>${tag(r.status)}</span>
      <span class="sv-company">${esc(r.company)}</span>
      <span class="sv-reason">${esc(r.reason)}</span>
      <span class="sv-meta">${icon('MapPin', 14)}${esc(r.zone || '未登记辖区')}<time>${esc(time(r))}</time></span>
      <span class="sv-id">${esc(r.id)}${icon('ArrowUpRight', 16)}</span>
    </button>`,
      )
      .join('')}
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
        `<div class="lg-visual sv-board">${Array.from(new Set([...levels, ...part.map((r) => r.level)]))
          .filter((level) => part.some((r) => r.level === level))
          .map((level) =>
            lane(
              c,
              level,
              part.filter((r) => r.level === level),
            ),
          )
          .join('')}</div>`,
    }
  return deck(c, '工单卡', 'ShieldCheck', (r) =>
    card(c, r, {
      title: r.company,
      sub: r.zone + ' · ' + time(r),
      tone: r.level === '高风险' ? 'amber' : r.level === '中风险' ? 'violet' : 'blue',
      body:
        feature('ShieldAlert', r.level, r.type, r.reason) +
        facts([
          [r.batch ? '关联批次' : '来源编号', r.batch || r.source || '—'],
          ['办理记录', (r.events?.length ?? 0) + ' 条'],
        ]),
      foot: tag(r.level),
      actions: actions(r),
    }),
  )
}
