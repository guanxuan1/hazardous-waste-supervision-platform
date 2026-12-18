import { companyField, suggested } from '../record-fields.js'
import { setChoices } from '../../../components/operations/form.js'

export const devices = {
  key: 'devices',
  title: '设备',
  editors: ['运维员'],
  statuses: ['在线', '离线', '维护中'],
  fields: [
    { key: 'name', label: '设备名称' },
    suggested('type', '设备类型', ({ devices }) => ['液位计', '水表', ...devices.map((r) => r.type)]),
    companyField('所属单位'),
    suggested('site', '安装位置', []),
    { key: 'reading', label: '最新读数', required: false },
    suggested(
      'unit',
      '单位',
      ({ devices }) => ['%', 'm³', '吨', 'kg', 'kWh', ...devices.map((r) => r.unit)],
      { required: false },
    ),
    { key: 'calibration', label: '上次校准', type: 'date', required: false },
    { key: 'note', label: '维护记录', type: 'textarea', required: false },
  ],
  onCompanyChange({ company, site }, row, data) {
    const places = [...data.sites, ...data.devices]
      .filter((item) => item.company === company.value)
      .map((item) => item.site || item.name)
    setChoices(site, places, row.company === company.value ? row.site : '')
  },
}
