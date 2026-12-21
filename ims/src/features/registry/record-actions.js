import { btn, close, esc, form, kv, link, modal, tag } from '../../components/operations/ui.js'
import { formFields } from './record-fields.js'

// An empty list allows only the demo administrator. Omitting editors makes the resource read-only.
export function canEdit(record, context) {
  return Boolean(record.editors && context.can(...record.editors))
}

export function editRecord(record, row, context) {
  if (!canEdit(record, context)) return
  const { data } = context
  const fields = formFields(record, row, data, context.actorName)
  if (context.role === '企业经办人') {
    const company = fields.find((field) => field.key === 'company')
    if (company) {
      company.options = [context.actorCompany]
      company.value = context.actorCompany
    }
  }
  const editor = form(
    (row.id ? '编辑' : '新增') + record.title,
    fields,
    async (values) => {
      record.beforeSave?.(values, data)
      await context.act('save', record.key, row.id || '', values)
    },
    '保存',
  )
  record.onEdit?.(editor.elements, row, data)
  const { company, zone } = editor.elements
  if (company?.type !== 'select-one') return
  function updateCompany() {
    const selected = data.companies.find((item) => item.name === company.value)
    if (selected?.zone) zone.value = selected.zone
    record.onCompanyChange?.(editor.elements, row, data)
  }
  company.addEventListener('change', updateCompany)
  if (!row.id) updateCompany()
  else record.onCompanyChange?.(editor.elements, row, data)
}

export function showRecord(record, row, context) {
  const history = context.data.logs.filter((log) => log.target === row.id).slice(0, 5)
  const details = kv([
    ['编号', row.id],
    ['所属区域', row.zone],
    ...(row.scenario === 'dongguan'
      ? [
          ['镇街', row.town],
          ['模拟经纬度', [row.longitude, row.latitude].join(', ')],
        ]
      : []),
    ...record.fields.map(({ key, label }) => [label, row[key]]),
  ])
  const changes = history.length
    ? '<h3>变更记录</h3>' +
      history
        .map((r) => '<p class="hint">' + esc([r.time, r.role, r.action, r.note].join('　')) + '</p>')
        .join('')
    : ''
  const trace = record.trace ? link('关联批次', 'trace/' + row.id) : ''
  const edit = canEdit(record, context) ? btn('编辑', () => editRecord(record, row, context), 'primary') : ''
  modal(
    record.title + '详情',
    `<div class="bar"><h3>${esc(row.name || row.id)}</h3>${tag(row.status)}</div>${details}
 ${changes}
 <div class="flex end">${trace}${edit}</div>`,
  )
}

export function removeRecord(record, row, context) {
  modal(
    '删除确认',
    `<p>确认删除「${esc(row.name)}」？已关联业务的记录可能无法删除。</p><div class="flex end">${btn('取消', close)}${btn(
      '确认删除',
      async () => {
        await context.act('delete', record.key, row.id)
        close()
      },
      'danger',
    )}</div>`,
  )
}
