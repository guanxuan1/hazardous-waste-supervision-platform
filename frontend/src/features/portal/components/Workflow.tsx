import { useWorkflow } from '../hooks/useWorkflow'
import { WorkflowGallery } from './WorkflowGallery'
import { WorkflowTabs } from './WorkflowTabs'
import './workflow.css'

export function Workflow() {
  const { flow, stage, compact, tracking, index, select } = useWorkflow()

  return (
    <section id="flow" className={tracking ? 'tracking' : ''} ref={flow} aria-labelledby="flow-heading">
      <div className="flow-stage" ref={stage}>
        <WorkflowTabs index={index} select={select} compact={compact} />
        <WorkflowGallery index={index} select={select} />
      </div>
    </section>
  )
}
