import { companyField, suggested } from '../../registry/record-fields.js'
import { recordTable } from '../../registry/record-table.js'

const reagents = {
  key: 'reagents',
  title: '试剂记录',
  editors: ['企业经办人'],
  statuses: ['正常', '停用'],
  fields: [
    suggested('name', '试剂名称', ({ reagents }) => reagents.map((r) => r.name)),
    companyField('产废企业', '产废企业'),
    { key: 'site', label: '产废点', type: 'select', options: ({ sites }) => sites.map((site) => site.name) },
    { key: 'usage', label: '消耗量(kg)', type: 'number', min: 0 },
    {
      key: 'factor',
      label: '产废系数',
      type: 'number',
      min: 0,
      hint: '每消耗 1 kg 试剂对应的理论产废量（kg）',
    },
  ],
  onCompanyChange({ company, site }, row, data) {
    const options = data.sites
      .filter((item) => item.company === company.value)
      .map(({ name }) => new Option(name, name, row.site === name, row.site === name))
    site.replaceChildren(...options)
  },
  beforeSave(values, data) {
    if (!data.sites.some((item) => item.name === values.site && item.company === values.company))
      throw Error('请核对企业和产废点的归属')
  },
}

export default function ReagentsPage(context) {
  return recordTable(context, reagents)
}
