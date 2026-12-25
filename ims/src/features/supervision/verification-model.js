import { delta, fmt, pct, sum } from '../../components/operations/ui.js'
import { siteRows } from '../monitoring/site-metrics.js'
import { anomalyRows, anomalyThreshold, lastInventory } from './measurement-checks.js'
import { riskOrder } from './risk-overview.js'
import { riskSignals } from './risk-signals.js'

const tons = (n) => (n == null ? '未登记' : fmt(n) + ' 吨')
const signed = (n) => (n == null ? '无法计算' : (n > 0 ? '+' : '') + tons(n))
export const distance = (r) => (r.score == null ? '暂不判定' : (r.score * 100).toFixed(1) + '%')
const pending = (a) => a.status !== '已办结'
const canCompare = (r) => delta(r) != null
const canRate = (r) => canCompare(r) && +r.handover !== 0
const outcome = (label, rows, color = 'ok', value) => ({ label, rows, color, value })
const rule = (title, caption, explanation, ...results) => ({ title, caption, explanation, results })

// Each group keeps its own population. A point, a batch, a signal and a work order are different records.
export function verificationModel(c) {
  const sites = siteRows(c)
  const tracked = sites.filter((s) => s.count)
  const batches = anomalyRows(c.data.batches)
  const byId = new Map(batches.map((b) => [b.id, b]))
  const handed = batches.filter((b) => b.handover != null)
  const compared = handed.filter(canCompare)
  const gap = compared.filter((b) => delta(b) !== 0)
  const valid = batches.filter((b) => b.score != null)
  const leads = batches.filter((b) => b.flag === '申报量异常线索')
  const alerts = [...c.data.alerts].sort(riskOrder)
  const open = alerts.filter(pending)
  const signals = riskSignals(c)
  const stages = [
    {
      key: 'theory',
      title: '理论产废核算',
      summary: sites.length + ' 个点位',
      scope: c.today + ' · 按产废点汇总',
      kind: 'site',
      rules: [
        rule(
          '试剂记录覆盖',
          '同企业、同点位的有效台账',
          '仅计入同一企业、同一产废点下状态正常的试剂台账。',
          outcome('已登记', tracked),
          outcome(
            '无记录',
            sites.filter((s) => !s.count),
            'wait',
          ),
        ),
        rule(
          '理论产废量',
          '消耗量 × 产废系数 ÷ 1000',
          '逐条计算消耗量（kg）× 产废系数 ÷ 1000，再按点位汇总。缺少台账时留空。',
          outcome('合计', tracked, 'info', tracked.length ? tons(sum(tracked, 'theory')) : '—'),
        ),
        rule(
          '当日申报量',
          '业务日申报，剔除退回记录',
          '仅汇总有试剂记录的点位在业务日未退回的申报量。点位统计不能直接当作单批量差。',
          outcome(
            '合计',
            tracked.filter((s) => s.real > 0),
            'info',
            tracked.length ? tons(sum(tracked, 'real')) : '—',
          ),
        ),
      ],
    },
    {
      key: 'cross',
      title: '多源计量校验',
      summary: handed.length + ' 批交接',
      scope: '申报 → 交接 → 签收 → 处置',
      kind: 'batch',
      rules: [
        rule(
          '申报与交接',
          '申报量 / 交接净重',
          '沿用多源计量范围，仅纳入已登记交接净重的批次。未交接批次单独列示。',
          outcome('已交接', handed),
          outcome(
            '未交接',
            batches.filter((b) => b.handover == null),
            'wait',
          ),
        ),
        rule(
          '末端签收',
          '以签收净重为准',
          '对已交接批次核对签收净重。缺少签收记录时保留缺测，实际登记的零值有效。',
          outcome('已签收', compared),
          outcome(
            '待签收',
            handed.filter((b) => !canCompare(b)),
            'wait',
          ),
        ),
        rule(
          '处置量登记',
          '限已签收的批次',
          '在已签收的批次中查看处置量是否登记。各环节均取演示台账。',
          outcome(
            '已登记',
            compared.filter((b) => b.disposed != null),
          ),
          outcome(
            '未登记',
            compared.filter((b) => b.disposed == null),
            'wait',
          ),
        ),
      ],
    },
    {
      key: 'variance',
      title: '账实偏差分析',
      summary: gap.length + ' 批偏差',
      scope: handed.length + ' 批已交接',
      kind: 'batch',
      rules: [
        rule(
          '计量完整性',
          '交接净重 / 签收净重',
          '同一批次的交接净重和签收净重均已登记才可比对。两项数值按交接、签收顺序列出。',
          outcome('可比对', compared),
          outcome(
            '待签收',
            handed.filter((b) => !canCompare(b)),
            'wait',
          ),
        ),
        rule(
          '交接签收差额',
          '交接净重 − 签收净重',
          '交接净重 − 签收净重，保留至 0.001 吨。正值表示签收量较少，负值表示签收量较多。',
          outcome(
            '一致',
            compared.filter((b) => delta(b) === 0),
          ),
          outcome('偏差', gap, 'warn'),
        ),
        rule(
          '绝对偏差率',
          '|差额| ÷ 交接净重 × 100%',
          '差额绝对值 ÷ 交接净重 × 100%。交接量为零或缺少任一重量时不计算。',
          outcome('可计算', handed.filter(canRate), 'info'),
          outcome(
            '无法计算',
            handed.filter((b) => !canRate(b)),
            'wait',
          ),
        ),
      ],
    },
    {
      key: 'anomalies',
      title: 'AI 异常识别',
      summary: leads.length + ' 批线索',
      scope: batches.length + ' 批 · 本地近邻检测',
      kind: 'batch',
      rules: [
        rule(
          '历史签收样本',
          '同代码，至少 3 个历史样本',
          '选择相同废物代码、申报日期早于本批且已签收的记录。至少 3 个样本，且本批申报量须大于零。',
          outcome('可计算', valid),
          outcome(
            '样本不足',
            batches.filter((b) => b.score == null),
            'wait',
          ),
        ),
        rule(
          '第 3 近邻距离',
          '相对距离 > 35% 提示核实',
          '按申报量绝对差升序，取第 3 个差值除以本批申报量。严格超过 35% 才提示人工核实。',
          outcome(
            '≤ 35%',
            valid.filter((b) => b.score <= anomalyThreshold),
          ),
          outcome(
            '> 35%',
            valid.filter((b) => b.score > anomalyThreshold),
            'warn',
          ),
        ),
        rule(
          '异常归类',
          '交接签收偏差优先',
          '优先标记交接签收偏差，再判断样本与相对距离。申报量异常线索需人工核实。',
          outcome('申报线索', leads, 'warn'),
          outcome('量差优先', gap, 'info'),
        ),
      ],
    },
    {
      key: 'alerts',
      title: '风险提示',
      summary: open.length + ' 单未结',
      scope: alerts.length + ' 张工单 · ' + signals.length + ' 条规则线索',
      kind: 'alert',
      rules: [
        {
          ...rule(
            '风险线索排查',
            '区分待研判和已有工单',
            '按启用的液位阈值、运输资质、预约、申报签收量差及相关业务规则筛查。已有工单与待研判分开展示。',
            outcome(
              '待研判',
              signals.filter((s) => !s.active),
              'warn',
            ),
            outcome(
              '已有工单',
              signals.filter((s) => s.active),
              'info',
            ),
          ),
          kind: 'signal',
        },
        rule(
          '未办结风险',
          '汇总未办结工单等级',
          '单批流程只关联批次编号相同的工单。汇总包含设备、点位及其他来源的未办结工单。',
          outcome(
            '高风险',
            open.filter((a) => a.level === '高风险'),
            'danger',
          ),
          outcome(
            '中低风险',
            open.filter((a) => a.level !== '高风险'),
            'warn',
          ),
        ),
        rule(
          '人工核查与复核',
          '按实际办理状态归类',
          '核查员提交办理依据后由复核员退回补证或复核归档。没有关联工单不代表已办结。',
          outcome('未办结', open, 'warn'),
          outcome(
            '已办结',
            alerts.filter((a) => !pending(a)),
          ),
        ),
      ],
    },
  ]
  // Keep the original order within each priority group, including when a search is cleared.
  const activeIds = new Set(open.map((a) => a.batch))
  const rank = (b) =>
    b.flag === '交接签收偏差' ? (activeIds.has(b.id) ? 0 : 1) : activeIds.has(b.id) ? 2 : 3
  const ordered = c.data.batches.map((b) => byId.get(b.id)).sort((a, b) => rank(a) - rank(b))
  return { stages, ordered, sites, alerts, signals, today: c.today }
}

export function batchSteps(model, b) {
  if (!b) return {}
  const site = model.sites.find((s) => s.company === b.company && s.name === b.site)
  const matchesDay = b.date === model.today
  const theory = matchesDay && site?.count
  const range = b.evidence?.intensity
  const inventory = lastInventory(b)
  const weights = [b.amount, b.handover, b.received, b.disposed]
  const measured = weights.filter((n) => n != null).length
  const diff = delta(b)
  const sample = distance(b)
  const tickets = model.alerts.filter((a) => a.batch === b.id)
  const active = tickets.filter(pending)
  const ticket = tickets[0]
  const signals = model.signals.filter((s) => s.batch === b.id)
  const node = (color, label, detail, facts) => ({ color, label, detail, facts })
  const siteFacts = [
    matchesDay && site ? site.count + ' 条' : '—',
    theory ? tons(site.theory) : '—',
    theory ? tons(site.real) : '—',
  ]
  return {
    ticket,
    theory: range?.lowerT != null ? node(
      b.amount < range.lowerT || b.amount > range.upperT ? 'warn' : 'ok',
      range.conclusion,
      '按已分摊试剂核算 ' + tons(range.lowerT) + ' 至 ' + tons(range.upperT) + '，请在批次证据中核对适用条件。',
      siteFacts,
    ) : node(
      theory ? 'ok' : 'wait',
      theory ? '点位 ' + tons(site.theory) : !matchesDay ? '非当日批次' : '缺少试剂记录',
      theory
        ? site.name +
            ' · ' +
            site.count +
            ' 条试剂记录。当日点位申报 ' +
            tons(site.real) +
            '，理论量为点位合计。'
        : !matchesDay
          ? '仅有业务日 ' + model.today + ' 的点位统计，无法还原历史理论量。'
          : '当前点位缺少可用的试剂记录，无法核算理论量。',
      siteFacts,
    ),
    cross: node(
      b.evidence?.conflict ? 'warn' : b.evidence?.validSources === 5 && b.evidence?.calibrated ? 'ok' : 'wait',
      b.evidence?.conflict ? '三源冲突待核' : '五源有效 ' + (b.evidence?.validSources || 0) + ' / 5',
      measured + ' / 4 项已登记 · ' + ['申报', '交接', '签收', '处置'].map((k, i) => k + ' ' + tons(weights[i])).join(' · '),
      [fmt(b.amount) + ' / ' + fmt(b.handover) + ' 吨', tons(b.received), tons(b.disposed)],
    ),
    variance: node(
      inventory?.conflict || diff ? 'warn' : diff == null ? 'wait' : 'ok',
      inventory?.grade ? '库存 · ' + inventory.grade : diff == null
        ? b.handover == null
          ? '待交接'
          : '待签收'
        : diff
          ? canRate(b)
            ? '偏差 ' + pct(b)
            : '差额 ' + signed(diff)
          : '数量一致',
      (inventory?.conclusion ? inventory.conclusion + ' · ' : '') +
        '交接 ' + tons(b.handover) + ' · 签收 ' + tons(b.received) + ' · 差额 ' + signed(diff),
      [fmt(b.handover) + ' / ' + fmt(b.received) + ' 吨', signed(diff), pct(b)],
    ),
    anomalies: node(
      b.score == null ? 'wait' : b.score > anomalyThreshold ? 'warn' : 'ok',
      b.score == null ? '样本不足' : (b.score > anomalyThreshold ? '超出阈值 ' : '近邻距离 ') + sample,
      '同代码历史签收 ' +
        b.peers +
        ' 批 · 第 3 近邻 ' +
        sample +
        ' · 分类为' +
        b.flag +
        '。超过 35% 的线索须人工核实。',
      [b.peers + ' 批', sample, b.flag],
    ),
    alerts: node(
      active.length
        ? ticket.level === '高风险'
          ? 'danger'
          : 'warn'
        : signals.length
          ? 'warn'
          : ticket
            ? 'ok'
            : 'info',
      ticket
        ? ticket.level + ' · ' + ticket.status
        : signals.length
          ? signals.length + ' 条线索'
          : '无关联工单',
      ticket
        ? ticket.id + ' · ' + ticket.type + ' · ' + ticket.reason
        : signals.map((s) => s.reason).join(' · ') || '未匹配到直接关联本批次的风险线索或工单。',
      [signals.length + ' 条', active[0]?.level || '无未结工单', ticket?.status || '无关联工单'],
    ),
  }
}
