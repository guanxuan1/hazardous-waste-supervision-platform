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
  toast,
} from '../../components/operations/ui.js'

const zones = ['东部园区', '西部园区', '北部园区']
const active = ['正常', '停用'],
  enabled = ['启用', '停用']
const staff = ['企业经办人', '审批员', '调度员', '驾驶员', '处置员', '核查员', '复核员', '运维员']
const def = {
  companies: [
    '企业',
    ['审批员'],
    active,
    'name:企业名称 type:单位类型 contact:联系人 phone:联系电话 address:地址',
  ],
  sites: [
    '产废点',
    ['审批员', '企业经办人'],
    active,
    'name:产废点 company:所属企业 storage:暂存点 code:废物代码 capacity:容积(m³) level:液位(%) water:今日用水(m³)',
  ],
  vehicles: [
    '车辆',
    ['调度员'],
    ['在线', '离线'],
    'plate:车牌号 driver:驾驶员 capacity:核载(吨) codes:可收运代码 expiry:资质到期日',
  ],
  people: [
    '人员',
    ['审批员'],
    active,
    'name:姓名 role:岗位 company:所属单位 phone:联系电话 expiry:资质到期日',
  ],
  devices: [
    '设备',
    ['运维员'],
    ['在线', '离线', '维护中'],
    'name:设备名称 type:设备类型 company:所属单位 site:安装位置 reading:最新读数 unit:单位 calibration:上次校准 note:维护记录',
  ],
  wastes: ['废物类别', ['审批员'], enabled, 'name:废物名称 code:废物代码 category:废物类别 package:包装方式'],
  contracts: [
    '合同',
    ['审批员'],
    ['生效中', '已到期', '已终止'],
    'name:合同名称 company:产废企业 destination:处置单位 expiry:有效期至',
  ],
  reagents: [
    '试剂记录',
    ['企业经办人'],
    active,
    'name:试剂名称 company:产废企业 site:产废点 usage:消耗量(kg) factor:产废系数',
  ],
  checks: [
    '检查任务',
    ['核查员'],
    ['待检查', '检查中', '已完成'],
    'name:检查项目 company:检查对象 owner:检查人员 note:现场记录',
  ],
  messages: [
    '协同消息',
    ['企业经办人', '核查员'],
    ['已发送', '待回复', '已回复'],
    'name:主题 company:单位 content:消息内容 reply:回复',
  ],
  reports: [
    '报送记录',
    ['企业经办人'],
    ['草稿', '待审核', '已报送'],
    'name:报表名称 company:申报单位 period:统计月份 note:报送内容',
  ],
  interfaces: [
    '接口',
    ['运维员'],
    ['未接入', '待联调', '停用'],
    'name:接口名称 type:业务类型 endpoint:接口地址 note:备注',
  ],
  models: [
    '模型',
    ['运维员'],
    ['启用', '停用', '未接入'],
    'name:模型名称 type:类型 version:模型版本 note:用途',
  ],
  rules: [
    '规则',
    ['运维员'],
    ['启用', '停用', '待配置'],
    'name:规则名称 type:适用场景 value:阈值 unit:单位 version:版本',
  ],
  users: ['岗位账号', [], enabled, 'name:姓名 account:账号 role:岗位 company:所属机构'],
  logs: [
    '日志',
    [],
    [],
    'time:操作时间 account:账号 role:操作岗位 action:操作 target:业务编号 note:操作记录',
  ],
}
const alias = {
  storage: 'sites',
  maintenance: 'devices',
  mobile: 'checks',
  monitor: 'sites',
  profiles: 'sites',
}
const cols = (k) => def[k][3].split(' ').map((s) => s.split(':'))
export function resourceDetail(k, row, c) {
  const [title, roles] = def[k],
    editable = k !== 'logs' && c.can(...roles)
  const history = c.data.logs.filter((l) => l.target === row.id)
  modal(
    title + '详情',
    `<div class="bar"><h3>${esc(row.name || row.id)}</h3>${tag(row.status)}</div>${kv([['编号', row.id], ['所属区域', row.zone], ...cols(k).map(([key, text]) => [text, row[key]])])}
 ${
   history.length
     ? '<h3>变更记录</h3>' +
       history
         .slice(0, 5)
         .map((r) => '<p class="hint">' + esc([r.time, r.role, r.action, r.note].join('　')) + '</p>')
         .join('')
     : ''
 }
 <div class="flex end">${k === 'companies' || k === 'sites' ? link('关联批次', 'trace/' + row.id) : ''}${editable ? btn('编辑', () => edit(k, row, c), 'primary') : ''}</div>`,
  )
}
function edit(k, r, c, forceCreate = false) {
  const [title, , statuses] = def[k],
    d = c.data
  const companyNames = d.companies
    .filter((i) => !['sites', 'reagents', 'contracts'].includes(k) || i.type === '产废企业')
    .map((i) => i.name)
  const options = {
    status: statuses,
    zone: zones,
    role: k === 'users' ? ['演示管理员', ...staff] : staff,
    company: k !== 'users' ? companyNames : null,
    destination: d.companies.filter((i) => i.type === '处置单位').map((i) => i.name),
    type: k === 'companies' ? ['产废企业', '处置单位'] : null,
    code: k === 'sites' ? d.wastes.map((i) => i.code) : null,
    site: k === 'reagents' ? d.sites.map((i) => i.name) : null,
  }
  const labels = [...cols(k), ['zone', '辖区'], ['status', '状态']]
  const fields = labels.map(([key, label]) => {
    let type = options[key]
      ? 'select'
      : ['expiry', 'calibration'].includes(key)
        ? 'date'
        : ['capacity', 'factor', 'usage', 'level', 'water', 'value'].includes(key)
          ? 'number'
          : ['content', 'note', 'reply'].includes(key)
            ? 'textarea'
            : key === 'period'
              ? 'month'
              : 'text'
    return {
      key,
      label,
      type,
      options: options[key],
      value: r[key] ?? options[key]?.[0] ?? '',
      min: type === 'number' ? 0 : undefined,
      max: key === 'level' ? 100 : undefined,
      required: !['note', 'unit', 'reading', 'reply', 'endpoint', 'calibration'].includes(key),
      hint:
        key === 'codes'
          ? '多个代码用英文逗号分隔'
          : key === 'factor'
            ? '每消耗 1 kg 试剂对应的理论产废量（kg）'
            : undefined,
    }
  })
  const f = form(
    (r.id ? '编辑' : '新增') + title,
    fields,
    async (v) => {
      if (k === 'vehicles') v.name = v.plate
      if (k === 'reagents' && !d.sites.some((i) => i.name === v.site && i.company === v.company))
        throw Error('请核对企业和产废点的归属')
      if (k === 'checks' && v.status === '已完成' && !v.note) throw Error('请补充现场检查记录')
      if (k === 'messages' && v.reply) v.status = '已回复'
      await c.act('save', k, forceCreate ? '' : r.id || '', v)
    },
    '保存',
  )
  if (f.elements.company && k !== 'users') {
    const update = () => {
      const co = f.elements.company.value
      const z = d.companies.find((i) => i.name === co)?.zone
      if (z) f.elements.zone.value = z
      if (k === 'reagents') {
        const opts = d.sites.filter((i) => i.company === co)
        f.elements.site.innerHTML = opts
          .map((i) => `<option ${r.site === i.name ? 'selected' : ''}>${esc(i.name)}</option>`)
          .join('')
      }
    }
    f.elements.company.onchange = update
    if (!r.id || k === 'reagents') update()
  }
}
function remove(k, r, c) {
  modal(
    '删除确认',
    `<p>确认删除「${esc(r.name)}」？已关联业务的记录可能无法删除。</p><div class="flex end">${btn('取消', close)}${btn(
      '确认删除',
      async () => {
        await c.act('delete', k, r.id)
        close()
      },
      'danger',
    )}</div>`,
  )
}
function drawCheck(c) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)]
  const org = pick(c.data.companies.filter((r) => r.status === '正常'))
  const staffPool = c.data.users.filter((r) => r.role === '核查员' && r.status === '启用')
  if (!org || !staffPool.length) return toast('请先维护正常企业和启用的核查员')
  const owner = pick(staffPool)
  form(
    '随机抽取检查对象与人员',
    [
      { key: 'name', label: '检查项目', value: '随机现场检查', required: true },
      {
        key: 'note',
        label: '检查重点',
        type: 'textarea',
        required: true,
        hint: '抽中单位　' + org.name + '　　检查人员　' + owner.name,
      },
    ],
    (v) =>
      c.act('save', 'checks', '', {
        ...v,
        company: org.name,
        zone: org.zone,
        owner: owner.name,
        status: '待检查',
      }),
    '创建检查任务',
  )
}
export function records(page, c) {
  const k = alias[page] || page
  const [title, roles] = def[k],
    d = c.data,
    rows = d[k]
  const editOK = k !== 'logs' && c.can(...roles)
  const heading = c.titles[page]
  let columns = cols(k).map(([key, t]) => [
    t,
    (r) =>
      `<span class="cellText" title="${esc(r[key])}">${esc(r[key] || r[key] === 0 ? r[key] : '—')}</span>`,
  ])
  const includeZone = ['companies', 'devices', 'sites', 'contracts', 'people', 'vehicles', 'checks'].includes(
    k,
  )
  if (page === 'storage')
    columns = [
      ['暂存点', 'storage'],
      ['产废点', 'name'],
      ['所属单位', 'company'],
      ['容量 (m³)', 'capacity'],
      ['剩余容积 (m³)', (r) => fmt((r.capacity * (100 - r.level)) / 100)],
      ['液位', (r) => tag(r.level + '%')],
    ]
  if (includeZone) columns.splice(1, 0, ['辖区', 'zone'])
  const update = (r) =>
    btn(
      page === 'maintenance' ? '维护' : page === 'mobile' ? '现场记录' : '编辑',
      () => edit(k, r, c),
      'ghost',
    )
  const actions =
    k === 'checks' && page === 'checks'
      ? btn(icon('Shuffle') + '随机抽取', () => drawCheck(c), 'primary')
      : btn(icon('Plus', 16) + '新增' + title, () => edit(k, {}, c), 'primary')
  const note = {
    users: '启用账号可在右上角切换，办理权限随岗位变化。演示环境未接入身份认证。',
    models: '这里维护模型登记信息。异常研判仅显示本地计算结果，未接入外部模型服务。',
    interfaces: '接口登记仅保存联调信息，不会向外部发送数据。请勿填写令牌或密码。',
    reports: '报送流程在本机演示，不向外部监管系统提交。',
    rules: '液位达到阈值或计量差额超过设定吨数时自动预警。停用后保留历史工单，其他规则仅登记。',
    checks: '从正常企业和启用的核查员中分别抽取，确认后可在移动执法中办理。',
    maintenance: '记录维护过程和校准日期。设备离线会生成预警，恢复后仍需核查。',
  }[page]
  let head = note ? `<div class="hint">${icon('Info', 16)}${note}</div>` : ''
  if (k === 'companies' || k === 'devices' || k === 'vehicles' || k === 'sites') {
    const [a, b] =
      k === 'companies' ? ['产废企业', '处置单位'] : k === 'sites' ? ['正常', '停用'] : ['在线', '离线']
    head =
      kpis([
        [title + '总数', rows.length, '', 'Layers'],
        ...[a, b].map((x) => [
          x,
          rows.filter((r) => r.status === x || r.type === x).length,
          '',
          x === a ? 'CircleCheck' : 'Activity',
        ]),
        ['覆盖园区', new Set(rows.map((r) => r.zone)).size, '个', 'MapPin'],
      ]) + head
  }
  if (page === 'mobile')
    return `<div class="stack">${head}<div class="tiles">${
      rows
        .map(
          (r) =>
            `<article class="panel stack"><div class="bar"><h3>${esc(r.name)}</h3>${tag(r.status)}</div><p>${esc(r.company)}</p>${kv(
              [
                ['检查人员', r.owner],
                ['辖区', r.zone],
              ],
            )}<p class="muted">${esc(r.note)}</p><div class="flex">${btn('查看任务', () => resourceDetail(k, r, c))}${editOK ? update(r) : ''}</div></article>`,
        )
        .join('') || '<div class="empty">暂无检查任务</div>'
    }</div></div>`
  return `<div class="stack">${head}${table({ title: heading, rows, actions: editOK ? actions : '', columns: [...columns, ['状态', (r) => tag(r.status)], ['操作', (r) => `<div class="flex">${btn('详情', () => resourceDetail(k, r, c), 'ghost')}${editOK ? update(r) : ''}${editOK && c.role === '演示管理员' && r.account !== 'demo00' ? btn('删除', () => remove(k, r, c), 'ghost warn') : ''}</div>`]], filters: [...(includeZone ? [['zone', '全部辖区']] : []), ['status', '全部状态'], ...(k === 'logs' ? [['role', '全部岗位']] : [])] })}</div>`
}
export function editSite(r, c) {
  edit('sites', r, c)
}
