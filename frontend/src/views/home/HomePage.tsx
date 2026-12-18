import { useEffect, useRef } from 'react'
import { PortalHeader } from '../../components/layout/PortalHeader'
import { FacilityScene } from '../../features/portal/components/FacilityScene'
import { Workflow } from '../../features/portal/components/Workflow'

export function HomePage() {
  const flow = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    function restore() {
      if (location.hash === '#flow') flow.current?.showModal()
      else flow.current?.close()
    }
    restore()
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [])
  return (
    <>
      <PortalHeader workflow={() => flow.current?.showModal()} />
      <FacilityScene />
      <Workflow ref={flow} />
    </>
  )
}
