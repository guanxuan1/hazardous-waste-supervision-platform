export const vehicles = {
  key: 'vehicles',
  title: '车辆',
  editors: ['调度员'],
  statuses: ['在线', '离线'],
  fields: [
    { key: 'plate', label: '车牌号' },
    { key: 'driver', label: '驾驶员' },
    { key: 'capacity', label: '核载(吨)', type: 'number', min: 0 },
    { key: 'codes', label: '可收运代码', hint: '多个代码用英文逗号分隔' },
    { key: 'expiry', label: '资质到期日', type: 'date' },
  ],
  beforeSave(values) {
    values.name = values.plate
  },
}
