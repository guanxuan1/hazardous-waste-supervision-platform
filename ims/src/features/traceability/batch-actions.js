import { btn } from '../../components/operations/ui.js'
import { field, note, reviewer } from '../shared/record-controls.js'
import { canBook, canProcess } from '../logistics/domain/stages.js'

import { attributes, classify, permit, types } from '../workspace/regulation.js'

export function declare(c, original, siteId) {
  const sites = c.data.sites.filter(
    (s) => s.status === '正常' && c.data.companies.some((i) => i.name === s.company && i.status === '正常'),
  )
  if (!sites.length) throw Error('请先维护企业和产废点')
  const old = sites.find(
    (s) => s.id === siteId || (s.name === original?.site && s.company === original.company),
  )
  c.form(
    original ? '重新提交申报' : '新增产废申报',
    [
      field('siteId', '产废企业与产废点', 'select', old?.id || '', {
        full: true,
        options: sites.map((s) => ({ value: s.id, label: s.company + '　' + s.name + '　' + s.code })),
      }),
      field('objectClass','监管对象分类','select',original?.objectClass||'',{options:[types[1],types[2]],hint:'零散工业废水请用收水联单，直接排放用处理排放。'}),
      field('certainty','属性情况','select','',{options:attributes}),
      field('declarationBasis','申报依据或待鉴别原因','text','',{full:true}),
      field('amount', '申报量（吨）', 'number', original?.amount ?? '', { step: 0.001, min: 0.001 }),
      field('manifest', '联单编号（可后补）', 'text', original?.manifest || '', { required: false }),
      { ...note(original ? '重新提交说明' : '产废说明'), required: !!original },
    ],
    async ({ siteId, ...fields }) => {
      const { name, company, code, storage, zone } = sites.find((s) => s.id === siteId)
      await c.act(original ? 'resubmit' : 'save', 'batches', original?.id || '', {
        ...fields,
        company,
        site: name,
        code,
        storage,
        zone,
      })
    },
    '提交申报',
  )
}

function approve(b, c, ok) {
  c.form(
    (ok ? '审批通过' : '退回申报') + '　' + b.id,
    [reviewer(c, '审批人'), note('审批意见', ok ? '已核对企业、产废点与申报资料。' : '')],
    (v) => c.act(ok ? 'approve' : 'reject', 'batches', b.id, v),
    ok ? '确认通过' : '确认退回',
  )
}

export function canLinkManifest(c) {
  return c.can('企业经办人', '调度员', '处置员')
}

export function linkManifest(b, c) {
  c.form(
    '关联电子联单',
    [
      field('manifest', '外部联单编号', 'text', b.manifest, {
        hint: '登记外部编号、状态及重量，仅在本机核对。',
      }),
      field('manifestStatus', '外部办理状态', 'select', b.manifestStatus || '已登记', {
        options: ['已登记', '办理中', '已确认', '已退回', '已办结'],
      }),
      field('manifestWeight', '联单重量（吨）', 'number', b.manifestWeight ?? '', {
        required: false,
        min: 0.001,
        step: 0.001,
      }),
      note('登记依据'),
    ],
    (v) => c.act('link', 'batches', b.id, v),
    '保存关联',
  )
}

export function batchOps(b, c) {
  if (b.evidence?.determined===false && c.can('审批员') && b.status!=='已退回')
    return btn('核查定性',()=>classify(c,b),'primary compact')
  if (b.destination && b.evidence?.permitted===false && c.can('审批员'))
    return btn('核验资质',()=>permit(c,b),'compact')
  if (b.status === '待审批' && c.can('审批员'))
    return (
      btn('通过', () => approve(b, c, true), 'primary compact') +
      btn('退回', () => approve(b, c, false), 'ghost warn')
    )
  if (b.status === '已退回' && c.can('企业经办人')) return btn('重新申报', () => declare(c, b))
  const step = {
    已批准: ['book', '收运预约', '企业经办人'],
    待派车: ['assign', '派车', '调度员'],
    已派车: ['handover', '登记交接', '驾驶员'],
    在途: ['receive', '签收', '处置员'],
    已签收: ['dispose', '登记处置', '处置员'],
  }[b.status]
  const primary = step && canProcess(step, c, b)
    ? btn(step[1], () => c.next(step[0], b.id), 'primary compact')
    : ''
  return b.status === '待派车' && canBook(c)
    ? primary + btn('调整预约', () => c.next('rebook', b.id), 'ghost compact')
    : primary
}
