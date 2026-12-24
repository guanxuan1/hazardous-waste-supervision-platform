import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { CityMap } from './CityMap'
import { amount, asRoute, compact } from './screenData'

const layerNames = {
  tasks: '任务点',
  cars: '车辆',
  centers: '处置点',
  routes: '规划路线',
  windows: '时间窗口',
  restrictions: '路线约束',
}

function RouteLines({ routes, trace, open }) {
  return (
    <svg
      viewBox="0 0 1000 740"
      className="ds-paths pc-tracks"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {routes.map((route) => {
        const points = trace(route.path).join(' ')
        const label =
          '方案 ' +
          route.letter +
          ' · ' +
          route.plate +
          ' · ' +
          amount(route.km) +
          ' km · ' +
          route.mins +
          ' 分钟'
        return (
          <g
            className={'pc-route' + (route.dim ? ' pc-faint' : '')}
            key={route.letter + route.plate}
            style={{ '--c': route.color }}
            role="button"
            tabIndex={0}
            aria-label={label}
            onClick={() => open(route)}
            onKeyDown={(e) => {
              if (['Enter', ' '].includes(e.key)) {
                e.preventDefault()
                open(route)
              }
            }}
          >
            <title>{label}</title>
            <polyline
              vectorEffect="non-scaling-stroke"
              points={points}
              stroke="currentColor"
              strokeWidth="11"
              opacity=".19"
            />
            <polyline
              vectorEffect="non-scaling-stroke"
              points={points}
              stroke="currentColor"
              strokeWidth={route.dim ? 2 : 3.4}
              strokeDasharray={route.dim ? '6 5' : undefined}
            />
            {!route.dim && (
              <polyline
                vectorEffect="non-scaling-stroke"
                points={points}
                stroke="#fff"
                className="ds-flow"
                strokeWidth="2"
                strokeDasharray="2 32"
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

// Reserve space for the current task ID alongside truck pins and their displaced labels.
function labelPosition(item, points, view, offsets) {
  const xy = ([x, y]) => [(x * view.width) / 1000, (y * view.width) / 1000]
  const [x, y] = xy(item.xy)
  const occupied = points.filter((p) => p !== item).map((p) => xy(p.xy))
  for (const style of offsets.values()) {
    const u = (parseFloat(style.left) / 100) * view.width + style.marginLeft
    const v = (parseFloat(style.top) / 100) * view.height + style.marginTop
    occupied.push([u, v], [u + parseFloat(style['--plate-x']), v + parseFloat(style['--plate-y'])])
  }
  const choices = [
    [0, -48],
    [0, 48],
    [-76, 0],
    [76, 0],
    [-68, -42],
    [68, 42],
  ]
  const cost = ([dx, dy]) => {
    const left = x + dx + view.style.left
    const top = y + dy + view.style.top
    const outside = left < 54 || left > view.viewportWidth - 54 || top < 26 || top > view.viewportHeight - 45
    return (
      (outside ? 100 : 0) +
      occupied.filter(([u, v]) => Math.abs(u - x - dx) < 78 && Math.abs(v - y - dy) < 34).length
    )
  }
  const [dx, dy] = choices.sort((a, b) => cost(a) - cost(b))[0]
  return { '--label-x': dx + 'px', '--label-y': dy + 'px' }
}

function PlanMarkers({ points, view, place, active, focus, windows, offsets }) {
  return points.map((item) => {
    const selected = item.id === active
    const title = item.center
      ? compact(item.name)
      : [item.id, compact(item.company), amount(item.amount) + ' 吨', item.slot].join(' · ')
    return (
      <button
        key={item.id}
        className={'ds-point ' + (item.center ? 'violet is-center' : selected ? 'cyan is-selected' : 'aqua')}
        style={place(item.xy)}
        aria-label={title}
        title={title}
        onClick={() => (item.center ? view.center(item.xy) : focus(item.id))}
      >
        {item.center ? <Icon name="Building2" size={15} /> : <i />}
        {item.center ? (
          <span>{compact(item.name)}</span>
        ) : (
          <span
            className="pc-point-label"
            style={selected ? labelPosition(item, points, view, offsets) : undefined}
          >
            {item.id}
            {windows && <small>{item.slot?.slice(11) || '时间待核验'}</small>}
          </span>
        )}
      </button>
    )
  })
}

export function PlanningMap({ model, scene, output, selected, active, focus, metric, choose, groups }) {
  const [layers, setLayers] = useState({
    tasks: true,
    cars: true,
    centers: true,
    routes: true,
    windows: true,
    restrictions: false,
  })
  const [single, setSingle] = useState(false)
  const [detail, setDetail] = useState(null)
  const { highlight, camera } = scene.state
  const plan = output?.plans[metric]
  const letter = 'ABC'[metric]
  const plate = groups.find((g) => g.plate === highlight)?.plate || (single ? groups[0]?.plate : '')
  const visible = groups.filter((g) => !single || g.plate === plate)
  const tasks = selected.filter(
    (r) => !single || !groups.length || visible.some((g) => g.order.includes(r.id)),
  )
  const activeId = tasks.find((r) => r.id === active)?.id || tasks[0]?.id
  const tasksOnMap = tasks
    .map((task) => ({ ...task, xy: model.byName.get(task.company)?.xy }))
    .filter((r) => r.xy)
  const centers = new Set(tasks.map((t) => t.destination))
  const points = [
    ...(layers.tasks ? tasksOnMap : []),
    ...(layers.centers ? model.rows.filter((r) => r.center && centers.has(r.name) && r.xy) : []),
  ]
  const routes = (output?.plans ?? [])
    .flatMap((p, i) =>
      p.groups
        .filter((g) => !single || g.plate === plate)
        .map((g) => ({
          ...asRoute(g, model),
          letter: 'ABC'[i],
          index: i,
          dim: i !== metric || (!!plate && plate !== g.plate),
          color: ['#48f3dd', '#72c2ff', '#c59cff'][i],
        })),
    )
    .sort((a, b) => +b.dim - +a.dim)
  const trips = layers.cars
    ? routes.filter((r) => r.index === metric).map((t) => ({ ...t, status: '预演起点', percent: 0 }))
    : []
  const current =
    detail?.output === output && detail?.metric === metric && detail?.plate === highlight
      ? routes.find((r) => r.index === metric && r.plate === detail.plate)
      : null
  function open(t) {
    choose(t.index, t.plate)
    setDetail({ output, metric: t.index, plate: t.plate })
  }
  const task = tasks.find((r) => r.id === detail?.id && r.id === activeId)
  const assigned = task && groups.find((g) => g.added.includes(task.id))
  function inspect(id) {
    focus(id)
    setDetail({ id })
  }
  function changeMode(value) {
    setSingle(value)
    scene.field('highlight')(value ? plate || groups[0]?.plate || '' : '')
    setDetail(null)
  }
  const restriction = plan?.checks.find((c) => c.key === 'route')
  return (
    <section className="pc-mapbox" aria-label="调度规划地图">
      <div className="pc-mapbar">
        <div className="pc-toggle">
          <button aria-pressed={!single} onClick={() => changeMode(false)}>
            路线全览
          </button>
          <button disabled={!groups.length} aria-pressed={single} onClick={() => changeMode(true)}>
            单车路线
          </button>
        </div>
        {single && groups.length > 0 && (
          <select
            aria-label="选择单车路线"
            value={plate}
            onChange={(e) => {
              scene.field('highlight')(e.target.value)
              setDetail(null)
            }}
          >
            {groups.map((g) => (
              <option key={g.plate}>{g.plate}</option>
            ))}
          </select>
        )}
        <div className="pc-mapinfo">
          <span>
            当前方案 <b>{plan ? letter : '—'}</b>
          </span>
          <span>
            任务点 <b>{tasksOnMap.length}</b>
          </span>
          <span>
            预计里程 <b>{plan?.feasible ? amount(plan.km) + ' km' : '—'}</b>
          </span>
          <span>
            快照 <b>v{model.version}</b>
          </span>
        </div>
      </div>
      <div className="pc-mapstage">
        <CityMap
          model={model}
          mode="planning"
          camera={scene.camera}
          restoreCamera={camera}
          resetCount={scene.resetCount}
          zone={model.zone}
          layers={layers}
          setLayers={setLayers}
          openTrip={open}
          planning={{
            layers: layerNames,
            points,
            trips,
            render: ({ view, trace, place, offsets }) => (
              <>
                {layers.routes && <RouteLines trace={trace} routes={routes} open={open} />}
                <PlanMarkers
                  {...{ points, view, place, offsets }}
                  focus={inspect}
                  active={activeId}
                  windows={layers.windows}
                />
              </>
            ),
            legend: (
              <div className="ds-legend">
                {layers.tasks && (
                  <span>
                    <i className="aqua" />
                    任务点
                  </span>
                )}
                {layers.cars && (
                  <span>
                    <Icon name="Truck" size={13} />
                    车辆预演起点
                  </span>
                )}
                {layers.centers && (
                  <span>
                    <Icon name="Building2" size={13} />
                    处置点
                  </span>
                )}
                {layers.routes && <span>方案 {letter} · 模拟路线</span>}
              </div>
            ),
          }}
        />
        {layers.restrictions && (
          <div className="pc-road-warning">
            路线约束 · {restriction?.detail || '限行路网待接入，当前路线为模拟'}
          </div>
        )}
        {task && layers.tasks && (
          <div role="status" className="pc-tripinfo">
            <button aria-label="关闭任务详情" onClick={() => setDetail(null)}>
              <Icon name="X" size={15} />
            </button>
            <strong>
              {task.id} · {compact(task.company)}
            </strong>
            <p>
              {task.waste} · {amount(task.amount)} 吨 → {compact(task.destination)}
            </p>
            <p>
              预约 {task.slot}
              {assigned && ' · 预计到达 ' + assigned.eta[assigned.order.indexOf(task.id)]}
            </p>
          </div>
        )}
        {current && (
          <div role="status" className="pc-tripinfo">
            <button aria-label="关闭路线详情" onClick={() => setDetail(null)}>
              <Icon name="X" size={15} />
            </button>
            <strong>
              {current.plate} · {amount(current.km)} km · {current.mins} 分钟
            </strong>
            <p>
              {current.records
                .map((r, i) => current.eta[i] + ' ' + compact(r.company))
                .concat(compact(current.destination))
                .join(' → ')}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
