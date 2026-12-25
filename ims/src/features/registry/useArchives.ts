import { useMemo } from 'react'
import { canVisit } from '../../router/audience'
import { useWorkspace } from '../supervision/stores/workspace'
import { archives } from './archives'

export function useArchives() {
  const actor = useWorkspace(s => s.current)
  return useMemo(() => archives.filter(item => canVisit(actor ?? '访客', item.href))
    .map((item, index) => ({ ...item, number: String(index + 1).padStart(2, '0') })), [actor])
}
