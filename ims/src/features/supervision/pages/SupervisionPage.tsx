import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { OperationPage } from '../../../components/operations/OperationPage'
import { businessEnd } from '../../../router/audience'
import type { View } from '../operations'
import { BranchDesk } from '../branch/BranchDesk'
import renderOverview from '../branch/risk-overview.js'

export default function SupervisionPage({ context }: View) {
  const [risk, setRisk] = useState(false)
  if (businessEnd(context.current) !== '环境分局端') {
    return <OperationPage context={context} render={renderOverview} />
  }
  return risk ? (
    <>
      <button className="btn ghost br-back" onClick={() => setRisk(false)}>
        <Icon name="Droplets" />返回零散废水监管
      </button>
      <OperationPage context={context} render={renderOverview} />
    </>
  ) : <BranchDesk context={context} onRisk={() => setRisk(true)} />
}
