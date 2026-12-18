// Join a version-checked server proposal to the same workspace rows used by dispatch.
export function batchPlan(c, rows, output) {
  const byId = new Map(c.data.batches.map((b) => [b.id, b]))
  const plans = output.plans.map((plan) => ({
    ...plan,
    groups: plan.groups.map((group) => ({
      metric: plan.metric,
      vehicle: c.data.vehicles.find((v) => v.plate === group.plate),
      rows: group.added.map((id) => byId.get(id)),
      trip: {
        ...group,
        order: [...group.order.map((id) => byId.get(id).company), byId.get(group.order[0]).destination],
        stops: group.order.map((id) => byId.get(id)),
      },
    })),
  }))
  const blocked = []
  if (!plans.some((p) => p.feasible)) {
    const limited = plans.some((p) => p.limited)
    for (const row of rows) {
      const match = output.candidates.find((x) => x.id === row.id)
      const reasons = [...new Set(Object.values(output.excluded[row.id]))]
      blocked.push({
        row,
        reason: !match?.plates.length
          ? reasons.join('、') || '缺少车辆档案'
          : limited
            ? '搜索达到上限，请按时段拆分重算'
            : '整组无法同时满足载重、相容性与作业时窗，请拆分车次或调整预约',
      })
    }
  }
  return { plans, blocked }
}
