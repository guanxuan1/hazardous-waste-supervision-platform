import { btn, csv, esc, icon, link } from '../../../components/operations/ui.js'
import { canVisit } from '../../../router/audience'
import { categories, editSheet } from './forms.js'
import { approvedProfiles, availableParents, isManifest, waterTypes } from './records.js'
import { waterKinds, waterPath, waterTitle } from './sections'
import { ledgerList } from './list.js'
import { openWaterHub } from './hub'
import './water.css'
import './ledger.css'

export { waterDetail } from './detail.js'

function template(profile) {
  const types = waterTypes(profile)
  csv('零散工业废水转移合同填报模板', [
    ['产废企业', '处理中心', '合同编号', '签订类型', '签订日期', '开始日期', '到期日期', '废水类别', '批复年量（吨）', '签订年量（吨，最多四位小数）', '超量说明'],
    ...(types.length ? types : [{}]).map((item) => [profile?.company, '', '', '', '', '', '', item.waterType, item.limit, '', '']),
    ['填报参考，双方签署的合同原件请另行上传。超量时须附证明。'],
  ])
}

function newRecord(c, kind, profiles) {
  if (kind === 'manifest' || !(c.can('企业经办人') || (kind === 'outlet' && c.can('处置员')))) return ''
  const profile = profiles.get(c.actorCompany)
  if (kind === 'filing' && profile && c.role === '企业经办人') return link('申请信息变更', 'water/change', 'primary')
  const parent = { change: 'filing', agreement: 'filing', annual: 'agreement', pickup: 'annual' }[kind]
  const download = kind === 'agreement' ? btn(icon('Download', 16) + '填报模板', () => template(profile)) : ''
  if (parent && !availableParents(c, kind).length) {
    return download + link('先办理' + categories[parent][0], 'water/' + parent, 'primary')
  }
  return download + btn(icon('Plus', 16) + '新增' + categories[kind][0], () => editSheet(c, kind), 'primary')
}

function reports(c, rows) {
  const current = c.today.slice(0, 4)
  const years = new Set([current, String(Number(current) - 1), ...rows.map((r) => r.year).filter(Boolean).map(String)])
  const year = years.has(c.group) ? c.group : current
  const reported = new Set(rows.filter((r) => String(r.year) === year && ['审核中', '已备案'].includes(r.status)).map((r) => r.company))
  const expected = c.data.companies.filter((r) => r.type === '产废企业' && r.status === '正常')
  const pending = expected.filter((r) => !reported.has(r.name))
  const counts = [['应报', expected.length], ['已报', expected.length - pending.length], ['未报', pending.length]]
  const links = [...years].sort().reverse().map((y) =>
    link(esc(y) + ' 年', 'outfall/quality?group=' + y, y === year ? 'primary compact' : 'compact')).join('')
  return '<section class="ww-summary"><div class="flex">' + links + '</div><div class="flex">' +
    counts.map(([label, count]) => '<span>' + label + ' <b>' + count + '</b> 家</span>').join('') +
    '</div><small>按可见范围内正常产废企业统计，审核中、已备案计入已报。下方台账可单独筛选年度。</small>' +
    (pending.length ? '<details><summary>查看未报企业</summary>' + pending.map((r) => esc(r.name)).join('、') + '</details>' : '') + '</section>'
}

function filters(kind) {
  const basic = [['status', '全部状态'], ['zone', '全部辖区']]
  if (kind === 'pickup' || kind === 'manifest') {
    return [...basic, ['destination', '处理中心'], ['waterType', '废水类别'], ['day', '预约日期'],
      ['workDay', '作业日期'], ['collectDay', '收运日期'], ['receiveDay', '接收日期']]
  }
  if (kind === 'annual' || kind === 'quality') return [...basic, ['year', '全部年度']]
  if (kind === 'agreement') return [...basic, ['destination', '处理中心']]
  return basic
}


function instruction(c, kind) {
  if (kind === 'pickup') {
    if (c.role === '调度员' && c.current?.companyId) return '回复本中心拉水作业时间，核对本单位车辆及驾驶员后派车。'
    if (c.role === '驾驶员') return '接单并确认到达，核验废水类别和实测水量，上传现场影像后确认收水。历史联单按当前待办操作。'
    if (c.role === '处置员') return '回复作业时间并派车，接收时核对类别和水量，随后登记处理回执、上传凭证并发起对账。'
    if (c.role === '审批员') return '核查监管对象属性及接收资质。核验通过后由企业向处理中心提交申请。'
  }
  return categories[kind][2]
}

let navId = 0
function navigation(c, kinds, current, list) {
  const viewer = c.current ?? c.role
  const id = 'ww-tabs-' + ++navId
  queueMicrotask(() => {
    const tabs = document.getElementById(id)
    const active = tabs?.querySelector('[aria-current]')
    if (active) tabs.scrollLeft = active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2
  })
  return '<nav id="' + id + '" class="ww-tabs" aria-label="废水业务">' + kinds.map((kind) =>
    '<a href="#' + waterPath(viewer, kind) + '" data-water-tab="' + kind + '"' +
    (kind === current ? ' aria-current="page"' : '') + '>' + waterTitle(viewer, kind) +
    '<b>' + list(kind).length + '</b></a>').join('') +
    btn('收件箱', () => openWaterHub('inbox'), 'ghost compact') +
    (canVisit(viewer, 'balance') ? link('水平衡', 'balance', 'compact ghost') : '') + '</nav>'
}

export function waterDesk(c, embeddedKind = '') {
  const viewer = c.current ?? c.role
  const kinds = waterKinds(viewer)
  const records = c.data.dossiers
  const selected = records.find((r) => r.id === c.pageId && kinds.includes(r.kind))
  const fallback = c.page === 'outfall' && kinds.includes('pickup') ? 'pickup' : kinds[0]
  const kind = embeddedKind || selected?.kind || c.pageId || fallback
  const manifest = kind === 'manifest'
  const list = (key) => records.filter((r) => key === 'manifest' ? isManifest(r) : r.kind === key)
  const head = embeddedKind ? '' : navigation(c, kinds, kind, list)
  const validId = !c.pageId || c.pageId === kind || (manifest ? selected && isManifest(selected) : selected?.kind === kind)
  if (!kinds.includes(kind) || !validId) {
    return '<section class="ww-desk">' + head + '<div class="ww-empty">当前单据不可见或已失效，请选择其他台账。</div></section>'
  }
  const all = list(kind)
  const rows = selected ? [selected] : all
  const profiles = approvedProfiles(records)
  const title = waterTitle(viewer, kind)
  const tools = selected ? link('查看全部' + title, waterPath(viewer, kind)) : newRecord(c, kind, profiles)
  const help = rows.length ? '<details><summary>办理说明</summary><p>' + esc(instruction(c, kind)) + '</p></details>' : ''
  const heading = embeddedKind || tools ? '<header class="ww-heading"><div>' +
    (embeddedKind ? '<h2>' + title + '</h2>' : '') + help + '</div><div>' + tools + '</div></header>' : ''
  const stats = kind === 'quality' && !selected ? reports(c, all) : ''
  const content = rows.length
    ? ledgerList({ c, title, rows, filters: filters(kind), profiles, manifest, help: heading ? '' : help })
    : '<div class="ww-empty"><strong>当前范围暂无' + title + '记录</strong><small>' + esc(instruction(c, kind)) + '</small></div>'
  return '<section class="ww-desk" data-water-kind="' + kind + '">' + head + heading + stats + content + '</section>'
}
