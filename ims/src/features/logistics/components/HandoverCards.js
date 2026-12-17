import { deck } from './BatchCard.js'
import { comparison, weightScale, weightKey } from './WeightComparison.js'

export const weighings = (c) => ({
  label: '计量卡',
  icon: 'Scale',
  size: 6,
  render: (rows, all) => {
    const peak = weightScale(all)
    return weightKey(peak) + deck(rows, c, (row) => comparison(row, peak))
  },
})
