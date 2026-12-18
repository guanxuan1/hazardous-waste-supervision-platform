/** @param {import('../../supervision/api/supervision.api').Dataset} data */
export function forecastBySite({ batches, sites, vehicles, dossiers = [] }, today) {
  const projects = new Map()
  for (const r of dossiers)
    if (r.kind === 'project' && (!projects.has(r.source) || projects.get(r.source).revision < r.revision))
      projects.set(r.source, r)
  const eligible = batches.filter(
    (b) => b.received > 0 && b.date <= today && Date.parse(today) - Date.parse(b.date) < 28 * 864e5,
  )
  const current = batches.filter((b) => ['已批准', '待派车'].includes(b.status))
  return sites
    .map((s) => {
      const here = (b) => b.company === s.company && b.site === s.name && b.code === s.code
      const project = projects.get(s.id)
      const own = eligible.filter(here)
      const peerSites = sites
        .filter((t) => t.code === s.code && t !== s)
        .map((t) => ({
          t,
          rows: eligible.filter((b) => b.company === t.company && b.site === t.name && b.code === s.code),
          matching: !!project && projects.get(t.id)?.experiment === project.experiment,
          gap: Math.abs(+s.capacity - t.capacity),
        }))
        .filter((p) => p.rows.length >= 2)
        .sort(
          (a, b) => Number(b.matching) - Number(a.matching) || a.gap - b.gap || b.rows.length - a.rows.length,
        )
      const peer = own.length < 2 ? peerSites[0] : null
      const history = peer?.rows || own
      const pending = current.filter(here)
      const qty = pending.reduce((total, row) => total + Number(row.amount), 0)
      const week =
        history.length >= 2 ? history.reduce((total, row) => total + Number(row.received), 0) / 4 : null
      const capacity = Math.max(
        0,
        ...vehicles
          .filter(
            (v) =>
              v.status === '在线' && v.expiry >= today && v.codes?.split(/[,，、;；\s]+/).includes(s.code),
          )
          .map((v) => v.capacity),
      )
      const demand = Math.max(week || 0, qty)
      return {
        id: s.id,
        project,
        own,
        company: s.company,
        site: s.name,
        code: s.code,
        zone: s.zone,
        qty,
        history,
        peer,
        week,
        pending,
        basis: week == null ? '样本不足' : peer ? '相似点位' : '本站历史',
        frequency: capacity && demand ? Math.ceil(demand / capacity) : null,
      }
    })
    .sort((a, b) => b.qty - a.qty || (b.week || 0) - (a.week || 0))
}

export function nextPeriod(today) {
  return new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
}

export function weeklyRecords(dossiers, siteId, period) {
  return dossiers
    .filter((p) => p.kind === 'weekly' && p.source === siteId && p.period === period)
    .sort((a, b) => Number(b.id.split('-').pop()) - Number(a.id.split('-').pop()))
}
