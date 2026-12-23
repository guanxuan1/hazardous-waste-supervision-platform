import type { Company, Dataset, Row } from '../supervision/api/supervision.api'
import type { Order } from './trace-stages'

type Filing = Row & {
  kind: string
  company: string
  parent?: string
  year?: string
  destination?: string
  street?: string
  industry?: string
  waterType?: string
  pollutants?: string
  amount?: number
  limit?: number
  events?: Order['events']
}
type Entity = Company & { address?: string; phone?: string; legalPerson?: string; contact?: string }
export const title = '表1  零散工业废水年度计划转移申报表'
export const note = '（注：企业需确保本申报表填写的内容是完整、真实、准确的）'
export type Cell = { text: string; span: number; label: boolean }
const cell = (text = '', span = 1, label = false): Cell => ({ text, span, label })
const row = (label: string, value?: string, span = 2) => [cell(label, span, true), cell(value, 4 - span)]
const only = <T>(rows: T[]) => (rows.length === 1 ? rows[0] : undefined)
const checkbox = (checked: boolean, text: string) => (checked ? '☑ ' : '□ ') + text
const options = (value?: boolean) =>
  checkbox(value === true, '是') + '　　　　' + checkbox(value === false, '否')
export function declaration(b: Order, data: Pick<Dataset, 'companies' | 'dossiers'>, demo: boolean) {
  const c = only(data.companies.filter((r) => r.name === b.company)) as Entity | undefined
  const docs = (data.dossiers as Filing[]).filter((r) => r.company === b.company)
  // A batch has no plan foreign key. Do not resolve ambiguous matches or infer annual tonnage from a batch.
  const plan = only(
    docs.filter(
      (r) =>
        r.kind === 'annual' &&
        String(r.year) === b.date.slice(0, 4) &&
        r.destination === b.destination &&
        !!b.destination &&
        r.status !== '草稿',
    ),
  )
  const filing = only(
    docs.filter(
      (r) => r.kind === 'filing' && r.status === '通过审核' && (!plan || r.waterType === plan.waterType),
    ),
  )
  const contract = plan && docs.find((r) => r.id === plan.parent && r.kind === 'agreement')
  const kind = plan?.waterType || filing?.waterType
  const water = ['有机废水', '酸碱废水', '重金属类废水', '含油废水', '其他'].map((t) =>
    checkbox(t === kind, t),
  )
  const submitted = plan?.events
    ?.filter((e) => /提交|审核中/.test(e.action))
    .at(-1)
    ?.time.slice(0, 10)
  const rows = [
    row('企业（单位）名称', b.company, 1),
    row('单位地址', c?.address, 1),
    [cell('法定代表人', 1, true), cell(c?.legalPerson), cell('所属镇街', 1, true), cell(filing?.street)],
    [
      cell('联系人', 1, true),
      cell(c?.contact),
      cell('联系电话', 1, true),
      cell(c?.phone?.includes('*') ? '' : c?.phone),
    ],
    row('行业类别', filing?.industry, 1),
    row('零散工业废水类别', water.slice(0, 3).join('  ') + '\n' + water.slice(3).join('  ')),
    row('零散工业废水主要污染物', plan?.pollutants),
    row('零散工业废水年度计划转移量（吨）', plan?.amount?.toString()),
    row(
      '是否超出环评批复量要求',
      options(plan?.amount != null && plan.limit != null ? plan.amount > plan.limit : undefined),
    ),
    row('是否已签订委托处理合同', options(contract ? true : undefined)),
    row('零散工业废水拟转移去向', plan?.destination),
    row(
      '申报时间',
      submitted ? submitted.replace('-', ' 年 ').replace('-', ' 月 ') + ' 日' : '　　　年　　月　　日',
    ),
  ]
  const source =
    (demo ? '演示数据 · ' : '') +
    b.id +
    ' · ' +
    (plan
      ? '同企业、年度及去向匹配 ' + plan.id + '（' + plan.status + '）'
      : '未匹配唯一年度计划，空白项待补充')
  return { rows, source }
}
