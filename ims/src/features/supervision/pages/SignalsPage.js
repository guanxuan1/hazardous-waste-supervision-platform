import { btn, fmt, form, kpis, link, table, tag } from '../../../components/operations/ui.js'
import { card, deck, feature, facts } from '../../shared/record-cards.js'
import { workArea, info } from '../../logistics/components/shared.js'
import { declare } from '../../traceability/batch-actions.js'

function scan(c) {
  const d = c.data,
    rows = []
  const add = (r, type, reason, href, company = r.company, batch = '') => {
    const active = d.alerts.find(
      (a) =>
        a.status !== '已办结' &&
        a.type === type &&
        (a.source === r.id ||
          (batch && a.batch === batch) ||
          (a.company === company && a.reason.startsWith(r.id + ' · '))),
    )
    rows.push({
      id: r.id,
      title: company || r.plate,
      company,
      batch,
      zone: r.zone,
      status: active ? '已有工单' : '待研判',
      type,
      reason,
      href,
      active,
    })
  }
  const threshold = d.rules.find((r) => r.id === 'GZ-2612-001' && r.status === '启用')
  if (threshold)
    for (const r of d.sites) {
      if (+r.level >= +threshold.value)
        add(
          r,
          '暂存液位超限',
          r.name + ' · 液位 ' + r.level + '% 达到 ' + threshold.value + '%',
          'monitor/' + r.id,
        )
    }
  for (const r of d.vehicles) {
    const days = (Date.parse(r.expiry) - Date.parse(c.today)) / 86400000
    if (days <= 30)
      add(
        r,
        '运输资质',
        r.expiry + (days < 0 ? ' 已到期' : ' 到期 · 剩余 ' + days + ' 天'),
        'vehicles/' + r.id,
      )
  }
  for (const r of d.batches) {
    if (
      r.slot &&
      r.slot.slice(0, 10) < c.today &&
      ['待派车', '已派车'].includes(r.status) &&
      !['到达', '离开'].includes(r.driverNode)
    )
      add(r, '预约逾期', r.slot + ' · ' + r.status + '，未记录到达', 'dispatch/' + r.id, r.company, r.id)
    if (
      r.received != null &&
      r.manifestWeight != null &&
      Math.round(r.manifestWeight * 1000) !== Math.round(r.received * 1000)
    )
      add(
        r,
        '联单签收差异',
        '联单 ' + fmt(r.manifestWeight) + ' 吨 · 签收 ' + fmt(r.received) + ' 吨',
        'manifests/' + r.id,
        r.company,
        r.id,
      )
    if (r.received != null && Math.round(r.amount * 1000) !== Math.round(r.received * 1000))
      add(
        r,
        '申报签收差异',
        '申报 ' + fmt(r.amount) + ' 吨 · 签收 ' + fmt(r.received) + ' 吨',
        'trace/' + r.id,
        r.company,
        r.id,
      )
  }
  for (const r of d.dossiers) {
    if (r.kind === 'annual' && r.amount > r.limit && r.status !== '退回修改')
      add(
        r,
        '计划超过批复',
        '计划 ' + fmt(r.amount) + ' 吨 · 填报批复量 ' + fmt(r.limit) + ' 吨',
        'water/' + r.id,
      )
    if (r.kind === 'annual' && r.status === '通过审核') {
      const done = d.dossiers
        .filter((p) => p.kind === 'pickup' && p.parent === r.id && p.collected != null)
        .reduce((n, p) => n + Math.round(p.collected * 1000), 0)
      if (done > Math.round(r.amount * 1000))
        add(
          r,
          '收运超过计划',
          '收运 ' + fmt(done / 1000) + ' 吨 · 计划 ' + fmt(r.amount) + ' 吨',
          'water/' + r.id,
        )
    }
    if (r.kind === 'quality' && r.reading > r.limit)
      add(
        r,
        '检测值待核对',
        r.indicator + ' ' + r.reading + ' ' + r.unit + ' · 填报对照值 ' + r.limit + ' ' + r.unit,
        'outfall/' + r.id,
      )
  }
  return rows
}
export default function SignalsPage(c) {
  const rows = scan(c)
  const count = (type) => rows.filter((r) => r.type === type).length
  function investigate(r) {
    form(
      '转入核查 · ' + r.id,
      [
        {
          key: 'level',
          label: '研判风险',
          type: 'select',
          options: ['高风险', '中风险', '低风险'],
          required: true,
        },
        { key: 'reason', label: '核查事项', value: r.reason, type: 'textarea', required: true },
      ],
      (v) =>
        c.act('save', 'alerts', '', {
          ...v,
          reason: r.id + ' · ' + v.reason,
          batch: r.batch,
          company: r.company,
          type: r.type,
        }),
      '登记预警',
    )
  }
  const actions = (r) =>
    link('查看来源', r.href, 'compact') +
    (r.type === '暂存液位超限' && c.can('企业经办人')
      ? btn('发起申报', () => declare(c, null, r.id), 'compact')
      : '') +
    (r.active
      ? btn('查看工单', () => c.alert(r.active), 'primary compact')
      : r.company && c.can('核查员')
        ? btn('转核查', () => investigate(r), 'primary compact')
        : '')
  return workArea(
    kpis(
      [
        ['全部线索', rows.length, '条', 'ScanLine'],
        ['液位超限', count('暂存液位超限'), '处', 'Gauge'],
        ['资质到期或临期', count('运输资质'), '辆', 'Truck'],
        ['关联工单', rows.filter((r) => r.active).length, '条', 'ShieldAlert'],
      ],
      [
        {},
        { filter: { type: '暂存液位超限' } },
        { filter: { type: '运输资质' } },
        { match: (r) => Boolean(r.active) },
      ],
    ),
    info(
      '规则筛查使用演示业务日。运输资质提前 30 天提示，预约按跨日未到达检查。申报量与实收量不同仅提示复核，检测对照值取自填报。未接入真实定位或电子围栏。',
    ),
    table({
      title: '规则线索',
      rows,
      actions: link('风险工单', 'supervision'),
      filters: [
        ['type', '线索类型'],
        ['status', '全部状态'],
      ],
      visual: deck(c, '线索卡', 'ScanLine', (r) =>
        card(c, r, {
          title: r.title,
          sub: r.zone,
          tone: r.active ? 'blue' : 'amber',
          body:
            feature('ShieldAlert', '规则提示', r.type, r.reason) +
            facts([
              ['关联工单', r.active?.id || '—'],
              ['处理进度', r.active?.status || '请核实来源'],
            ]),
          actions: actions(r),
        }),
      ),
      columns: [
        ['编号', 'id'],
        ['对象', 'title'],
        ['类型', 'type'],
        ['触发依据', 'reason'],
        ['状态', (r) => tag(r.status)],
        ['操作', actions],
      ],
    }),
  )
}
