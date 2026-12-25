import { expect, it } from 'vitest'
import { archives } from './archives'
import { companyRows } from './company-links'

it('keeps one enterprise entry in the archive gallery', () => {
  expect(archives.filter(item => item.collection === 'companies')).toMatchObject([
    { title: '企业档案', href: '#companies' },
  ])
})

it('counts each party once and totals all receipts beyond the chart limit', () => {
  const pair = { company: '甲', destination: '乙' }
  const data = {
    companies: [{ name: '甲' }, { name: '乙' }, { name: '丙' }],
    sites: [{ company: '甲' }],
    devices: [],
    people: [{ company: '乙' }],
    contracts: [pair, { company: '甲', destination: '甲' }],
    batches: [
      { ...pair, received: '' },
      ...Array.from({ length: 13 }, (_, id) => ({ ...pair, id, received: '1.5' })),
    ],
  }
  const [producer, destination, empty] = companyRows(data)
  expect(producer).toMatchObject({ sites: 1, people: 0, contracts: 2, batches: 14, received: 19.5 })
  expect(destination).toMatchObject({ sites: 0, people: 1, contracts: 1, batches: 14, received: 19.5 })
  expect(producer.receipts).toHaveLength(12)
  expect(empty).toMatchObject({ devices: 0, contracts: 0, batches: 0, received: 0, receipts: [] })
  expect(data.companies[0]).not.toHaveProperty('receipts')
})
