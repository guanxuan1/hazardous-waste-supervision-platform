import { lazy, Suspense, useLayoutEffect, useState } from 'react'
import type { View } from '../../supervision/operations'
import { waterHubEvent, type WaterTarget } from './hub'

const WaterHub = lazy(() => import('./WaterHub'))

export function WaterHubHost({ context, login }: View & { login: () => void }) {
  const [target, setTarget] = useState<WaterTarget | null>(null)
  useLayoutEffect(() => {
    const open = (event: Event) => setTarget((event as CustomEvent<WaterTarget>).detail)
    window.addEventListener(waterHubEvent, open)
    return () => window.removeEventListener(waterHubEvent, open)
  }, [])
  if (!target) return null
  return (
    <Suspense fallback={<div role="status" className="wh-loading">正在加载废水业务…</div>}>
      <WaterHub context={context} target={target} pick={setTarget} close={() => setTarget(null)} login={login} />
    </Suspense>
  )
}
