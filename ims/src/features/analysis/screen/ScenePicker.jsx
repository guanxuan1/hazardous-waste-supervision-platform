import { dispatchGroups, dispatchViews } from '../../../router/navigation'
import { taskAreas } from './dispatchContext'
import { canVisit } from '../../../router/audience'
import { useWorkspace } from '../../supervision/stores/workspace'

const value = (id) => taskAreas[id] || dispatchViews[id]
export function ScenePicker({ view, pickView }) {
  const current = useWorkspace(s => s.current)
  return (
    <select
      aria-label="任务范围"
      value={value(view)}
      onChange={(e) => {
        const name = e.target.value
        pickView(Object.keys(dispatchViews).find((id) => value(id) === name))
      }}
    >
      {dispatchGroups.map(({ name, views }) => {
        const allowed = views.filter(id => current && canVisit(current, 'cockpit/screen?view=' + id))
        return allowed.length > 0 && (
        <optgroup key={name} label={name}>
          {allowed.map((id) => (
            <option key={id} value={value(id)}>
              {dispatchViews[id]}
            </option>
          ))}
        </optgroup>
      )})}
    </select>
  )
}
