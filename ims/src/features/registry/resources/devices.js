import { companyField, suggested } from '../record-fields.js'
import { setChoices } from '../../../components/operations/form.js'

export const devices = {
  key: 'devices',
  title: '设备',
  editors: ['运维员'],
  statuses: ['在线', '离线', '维护中'],
  fields: [
    { key: 'name', label: '设备名称' },
    { key:'type',label:'设备类型',type:'select',options:['液位计','流量计','视频监控','电子地磅','车载称重','定位设备'] },
    companyField('所属单位'),
    suggested('site', '关联站点、车牌或安装位置', []),
    { key: 'reading', label: '最新读数', required: false },
    suggested(
      'unit',
      '单位',
      ({ devices }) => ['%', 'm³', '吨', 'kg', ...devices.map((r) => r.unit)],
      { required: false },
    ),
    { key: 'calibration', label: '上次校准', type: 'date', required: false },
    { key: 'note', label: '维护记录', type: 'textarea', required: false },
  ],
  onCompanyChange({ company, site }, row, data) {
    const places = [...data.sites, ...data.devices]
      .filter((item) => item.company === company.value)
      .map((item) => item.site || item.name)
    const plates = data.vehicles.filter(v=>!v.carrier || v.carrier===company.value).map(v=>v.plate)
    setChoices(site, [...places,...plates], row.company === company.value ? row.site : '')
  },
}
