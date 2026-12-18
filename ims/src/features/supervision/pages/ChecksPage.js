import { inspectionCards } from '../check-cards.js'
import { btn, form, icon, toast } from '../../../components/operations/ui.js'
import { recordTable } from '../../registry/record-table.js'
import { checks } from '../../registry/resources/checks.js'

function drawCheck(context) {
  const pick = (rows) => rows[Math.floor(Math.random() * rows.length)]
  const org = pick(context.data.companies.filter((row) => row.status === '正常'))
  const staffPool = context.data.users.filter((row) => row.role === '核查员' && row.status === '启用')
  if (!org || !staffPool.length) return toast('请先维护正常企业和启用的核查员')
  const owner = pick(staffPool)
  form(
    '随机抽取检查对象与人员',
    [
      {
        key: 'name',
        label: '检查项目',
        value: '随机现场检查',
        required: true,
        type: 'select',
        options: context.data.checks.map((r) => r.name),
        allowOther: true,
      },
      {
        key: 'note',
        label: '检查重点',
        type: 'textarea',
        required: true,
        hint: '抽中单位　' + org.name + '　　检查人员　' + owner.name,
      },
    ],
    (values) =>
      context.act('save', 'checks', '', {
        ...values,
        company: org.name,
        zone: org.zone,
        owner: owner.name,
        status: '待检查',
      }),
    '创建检查任务',
  )
}

export default function ChecksPage(context) {
  return recordTable(context, checks, {
    byZone: true,
    cards: inspectionCards,
    initialStatus: context.pageId === 'queued' ? '待检查' : undefined,
    actions: () => btn(icon('Shuffle') + '随机抽取', () => drawCheck(context), 'primary'),
    note: '从正常企业和启用的核查员中分别抽取，确认后可在移动执法中办理。',
  })
}
