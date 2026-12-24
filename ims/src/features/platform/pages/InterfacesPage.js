import { platformTable } from '../platform-table.js'
import { interfaces } from '../resources.js'

export default function InterfacesPage(context) {
  return platformTable(context, interfaces, {
    note: '接口登记仅保存联调信息，不会向外部发送数据。请勿填写令牌或密码。',
  })
}
