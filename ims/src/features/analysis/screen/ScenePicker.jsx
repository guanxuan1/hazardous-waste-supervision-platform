import { dispatchGroups, dispatchViews } from '../../../router/navigation'
import { taskAreas } from './dispatchContext'

const value = (id) => taskAreas[id] || dispatchViews[id]
export function ScenePicker({ view, pickView }) {
  return (
    <select
      aria-label="任务范围"
      value={value(view)}
      onChange={(e) => {
        const name = e.target.value
        pickView(Object.keys(dispatchViews).find((id) => value(id) === name))
      }}
    >
      {dispatchGroups.map(({ name, views }) => (
        <optgroup key={name} label={name}>
          {views.map((id) => (
            <option key={id} value={value(id)}>
              {dispatchViews[id]}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
