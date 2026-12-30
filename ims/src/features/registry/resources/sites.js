import { companyField, suggested } from '../record-fields.js'
import { setChoices } from '../../../components/operations/form.js'

export const sites = {
  key: 'sites',
  title: '收运站点',
  editors: ['运维员'],
  statuses: ['正常', '停用'],
  trace: true,
  fields: [
    { key: 'name', label: '站点名称' },
    companyField('所属企业', '产废企业'),
    suggested('storage', '暂存点', []),
    { key: 'capacity', label: '容积(m³)', type: 'number', min: 0 },
    { key: 'level', label: '液位(%)', type: 'number', min: 0, max: 100 },
  ],
  onCompanyChange({ company, storage }, row, data) {
    const places = data.sites.filter((r) => r.company === company.value).map((r) => r.storage)
    setChoices(storage, places, row.company === company.value ? row.storage : '')
  },
}
