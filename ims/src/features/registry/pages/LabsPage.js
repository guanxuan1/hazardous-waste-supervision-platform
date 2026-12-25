import {
  btn,
  esc,
  fmt,
  kv,
  kpis,
  link,
  metricURL,
  sum,
  table,
  tag,
} from '../../../components/operations/ui.js'
import { card, facts, feature, priority } from '../../shared/record-cards.js'
import { archiveDeck as deck } from '../archive-deck.js'
import { glassware } from '../archive-art.js'
import { workArea } from '../../logistics/components/shared.js'
import { forecastBySite, nextPeriod, weeklyRecords } from '../../logistics/domain/forecast.js'

import { assess, labFields } from '../archive-profile.js'
import { bindProfile, profileBand, profileFilter, profileLine, reviewSummary } from '../profile-view.js'
import { editProject } from '../project-action.js'
export default function LabsPage(c) {
  const all = forecastBySite(c)
  const rows = priority(
    all.map((r) => {
      const versions = c.data.dossiers
        .filter((p) => p.kind === 'project' && p.source === r.id)
        .sort((a, b) => b.revision - a.revision)
      return assess(c, {
        ...r,
        versions,
        status: r.project?.commissioned || '待建档',
        version: r.project?.revision || 0,
        quantity: sum(r.own, 'received'),
      })
    }),
    c.pageId,
  )
  const period = nextPeriod(c.today)
  const planned = rows.filter((r) => weeklyRecords(c.data.dossiers, r.id, period)[0]?.status === '已排计划')
  const head = kpis(
    [
      ['产废点', rows.length, '个', 'MapPin'],
      ['已建档', rows.filter((r) => r.project).length, '个', 'Layers'],
      ['相似参考', rows.filter((r) => r.peer).length, '个', 'ChartSpline'],
      ['已排计划', planned.length, '个点位', 'CalendarDays'],
    ],
    [
      'sites',
      { match: (r) => Boolean(r.project) },
      { match: (r) => Boolean(r.peer) },
      metricURL('weekly', '已排计划'),
    ],
  )
  function versions(r) {
    c.modal(
      '改造版本 · ' + r.site,
      reviewSummary(r) + (r.version ? r.versions
        .map((p) =>
          kv([
            ['版本', 'V' + p.revision + ' · ' + p.id],
            ['时间', p.recorded],
            ['项目负责人', p.manager],
            ['实验类型', p.experiment],
            ['投用情况', p.commissioned],
            ['暂存设施', p.storage],
            ['登记容积', p.capacity + ' m³'],
            ['废物代码', p.code],
            ['收集管路', p.pipeline],
            ['包装方式', p.packaging],
            ['节奏', p.rhythm],
            ...labFields.map(f => [f.label, p[f.key]]),
            ['变更依据', p.note],
          ]),
        )
        .join('') : '<p>当前点位尚未建档。</p>'),
    )
  }
  const actions = (r) =>
    (r.version ? btn('历史版本', () => versions(r), 'compact') : '') +
    link('周计划', 'weekly/' + r.id, 'compact') +
    (c.can('企业经办人')
      ? btn(r.version ? '更新档案' : '建档', () => editProject(c, r), 'primary compact')
      : '')
  return workArea(
    head,
    profileBand('labs'),
    table({
      bindFilters: bindProfile('labs', versions),
      title: '点位改造',
      search: '搜索点位、企业或废物代码',
      rows,
      filters: [
        ['status', '投用情况'],
        ['zone', '全部辖区'],
        profileFilter,
      ],
      visual: deck(c, '改造卡', 'Layers', (r) =>
        card(c, r, {
          title: r.site,
          sub: r.company,
          tone: r.project ? 'teal' : 'slate',
          body:
            feature(
              'Layers',
              r.version ? 'V' + r.version + ' · ' + r.project.experiment : '废物代码',
              r.code,
              r.project
                ? [r.project.pipeline, r.project.packaging].filter(Boolean).join(' · ')
                : '管路与包装待确认',
              glassware(),
            ) +
            facts([
              ['本站签收 · 近28天', fmt(r.quantity) + ' 吨'],
              ['收集节奏', r.project?.rhythm || '待确认'],
              ...(r.peer ? [['相似参考', r.peer.t.company + ' · ' + r.peer.t.name]] : []),
            ]) + profileLine(r),
          foot: esc(r.zone),
          actions: actions(r),
        }),
      ),
      columns: [
        ['点位编号', 'id'],
        ['验收情况', 'focus'],
        ['资料', 'coverage'],
        ['企业', 'company'],
        ['点位', 'site'],
        ['废物代码', 'code'],
        ['版本', 'version'],
        ['本站签收 (吨)', (r) => fmt(r.quantity)],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
