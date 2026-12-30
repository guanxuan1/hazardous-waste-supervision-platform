export const staffRoles = ['企业经办人', '审批员', '调度员', '驾驶员', '处置员', '核查员', '复核员', '运维员']

export function companyField(label, type, key = 'company') {
  return {
    key,
    label,
    type: 'select',
    options: ({ companies }) => companies.filter((row) => !type || row.type === type).map((row) => row.name),
  }
}

export const suggested = (key, label, options, extra) => ({
  key,
  label,
  options,
  type: 'select',
  allowOther: true,
  ...extra,
})

export function formFields(record, row, data, actorName, demoJurisdiction) {
  const zones = [...new Set([...(data.companies || []).map(r => r.zone), row.zone].filter(Boolean))]
  const fields = [
    ...record.fields,
    ...(demoJurisdiction ? [] : [{ key: 'zone', label: '辖区', type: zones.length ? 'select' : 'text', options: zones }]),
    { key: 'status', label: '状态', type: 'select', options: record.statuses },
  ]
  const controls = fields.map((field) => {
    const options = typeof field.options === 'function' ? field.options(data, row, actorName) : field.options
    return {
      required: true,
      ...field,
      options,
      value: row[field.key] ?? (field.allowOther ? '' : (options?.[0] ?? '')),
    }
  })
  if (demoJurisdiction) controls.push({ key: 'jurisdiction', label: '所属辖区', value: demoJurisdiction, displayOnly: true })
  return controls
}
