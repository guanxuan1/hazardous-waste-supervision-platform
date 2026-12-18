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

export function formFields(record, row, data, actorName) {
  const fields = [
    ...record.fields,
    { key: 'zone', label: '辖区', type: 'select', options: ['东部园区', '西部园区', '北部园区'] },
    { key: 'status', label: '状态', type: 'select', options: record.statuses },
  ]
  return fields.map((field) => {
    const options = typeof field.options === 'function' ? field.options(data, row, actorName) : field.options
    return {
      required: true,
      ...field,
      options,
      value: row[field.key] ?? (field.allowOther ? '' : (options?.[0] ?? '')),
    }
  })
}
