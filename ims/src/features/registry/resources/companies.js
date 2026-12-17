export const companies = {
  key: 'companies',
  title: '企业',
  editors: ['审批员'],
  statuses: ['正常', '停用'],
  trace: true,
  fields: [
    { key: 'name', label: '企业名称' },
    { key: 'type', label: '单位类型', type: 'select', options: ['产废企业', '处置单位'] },
    { key: 'contact', label: '联系人' },
    { key: 'phone', label: '联系电话' },
    { key: 'address', label: '地址' },
  ],
}
