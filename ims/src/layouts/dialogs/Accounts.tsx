import { useCallback, useEffect } from 'react'
import { AccountDialog } from '../../../../frontend/src/components/account/AccountDialog'
import { identityChanged, type AccountUser } from '../../../../frontend/src/components/account/api'
import { useWorkspace } from '../../features/supervision/stores/workspace'
import { returnToPortal } from '../../api/session'

export function Accounts({ close }: { close: () => void }) {
  const { pending, loading, load } = useWorkspace()
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === identityChanged) close()
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [close])
  const sync = useCallback(
    async (user: AccountUser | null, changed: boolean) => {
      if (!user) return returnToPortal(!changed)
      const current = useWorkspace.getState().current
      if (changed || current?.account !== user.account || user.role !== current?.role) {
        await load()
      }
    },
    [load],
  )
  return <AccountDialog close={close} sync={sync} blocked={pending || loading} />
}
