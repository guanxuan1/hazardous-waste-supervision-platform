import { suggested } from '../record-fields.js'

export const companies = {
  key: 'companies',
  title: '企业',
  editors: ['审批员'],
  statuses: ['正常', '停用'],
  trace: true,
  fields: [
    { key: 'name', label: '企业名称' },
    { key: 'type', label: '单位类型', type: 'select', options: ['产废企业', '处置单位'] },
    suggested('contact', '联系人', ({ people }) =>
      people.filter((p) => p.status === '正常').map((p) => p.name),
    ),
    {
      key: 'phone',
      label: '企业认证联系电话',
      hint: '请核实登记号码，企业首次登录时用作初始密码。原号码已隐藏，保留星号表示不修改。',
    },
    { key: 'address', label: '地址' },
  ],
  onEdit({ contact, phone }, row, data) {
    contact.addEventListener('change', () => {
      const candidates = data.people.filter((p) => p.status === '正常' && p.name === contact.value)
      phone.value =
        row.contact === contact.value
          ? row.phone
          : candidates.length === 1 && !candidates[0].phone?.includes('*')
            ? candidates[0].phone
            : ''
    })
  },
}
