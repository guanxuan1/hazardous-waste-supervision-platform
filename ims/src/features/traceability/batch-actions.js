import { btn } from '../../components/operations/ui.js'
import { field, note, reviewer } from '../shared/record-controls.js'
import { canReview, demoReview, demoDeclaration, isDemo, canCollect, collectButton } from './demo-pc.js'
import { canBook, canProcess } from '../logistics/domain/stages.js'

import { attributes, assignReagent, classify, confirmManifest, evidenceFile, pendingParties, permit, reconcile, types } from '../workspace/regulation.js'

export function declare(c, original, siteId, manual = false) {
  const sites = c.data.sites.filter(
    (s) => s.status === '正常' && c.data.companies.some((i) => i.name === s.company && i.status === '正常'),
  )
  if (!sites.length) throw Error('请先维护企业和产废点')
  const old = sites.find(
    (s) => s.id === siteId || (s.name === original?.site && s.company === original.company),
  )
  const site = old || (sites.length === 1 ? sites[0] : null)
  if (!original && !manual && c.demoPc && c.role === '企业经办人' &&
    (site ? site.scenario === 'dongguan' : sites.some(s => s.scenario === 'dongguan')))
    return demoDeclaration(c, sites, site, id => declare(c, null, id, true))
  c.form(
    original ? '重新提交申报' : '新增产废申报',
    [
      field('siteId', '产废企业与产废点', 'select', old?.id || (sites.length === 1 ? sites[0].id : ''), {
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
      field('manifestWeight', '联单重量（吨）', 'number', b.manifestWeight ?? b.received ?? b.handover ?? '', {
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

export function batchOps(b, c, detail = false) {
  if (canCollect(c,b)) return collectButton(c,b)
  if (canReview(c,b))
    return btn('审核申报', () => demoReview(c,b,{ label:'分步核查或退回', open:() => classify(c,b) }), 'primary compact')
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
  if (isDemo(c,b) && c.role === '企业经办人' && b.evidence?.missing?.includes('试剂消耗') && b.status !== '已批准')
    return btn('核对试剂分摊', () => assignReagent(c,b), 'primary compact')
  if (b.status === '已处置') {
    if (b.receipt && b.evidence && !b.evidence.proofAt && c.can('处置员'))
      return btn('回传处置凭证', () => evidenceFile(c, b, '处置凭证'), 'primary compact')
    if (!detail && b.receipt && !['已确认', '已办结'].includes(b.manifestStatus) && c.can('企业经办人', '处置员'))
      return btn('关联联单', () => linkManifest(b, c), 'primary compact')
    if (pendingParties(c, b).length)
      return btn('确认联单', () => confirmManifest(c, b), 'primary compact')
    if (b.evidence?.closed && b.disposed != null) {
      if (b.billing === '待企业确认' && c.can('企业经办人'))
        return btn('确认对账', () => reconcile(c, b), 'primary compact')
      if ((!b.billing || b.billing === '待更正') && c.can('处置员'))
        return btn('发起对账', () => reconcile(c, b), 'primary compact')
    }
  }
  const step = {
    已批准: ['book', '收运预约', '企业经办人'],
    待派车: ['assign', '派车', '调度员'],
    已派车: ['handover', '登记交接', '驾驶员'],
    在途: ['receive', '签收', '处置员'],
    已签收: ['dispose', '登记处置', '处置员'],
  }[b.status]
  const primary = step && canProcess(step, c, b)
    ? btn(isDemo(c,b) && step[0] === 'dispose' && b.manifest?.startsWith('LD-SIM-') ? '处置并确认联单' : step[1],
      () => c.next(step[0], b.id), 'primary compact')
    : ''
  return b.status === '待派车' && canBook(c, b) && (detail || !isDemo(c,b))
    ? primary + btn('调整预约', () => c.next('rebook', b.id), 'ghost compact')
    : primary
}
