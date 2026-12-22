import { useState } from 'react'

// Store only a display preference. Task IDs and filters stay with the current snapshot.
export function useTableView(area) {
  const key = 'ims.dispatch.table.' + area
  const [table, setTable] = useState(() => {
    try {
      return sessionStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  return [
    table,
    (value) => {
      setTable(value)
      try {
        sessionStorage.setItem(key, value ? '1' : '0')
      } catch {
        // The current view remains usable with storage disabled.
      }
    },
  ]
}
