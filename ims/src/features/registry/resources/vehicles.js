import { suggested } from '../record-fields.js'
import { driverNames } from '../../shared/record-controls.js'

export const vehicles = {
  key: 'vehicles',
  title: '车辆',
  editors: ['调度员'],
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
    suggested('team', '所属班组', ({ vehicles }) => vehicles.map((r) => r.team), { required: false }),
    { key: 'codes', label: '可收运代码', full: true, hint: '从下拉框逐个添加，也可用英文逗号分隔填写。' },
    { key: 'expiry', label: '资质到期日', type: 'date' },
  ],
  onEdit({ codes }, row, { wastes }) {
    const picker = document.createElement('select')
    picker.setAttribute('aria-label', '添加可收运代码')
    picker.add(new Option('选择废物代码', ''))
    for (const item of wastes.filter((r) => r.status === '启用')) {
      picker.add(new Option(item.code + ' · ' + item.name, item.code))
    }
    picker.onchange = () => {
      const selected = codes.value.split(/[,，、;；\s]+/).filter(Boolean)
      if (picker.value && !selected.includes(picker.value))
        codes.value = [...selected, picker.value].join(',')
      picker.value = ''
    }
    codes.before(picker)
  },
  beforeSave(values) {
    values.name = values.plate
  },
}
