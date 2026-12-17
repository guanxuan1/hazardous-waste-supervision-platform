import {
  esc,
  icon,
  btn,
  link,
  table,
  form,
  modal,
  close,
  tag,
  fmt,
  kpis,
  kv,
  sum,
  pct,
  delta,
  toast,
  csv,
} from '../../components/operations/ui.js'
import { readings } from '../monitoring/readings.js'
import { records, editSite } from '../registry/records.js'
export { resourceDetail } from '../registry/records.js'

const F = (key, label, type = 'text', value = '', more = {}) => ({
  key,
  label,
  type,
  value,
  required: true,
  ...more,
})
const note = (text = '办理依据', v = '') => F('note', text, 'textarea', v)
const ghost = (txt, fn) => btn(txt, fn, 'ghost')
const stamp = (r) => esc(r.events?.[0]?.time?.slice(5, 16) || r.date)
const listHistory = (events) =>
  `<div class="timeline">${(events || []).map((e) => `<article><div class="bar"><strong>${esc(e.action)}</strong><small>${esc(e.time)}</small></div><p>${esc(e.role)} ${esc(e.account)}　${esc(e.note)}</p></article>`).join('')}</div>`
function declare(c, original, siteId) {
  const sites = c.data.sites.filter(
    (s) => s.status === '正常' && c.data.companies.some((i) => i.name === s.company && i.status === '正常'),
  )
  if (!sites.length) throw Error('请先维护企业和产废点')
  const old = sites.find(
    (s) => s.id === siteId || (s.name === original?.site && s.company === original.company),
  )
  form(
    original ? '重新提交申报' : '新增产废申报',
    [
      F('siteId', '产废企业与产废点', 'select', old?.id || '', {
        full: true,
        options: sites.map((s) => ({ value: s.id, label: s.company + '　' + s.name + '　' + s.code })),
      }),
      F('amount', '申报量（吨）', 'number', original?.amount ?? '', { step: 0.001, min: 0.001 }),
      F('manifest', '联单编号（可后补）', 'text', original?.manifest || '', { required: false }),
      { ...note(original ? '重新提交说明' : '产废说明'), required: !!original },
    ],
    async ({ siteId, ...fields }) => {
      const { name, company, code, storage, zone } = sites.find((s) => s.id === siteId)
      await c.act(original ? 'resubmit' : 'save', 'batches', original?.id || '', {
        ...fields,
        company,
        site: name,
        code,
        storage,
        zone,
      })
    },
    '提交申报',
  )
}
function approve(b, c, ok) {
  form(
    (ok ? '审批通过' : '退回申报') + '　' + b.id,
    [note('审批意见', ok ? '已核对企业、产废点与申报资料。' : '')],
    (v) => c.act(ok ? 'approve' : 'reject', 'batches', b.id, v),
    ok ? '确认通过' : '确认退回',
  )
}
function linkManifest(b, c) {
  form(
    '关联电子联单',
    [
      F('manifest', '外部联单编号', 'text', b.manifest, {
        hint: '仅登记已办理的联单号，不会向外部系统提交。',
      }),
      note('登记依据'),
    ],
    (v) => c.act('link', 'batches', b.id, v),
    '保存关联',
  )
}
function batchOps(b, c) {
  if (b.status === '待审批' && c.can('审批员'))
    return (
      btn('通过', () => approve(b, c, true), 'primary compact') +
      btn('退回', () => approve(b, c, false), 'ghost warn')
    )
  if (b.status === '已退回' && c.can('企业经办人')) return btn('重新申报', () => declare(c, b))
  const step = {
    已批准: ['book', '收运预约', '企业经办人'],
    待派车: ['assign', '派车', '调度员'],
    已派车: ['handover', '登记交接', '驾驶员'],
    在途: ['receive', '签收', '处置员'],
    已签收: ['dispose', '登记处置', '处置员'],
  }[b.status]
  return step && (c.can(step[2]) || (step[0] === 'book' && c.can('调度员')))
    ? btn(step[1], () => c.next(step[0], b.id), 'primary compact')
    : ''
}
function evidence(b, c) {
  const f = form(
    '添加原始凭证',
    [
      F('attachment', '选择文件', 'file', '', {
        full: true,
        accept: '.pdf,.jpg,.jpeg,.png',
        hint: 'PDF、PNG 或 JPEG，大小不超过 1 MB。仅使用虚构演示文件。',
      }),
      note('原件类型与提交依据'),
    ],
    async (v) => {
      const file = f.elements.attachment.files[0]
      if (file.size > 1048576) throw Error('文件超过 1 MB')
      const dataURL = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(Error('读取失败'))
        reader.readAsDataURL(file)
      })
      await c.act('upload', 'batches', b.id, { name: file.name, note: v.note, dataURL })
    },
    '上传凭证',
  )
}
function quantities(b) {
  return `<div class="steps">${[
    ['申报', b.amount],
    ['交接', b.handover],
    ['签收', b.received],
    ['处置', b.disposed],
  ]
    .map(
      ([k, v]) =>
        `<div class="${v == null ? 'pending' : ''}"><small>${k}</small><strong>${v == null ? '待登记' : fmt(v) + ' 吨'}</strong></div>`,
    )
    .join('')}</div>
 ${delta(b) == null ? '<small>交接或签收记录不全，暂无法校验。</small>' : `<p class="hint ${delta(b) !== 0 ? 'warning' : ''}">${icon('Scale')}交接量 − 签收量 = ${fmt(delta(b))} 吨　绝对偏差率 ${pct(b)}</p>`}`
}
function attachments(b) {
  return (b.files || [])
    .map(
      (f) =>
        `<a class="file" download href="/api/v1/file/${encodeURIComponent(f.id)}">${icon('FileDown')}<span>${esc(f.name)}　${esc(f.note)}<small>${esc(f.time)}　SHA-256　${esc(f.sha256)}</small></span></a>`,
    )
    .join('')
}
export function batchDetail(id, c) {
  const b = c.data.batches.find((x) => x.id === id)
  if (!b) return toast('未找到批次')
  const contract = c.data.contracts.find(
    (x) => x.company === b.company && (!b.destination || b.destination === x.destination),
  )
  const issues = c.data.alerts.filter((r) => r.batch === id)
  const correct = () =>
    form(
      '更正签收记录',
      [
        F('received', '更正后签收量（吨）', 'number', b.received, {
          min: 0.001,
          step: 0.001,
          hint: '原始记录保留，旧回执失效，需重新登记处置。',
        }),
        note('更正依据'),
      ],
      (v) => c.act('correct', 'batches', id, v),
      '确认更正',
    )
  modal(
    '批次溯源　' + b.id,
    `<div class="bar"><h3>${esc(b.company)}</h3>${tag(b.status)}</div>
 ${kv([
   ['产废点', b.site],
   ['暂存点', b.storage],
   ['废物类别', b.waste],
   ['废物代码', b.code],
   ['合同', contract?.id],
   ['电子联单', b.manifest],
   ['运送车辆', b.plate],
   ['驾驶员', b.driver],
   ['接收单位', b.destination],
   ['预约时段', b.slot],
   ['处置方式', b.method],
   ['处置回执', b.receipt],
 ])}
 ${quantities(b)}
 <div class="flex">${batchOps(b, c)}${c.can('企业经办人', '调度员', '处置员') ? btn('关联联单', () => linkManifest(b, c)) : ''}${b.received != null && c.can('处置员') ? btn('更正签收', correct) : ''}
 ${btn('导出证据清单', () => csv(b.id, [['批次', '操作', '时间', '岗位', '记录'], ...(b.events || []).map((r) => [id, r.action, r.time, r.role, r.note]), ...(b.files || []).map((r) => [id, '附件', r.time, r.role, r.name + ' ' + r.sha256])]))}</div>
 ${issues.map((r) => `<div class="bar hint"><span>${esc(r.type)}　${esc(r.id)}　${tag(r.status)}</span>${ghost('进入核查', () => c.alert(r))}</div>`).join('')}
 <div class="bar"><h3>原始凭证（${b.files?.length || 0}）</h3>${c.can('企业经办人', '驾驶员', '处置员', '核查员', '调度员') ? btn(icon('Paperclip', 16) + '添加凭证', () => evidence(b, c)) : ''}</div>${attachments(b)}
 <h3>办理时间线</h3>${listHistory(b.events)}`,
  )
}
function batches(page, c) {
  const all = c.data.batches,
    d = c.data
  const focus = d.sites.find((s) => s.id === c.pageId) || d.companies.find((s) => s.id === c.pageId)
  const rows = all.filter(
    (b) =>
      !focus ||
      (focus.storage
        ? b.company === focus.company && b.site === focus.name
        : b.company === focus.name || b.destination === focus.name),
  )
  if (page === 'approval') rows.sort((a, b) => Number(b.status === '待审批') - Number(a.status === '待审批'))
  if (c.pageId && !focus) rows.sort((a, b) => Number(b.id === c.pageId) - Number(a.id === c.pageId))
  const b = rows[0]
  const needs = rows.filter((r) => !r.manifest).length
  const head =
    page === 'trace' && b
      ? `<section class="panel stack"><div class="bar"><h2>${esc(b.company)}　${tag(b.status)}</h2>${btn('查看证据链' + icon('ArrowUpRight', 16), () => c.detail(b.id), 'primary')}</div>
 ${kv([
   ['来源批次', b.id],
   ['产废点', b.site],
   ['联单编号', b.manifest],
   ['最终去向', b.destination],
 ])}${quantities(b)}</section>`
      : kpis([
          ['产废批次', rows.length, '批', 'Package'],
          ['待审批', rows.filter((b) => b.status === '待审批').length, '批', 'ClipboardList'],
          ['待关联联单', needs, '批', 'Link'],
          ['已完成处置', rows.filter((b) => b.status === '已处置').length, '批', 'CheckCheck'],
        ])
  return `<div class="stack">${head}${table({
    title: focus ? focus.name : c.titles[page],
    rows,
    search: '企业、批次、车牌、联单、回执',
    filters: [
      ['status', '全部状态'],
      ['zone', '全部辖区'],
      ['waste', '全部废物'],
    ],
    actions: focus
      ? link('显示全部', 'trace')
      : c.can('企业经办人')
        ? btn(icon('Plus', 16) + '新增申报', () => declare(c), 'primary')
        : '',
    columns: [
      ['批次编号', (r) => ghost(esc(r.id), () => c.detail(r.id))],
      ['产废企业', 'company'],
      ['产废点', 'site'],
      ['废物名称', 'waste'],
      [
        page === 'approval' ? '申报日期' : '联单编号',
        (r) => esc(page === 'approval' ? r.date : r.manifest || '待关联'),
      ],
      ['申报量 (吨)', (r) => fmt(r.amount)],
      ['状态', (r) => tag(r.status)],
      [
        '操作',
        (r) =>
          `<div class="flex">${ghost(page === 'trace' ? '溯源' : '详情', () => c.detail(r.id))}${page === 'manifests' && c.can('企业经办人', '调度员', '处置员') ? ghost('关联', () => linkManifest(r, c)) : page === 'approval' || page === 'batches' ? batchOps(r, c) : r.plate ? link(r.status === '已派车' ? '路线预演' : '查看轨迹', (r.status === '已派车' ? 'routes/' : 'tracking/') + r.id) : ''}</div>`,
      ],
    ],
  })}</div>`
}
function monitor(page, c) {
  const d = c.data
  const rule = d.rules.find((r) => r.name === '液位预警阈值' && r.status === '启用')
  const limit = rule ? +rule.value : Infinity
  const rows = d.sites.map((s) => {
    const list = d.batches.filter((b) => b.company === s.company && b.site === s.name)
    const material = d.reagents.filter(
      (r) => r.company === s.company && r.site === s.name && r.status === '正常',
    )
    const real = sum(
      list.filter((b) => b.date === c.today && b.status !== '已退回'),
      'amount',
    )
    return {
      ...s,
      real,
      num: list.length,
      got: sum(list, 'received'),
      count: material.length,
      theory: material.reduce((a, r) => a + (r.usage * r.factor) / 1000, 0),
    }
  })
  const over = rows.filter((r) => r.level >= limit)
  const total = rows.filter((r) => r.count)
  const head =
    page === 'theory'
      ? kpis([
          ['有试剂记录', total.length, '个点位'],
          ['理论产废量', fmt(sum(total, 'theory')), '吨'],
          ['当日申报量', fmt(sum(total, 'real')), '吨'],
        ])
      : kpis([
          ['产废点', rows.length, '个', 'MapPin'],
          ['今日用水', fmt(sum(rows, 'water')), 'm³', 'Droplets'],
          ['达到提醒值', over.length, '个', 'TriangleAlert'],
          ['液位阈值', rule?.value ?? '未启用', rule ? '%' : '', 'Gauge'],
        ])
  const cols =
    page === 'profiles'
      ? [
          ['废物代码', 'code'],
          ['累计批次', 'num'],
          ['累计签收(吨)', (r) => fmt(r.got)],
          ['今日申报(吨)', (r) => fmt(r.real)],
        ]
      : page === 'theory'
        ? [
            ['试剂记录', 'count'],
            ['理论量 (吨)', (r) => (r.count ? fmt(r.theory) : '缺少记录')],
            ['申报量 (吨)', (r) => fmt(r.real)],
            ['申报减理论 (吨)', (r) => (r.count ? fmt(r.real - r.theory) : '—')],
          ]
        : [
            ['暂存点', 'storage'],
            ['用水量 (m³)', (r) => fmt(r.water)],
            [
              '液位',
              (r) =>
                `<div class="flex"><meter value="${+r.level}" min="0" max="100" high="${Math.min(100, limit)}"></meter>${esc(r.level)}%</div>`,
            ],
            ['监测状态', (r) => tag(!rule ? '未启用' : r.level >= limit ? '液位超限' : '正常')],
          ]
  return `<div class="stack">${head}${page === 'monitor' ? readings(rows, c, limit) : ''}${page === 'theory' ? '<div class="hint">以试剂台账记录的消耗量（kg）乘对应产废系数，按点位汇总并折算为吨。示例台账按当日消耗登记，需核实统计周期。</div>' : ''}${table({ title: c.titles[page], rows, filters: [['zone', '全部辖区']], columns: [['产废企业', 'company'], ['产废点', 'name'], ...cols, ['操作', (r) => `<div class="flex">${link('查看批次', 'trace/' + r.id)}${page === 'monitor' && c.can('企业经办人', '审批员') ? ghost('更新读数', () => editSite(r, c)) : ''}${c.can('企业经办人') ? ghost('申报', () => declare(c, null, r.id)) : ''}</div>`]] })}</div>`
}
function raise(c, b) {
  const org = c.data.companies.map((r) => r.name)
  form(
    '登记预警',
    [
      F('company', '关联单位', 'select', b?.company, { options: b ? [b.company] : org }),
      F('type', '预警类型', 'text', b ? '计量待核实' : ''),
      F('level', '风险等级', 'select', '中风险', { options: ['低风险', '中风险', '高风险'] }),
      F('reason', '核查事项', 'textarea', b ? '批次 ' + b.id + ' 的计量记录需核对。' : ''),
    ],
    (v) =>
      c.act('save', 'alerts', '', {
        ...v,
        batch: b?.id || '',
        zone: c.data.companies.find((i) => i.name === v.company)?.zone,
      }),
  )
}
export function alertDetail(r, c) {
  const b = c.data.batches.find((b) => b.id === r.batch)
  const review = r.status === '复核中',
    done = r.status === '已办结'
  const process = (action, title) =>
    form(
      title,
      [
        ...(action === 'inspect' ? [F('owner', '核查人', 'text', r.owner || '')] : []),
        note(
          { inspect: '现场核查记录及依据', close: '复核结论与归档依据', return: '退回原因及补证要求' }[
            action
          ],
        ),
      ],
      (v) => c.act(action, 'alerts', r.id, v),
      title,
    )
  modal(
    '工单核查　' + r.id,
    `<div class="bar"><h3>${esc(r.type)}　${tag(r.level)}</h3>${tag(r.status)}</div>
 ${kv([
   ['关联单位', r.company],
   ['辖区', r.zone],
   ['核查人', r.owner],
   ['关联批次', r.batch],
 ])}<p>${esc(r.reason)}</p>
 ${b ? quantities(b) + `<div class="bar">处置回执　${esc(b.receipt || '尚未登记')}${ghost('查看原始记录', () => c.detail(b.id))}</div>` + attachments(b) : ''}
 ${listHistory(r.events)}
 <div class="flex end">${done ? '' : review ? (c.can('复核员') ? btn('退回补证', () => process('return', '退回补证')) + btn('复核归档', () => process('close', '复核归档'), 'primary') : '请由复核员办理') : c.can('核查员') ? btn('提交核查记录', () => process('inspect', '提交核查'), 'primary') : '请由核查员办理'}</div>`,
  )
}
function risks(page, c) {
  const rows = [...c.data.alerts]
  if (page === 'review') rows.sort((a, b) => Number(b.status === '复核中') - Number(a.status === '复核中'))
  const head = kpis(
    ['待核查', '待补证', '复核中', '已办结'].map((t) => [
      t,
      rows.filter((r) => r.status === t).length,
      '单',
      'ClipboardCheck',
    ]),
  )
  return `<div class="stack">${head}${table({
    title: c.titles[page],
    rows,
    actions: c.can('核查员') ? btn(icon('Plus') + '登记预警', () => raise(c), 'primary') : '',
    filters: [
      ['status', '全部状态'],
      ['level', '风险等级'],
      ['zone', '全部辖区'],
    ],
    columns: [
      ['工单编号', 'id'],
      ['时间', stamp],
      ['关联单位', 'company'],
      ['类型', 'type'],
      ['风险', (r) => tag(r.level)],
      ['触发条件', (r) => `<span class="cellText" title="${esc(r.reason)}">${esc(r.reason)}</span>`],
      ['状态', (r) => tag(r.status)],
      ['操作', (r) => ghost(r.status === '已办结' ? '查看记录' : '进入核查', () => c.alert(r))],
    ],
  })}</div>`
}
function validate(page, c) {
  const d = c.data
  const rows = d.batches
    .filter((b) => page === 'anomalies' || b.handover != null)
    .map((b) => {
      const peers = d.batches.filter((x) => x.date < b.date && x.code === b.code && x.received != null)
      const sorted = peers.map((x) => Math.abs(+x.amount - b.amount)).sort((a, b) => a - b)
      const score = sorted.length >= 3 && +b.amount > 0 ? sorted[2] / b.amount : null
      const gap = delta(b)
      const flag =
        gap != null && gap !== 0
          ? '交接签收偏差'
          : page === 'anomalies'
            ? score == null
              ? '样本不足'
              : score > 0.35
                ? '申报量异常线索'
                : '未发现偏差'
            : gap == null
              ? '待签收校验'
              : '数量一致'
      return { ...b, score, flag, peers: peers.length }
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0))
  const checked = rows.filter((r) => delta(r) != null)
  const intro =
    page === 'anomalies'
      ? '本地近邻检测（K=3）按废物代码匹配历史已签收样本。第 3 近邻的申报量差距占本次申报量超过 35% 时标记线索。仅供演示，结论由人工核实。'
      : page === 'variance'
        ? '按同批次的交接净重减签收净重，绝对偏差率以交接量为分母。缺少签收记录时不计算差值。'
        : '核对申报、交接、签收和处置数量。未接入同步液位、流量和定位原始数据，缺测项保留为空。'
  const cols =
    page === 'anomalies'
      ? [
          ['历史样本', 'peers'],
          ['相对距离', (r) => (r.score == null ? '—' : (r.score * 100).toFixed(1) + '%')],
        ]
      : [
          ['交接 (吨)', (r) => fmt(r.handover)],
          ['签收 (吨)', (r) => fmt(r.received)],
          ...(page === 'cross'
            ? [['处置 (吨)', (r) => fmt(r.disposed)]]
            : [
                ['差额 (吨)', (r) => fmt(delta(r))],
                ['偏差率', pct],
              ]),
        ]
  return `<div class="stack">${kpis([
    ['参与分析', rows.length, '批'],
    ['已完成签收', checked.length, '批'],
    ['计量偏差', checked.filter((r) => delta(r) !== 0).length, '批'],
  ])}<div class="hint">${esc(intro)}</div>${table({
    title: c.titles[page],
    rows,
    filters: [
      ['flag', '全部结果'],
      ['zone', '全部辖区'],
    ],
    columns: [
      ['批次编号', 'id'],
      ['企业', 'company'],
      ['申报 (吨)', (r) => fmt(r.amount)],
      ...cols,
      ['核对结果', (r) => tag(r.flag)],
      [
        '操作',
        (r) => {
          const issue = d.alerts.find((a) => a.batch === r.id)
          return (
            ghost('证据', () => c.detail(r.id)) +
            (issue
              ? ghost('工单', () => c.alert(issue))
              : c.can('核查员')
                ? ghost('转核查', () => raise(c, r))
                : '')
          )
        },
      ],
    ],
  })}</div>`
}
export function renderBusiness(page, c) {
  if (['batches', 'trace', 'manifests', 'approval'].includes(page)) return batches(page, c)
  if (['monitor', 'profiles', 'theory'].includes(page)) return monitor(page, c)
  if (['alerts', 'review'].includes(page)) return risks(page, c)
  if (['cross', 'variance', 'anomalies'].includes(page)) return validate(page, c)
  return records(page, c)
}
