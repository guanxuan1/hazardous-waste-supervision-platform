import { suggested } from '../record-fields.js'
import { driverNames } from '../../shared/record-controls.js'

export const vehicles = {
  key: 'vehicles',
  title: '车辆',
  editors: ['运维员','调度员'],
  statuses: ['在线', '离线'],
  fields: [
    { key: 'plate', label: '车牌号' },
    suggested('driver', '驾驶员', driverNames),
    { key: 'capacity', label: '核载(吨)', type: 'number', min: 0 },
    { key: 'volume', label: '车辆容积（m³）', type: 'number', min: 0.001, step: 0.001, required: false },
    { key: 'availableFrom', label: '可用开始时间', type: 'time', required: false },
    { key: 'availableTo', label: '可用结束时间', type: 'time', required: false },
    { key: 'licence', label: '道路运输证号', required: false },
    suggested(
      'tracker',
      '定位设备编号（登记）',
      ({ devices }) => devices.filter((r) => /定位|GPS/i.test(r.type)).map((r) => r.id),
      { required: false },
    ),
    { key: 'meterId', label: '车载计量设备', type: 'select', required: false,
      options: ({ devices }) => devices.filter(r=>/称重|流量|地磅|液位/.test(r.type)).map(r=>({value:r.id,label:r.id+' · '+r.name})) },
    suggested('team', '所属班组', ({ vehicles }) => vehicles.map((r) => r.team), { required: false }),
    { key: 'expiry', label: '资质到期日', type: 'date' },
  ],
  beforeSave(values) {
    values.name = values.plate
  },
}
