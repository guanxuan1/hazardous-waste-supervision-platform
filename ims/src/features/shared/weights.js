import { fmt } from '../../components/operations/ui.js'
export const tons = (n) => (n == null ? '待登记' : fmt(n) + ' 吨')
export function weights(r, fields, all) {
  const peak = all.reduce((max, row) => Math.max(max, ...fields.map(([, key]) => row[key] ?? 0)), 0.001)
  return `<div class="mass-pairs">${fields
    .map(
      ([name, key]) =>
        `<div data-weight="${key}"><span>${name}</span><i><b style="width:${((r[key] ?? 0) / peak) * 100}%"></b></i><strong>${tons(r[key])}</strong></div>`,
    )
    .join('')}</div>`
}
