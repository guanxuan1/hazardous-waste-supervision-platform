import { recordTable } from '../../registry/record-table.js'

const logs = {
  key: 'logs',
  title: '日志',
  fields: [
    { key: 'time', label: '操作时间' },
    { key: 'account', label: '账号' },
    { key: 'role', label: '操作岗位' },
    { key: 'action', label: '操作' },
    { key: 'target', label: '业务编号' },
    { key: 'note', label: '操作记录' },
  ],
}

export default function LogsPage(context) {
  return recordTable(context, logs, {
    filters: [['role', '全部岗位']],
  })
}
