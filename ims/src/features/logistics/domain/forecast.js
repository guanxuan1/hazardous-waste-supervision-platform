// All views use the same role-scoped server estimate and revision as the booking data.
export function forecastBySite({ forecast, data: { dossiers, sites } }) {
  const projects = new Map()
  for (const r of dossiers)
    if (r.kind === 'project' && (!projects.has(r.source) || projects.get(r.source).revision < r.revision))
      projects.set(r.source, r)
  const byId = new Map(sites.map((site) => [site.id, site]))
  return forecast.rows
    .map((r) => ({
      ...r,
      id: r.siteId,
      project: projects.get(r.siteId),
      own: r.history,
      history: r.samples,
      peer: r.peers.length ? { t: byId.get(r.peers[0].siteId) } : null,
    }))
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
