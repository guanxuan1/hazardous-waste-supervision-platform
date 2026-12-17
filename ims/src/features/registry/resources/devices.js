import { companyField } from '../record-fields.js'

export const devices = {
  key: 'devices',
  title: '设备',
  editors: ['运维员'],
  statuses: ['在线', '离线', '维护中'],
  fields: [
    { key: 'name', label: '设备名称' },
    { key: 'type', label: '设备类型' },
    companyField('所属单位'),
    { key: 'site', label: '安装位置' },
    { key: 'reading', label: '最新读数', required: false },
    { key: 'unit', label: '单位', required: false },
    { key: 'calibration', label: '上次校准', type: 'date', required: false },
    { key: 'note', label: '维护记录', type: 'textarea', required: false },
  ],
}
