import { platformTable } from '../platform-table.js'
import { suggested } from '../../registry/record-fields.js'

const interfaces = {
  key: 'interfaces',
  title: '接口',
  editors: ['运维员'],
  statuses: ['未接入', '待联调', '停用'],
  fields: [
    { key: 'name', label: '接口名称' },
    suggested('type', '业务类型', ({ interfaces }) => interfaces.map((r) => r.type)),
    { key: 'endpoint', label: '接口地址', required: false },
    { key: 'note', label: '备注', type: 'textarea', required: false },
  ],
}

export default function InterfacesPage(context) {
  return platformTable(context, interfaces, {
    note: '接口登记仅保存联调信息，不会向外部发送数据。请勿填写令牌或密码。',
  })
}
