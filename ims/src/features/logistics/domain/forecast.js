export function forecastBySite({ batches, sites, vehicles }, today) {
  const eligible = batches.filter(
    (b) => b.received > 0 && b.date <= today && Date.parse(today) - Date.parse(b.date) < 28 * 864e5,
  )
  const current = batches.filter((b) => ['已批准', '待派车'].includes(b.status))
  return sites
    .map((s) => {
      const here = (b) => b.company === s.company && b.site === s.name && b.code === s.code
      const own = eligible.filter(here)
      const peerSites = sites
        .filter((t) => t.code === s.code && t !== s)
        .map((t) => ({
          t,
          rows: eligible.filter((b) => b.company === t.company && b.site === t.name && b.code === s.code),
          gap: Math.abs(+s.capacity - t.capacity),
        }))
        .filter((p) => p.rows.length >= 2)
        .sort((a, b) => a.gap - b.gap || b.rows.length - a.rows.length)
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
