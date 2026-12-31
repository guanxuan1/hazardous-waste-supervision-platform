// Derive every tab from the same driver-scoped task list, including its allowed actions.
const tabs = [
  {path:'', title:'任务', heading:'我的派单'},
  {path:'water/pickup', title:'作业', heading:'站点作业'},
  {path:'water/manifest', title:'联单', heading:'收水联单'},
  {path:'messages', title:'通知', heading:'作业通知'},
]

const ongoing = r => r.status === '待转移' || r.status === '转移中'
const issued = r => !!r.manifestNo || ongoing(r) || r.status === '待调度' || r.status === '已接收'
const join = (...parts) => parts.filter(Boolean).join(' · ')

function notices(rows, alerts, filter) {
  const ids = new Set(rows.map(r => r.id))
  const reports = rows.filter(r => r.actions.some(a => a.key === 'reportTransport'))
  const incidents = alerts.filter(a => a.handling && ids.has(a.source))
  const events = []
  for (const row of rows) {
    const history = row.events || []
    history.forEach((event, i) => {
      const latest = i === history.length - 1
      events.push({
        key:row.id + '-' + i, id:row.id, company:row.company, manifest:issued(row),
        time:event.time, title:event.action, detail:join(event.organization || event.role, event.note),
        latest, unread:latest && Number(row.readCount || 0) < history.length,
      })
    })
  }
  events.sort((a,b) => String(b.time).localeCompare(String(a.time)) || b.key.localeCompare(a.key, 'en', {numeric:true}))
  const unread = events.filter(e => e.unread)
  return {
    reports, incidents, unread:unread.length, count:events.length,
    events:filter === 'unread' ? unread : events,
  }
}

function desk(rows, alerts, path, filter, query) {
  const tab = tabs.find(item => item.path === path) || tabs[0]
  const common = {tab, pending:rows.filter(ongoing).length, count:rows.length}
  if (path === 'messages') return {...common, ...notices(rows, alerts, filter)}
  const manifest = path === 'water/manifest'
  const all = manifest ? rows.filter(issued) : rows
  const term = query.trim().toLowerCase()
  const items = all.filter(row => {
    if (filter === 'active' && !ongoing(row)) return false
    if (filter === 'past' && ongoing(row)) return false
    return !term || join(row.manifestNo, row.id, row.tripNo, row.plate, row.station, row.company,
      row.destination, row.waterType, row.receipt, row.receiveId, row.batchNo).toLowerCase().includes(term)
  })
  if (!tab.path) return {...common, items}
  // Historical uploads can still be actionable. Keep them behind live station work.
  items.sort((a,b) => Number(ongoing(b)) - Number(ongoing(a)))
  return { ...common, count:all.length, items:items.map(row => ({
    ...row, issued:issued(row), measured:row.collected == null ? row.verifiedAmount : row.collected,
  })) }
}

module.exports = {tabs, desk}
