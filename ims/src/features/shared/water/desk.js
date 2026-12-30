import { btn, esc, icon, link } from '../../../components/operations/ui.js'
import { categories, editSheet } from './forms.js'
import { approvedProfiles, availableParents, isManifest } from './records.js'
import { waterKinds, waterPath, waterTitle } from './sections'
import { ledgerList } from './list.js'
import { waterRecord } from '../jurisdiction'
import { rowHTML } from './rows.js'
import './water.css'
import './ledger.css'

export { waterDetail } from './detail.js'

function newRecord(c, kind, profiles) {
  if (!c.can('企业经办人') || kind === 'manifest' || kind === 'outlet') return ''
  const owner = c.current?.type === 'company'
  if (kind === 'closure' && !owner) return ''
  if (kind === 'filing' && profiles.has(c.actorCompany)) {
    return owner ? link('申请企业注销', 'water/closure') : ''
  }
  const parent = { agreement: 'filing', annual: 'agreement', pickup: 'annual' }[kind]
  if (parent && !availableParents(c, kind).length) return link('先办理' + categories[parent][0], 'water/' + parent, 'primary')
  const title = kind === 'closure' ? '申请企业注销' : '新增' + categories[kind][0]
  return btn(icon('Plus', 16) + title, () => editSheet(c, kind), 'primary')
}

function filters(kind, rows) {
  const common = [['status', '全部状态'], ['zone', '全部辖区']]
  if (['pickup', 'manifest', 'outlet'].includes(kind)) {
    common.push(['destination','处置企业'], ['waterType','废水类别'], ['tripNo','车次'], ['workDay','作业日期'])
  } else if (kind === 'annual') common.push(['year','全部年度'], ['destination','处置企业'])
  else if (kind === 'agreement') common.push(['destination','处置企业'])
  return common.filter(([key]) => key === 'status' || new Set(rows.map(r => r[key]).filter(Boolean)).size > 1)
}

function instruction(c, kind) {
  if (kind === 'manifest' && c.role === '驾驶员') return '获派任务后，可按联单号或车次核对站点、现场交接与到厂接收记录。'
  if (kind !== 'pickup') return categories[kind][1]
  if (c.role === '驾驶员') return '按站序到站，核验废水类别和实测量，影像与双方意见齐全后确认收水。'
  if (c.role === '处置员') return '核对预约后受理或协商时段，派车由产业中心办理。'
  if (c.role === '审批员') return '核查废水性质与接收资质。'
  if (c.role === '调度员' || c.role === '运维员') return '从已受理的联单核对车辆、驾驶员与车次，确认派车。'
  return categories[kind][1]
}

export function waterDesk(c, embeddedKind = '') {
  const viewer = c.current ?? c.role
  const kinds = waterKinds(viewer)
  const records = c.data.dossiers.map(row => waterRecord(c, row))
  const selected = records.find(r => r.id === c.pageId && kinds.includes(r.kind))
  const fallback = c.page === 'outfall' && kinds.includes('pickup') ? 'pickup' : kinds[0]
  const kind = embeddedKind || selected?.kind || c.pageId || fallback
  const manifest = kind === 'manifest'
  const validId = !c.pageId || c.pageId === kind || (manifest ? isManifest(selected || {}) : selected?.kind === kind)
  if (!kinds.includes(kind) || !validId) {
    return '<section class="ww-desk"><div class="ww-empty">当前单据不可见或已失效，请选择其他台账。</div></section>'
  }
  const title = waterTitle(viewer, kind)
  const profiles = approvedProfiles(records)
  const outlet = kind === 'outlet'
  const rows = selected ? [selected] : records.filter(r => {
    if (outlet) return r.kind === 'pickup' && r.status === '已接收'
    return manifest ? isManifest(r) : r.kind === kind
  }).sort((a,b) => Number(!!b.mine) - Number(!!a.mine) ||
      Number(!!a.legacyPickup && a.status === '已接收') - Number(!!b.legacyPickup && b.status === '已接收') ||
      String(b.date || '').localeCompare(a.date || ''))
  const tools = selected ? link('查看全部' + title, waterPath(viewer, kind)) : newRecord(c, kind, profiles)
  const inlineTools = !embeddedKind && !selected && rows.length > 0 ? tools : ''
  const heading = embeddedKind || (tools && !inlineTools) ? '<header class="ww-heading">' +
    (embeddedKind ? '<h2>' + title + '</h2>' : '<span></span>') + '<div>' + tools + '</div></header>' : ''
  const content = selected ? rowHTML(c, selected, profiles.get(selected.company), manifest)
    : rows.length ? ledgerList({ c, title, rows, inlineTools, filters: filters(kind, rows), profiles, manifest, outlet })
      : '<div class="ww-empty"><strong>暂无' + title + '记录</strong><small>' + esc(instruction(c, kind)) + '</small></div>'
  return '<section class="ww-desk" data-water-kind="' + kind + '">' + heading + content + '</section>'
}
