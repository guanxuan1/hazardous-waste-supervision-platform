import { useState } from 'react'
import { Icon } from '../../../components/icons/Icon'
import { amount, compact } from './screenData'

function matchInfo(row, data, groups, plate) {
  const candidate = data?.candidates.find((c) => c.id === row.id)
  if (!candidate) return { plates: [], status: '需校验', reason: '等待服务端核验', tone: 'gold' }
  const plates = candidate.plates
  const matching = plate ? plates.filter((p) => p === plate) : plates
  const assigned = groups.find((g) => g.added.includes(row.id))?.plate
  if (matching.length) {
    return {
      plates,
      status: '可匹配',
      tone: 'aqua',
      reason: '推荐 ' + (assigned || matching[0]),
    }
  }
  const excluded = data.excluded[row.id]
  const reason =
    candidate.reason || (plate ? excluded[plate] : [...new Set(Object.values(excluded))].join('、'))
  const verify = /待核验|未登记|缺少/.test(reason)
  return {
    plates,
    status: verify ? '需校验' : '无法匹配',
    tone: verify ? 'gold' : 'red',
    reason: verify ? '资质待核验' : '车辆不满足',
    detail: reason || '没有可见车辆档案',
  }
}

function VehiclePool({ options, plate, choosePlate, selected, groups, fleet, model, data }) {
  const [showAll, setAll] = useState(false)
  const relevant = selected.length ? selected : model.queue
  const vehicles = fleet
    .map((v) => {
      const info = data?.vehicles.find((r) => r.plate === v.plate)
      const trip = model.trucks.find((t) => t.plate === v.plate)
      const best = groups.some((g) => g.plate === v.plate)
      const matches = relevant.filter((row) => options.get(row.id)?.plates.includes(v.plate))
      const reasons = [...new Set(relevant.map((row) => data?.excluded[row.id]?.[v.plate]).filter(Boolean))]
      const status = !matches.length
        ? reasons.some((msg) => /核载|余量|容积/.test(msg))
          ? '运力不足'
          : data
            ? '无法匹配'
            : '需校验'
        : info?.busy
          ? '可用但执行中'
          : best
            ? '最优匹配'
            : '可匹配'
      return { ...v, info, best, trip, matches, statusText: status, reasons }
    })
    .sort(
      (a, b) =>
        +(b.plate === plate) - +(a.plate === plate) ||
        +b.best - +a.best ||
        b.matches.length - a.matches.length,
    )
  const available = vehicles.filter((v) => v.matches.length > 0)
  const shown =
    showAll || !selected.length || !available.length
      ? vehicles
      : vehicles.filter((v) => v.plate === plate || v.matches.length)
  return (
    <section className="pc-panel pc-fleet" aria-label="可用车辆资源">
      <div className="pc-head">
        <h2>可用车辆资源</h2>
        <small>可匹配 {available.length} 辆</small>
        <button onClick={() => setAll(!showAll)}>{showAll ? '匹配车辆' : '全部车辆'}</button>
      </div>
      <div className="pc-scroll" data-scene-scroll="">
        {shown.map((v) => (
          <button
            key={v.plate}
            className="pc-item pc-vehicle"
            aria-pressed={plate === v.plate}
            onClick={() => choosePlate(plate === v.plate ? '' : v.plate)}
          >
            <span className="pc-row">
              <b>{v.plate}</b>
              <em className={!v.matches.length ? 'red' : v.info?.busy ? 'gold' : 'aqua'}>{v.statusText}</em>
            </span>
            <span>
              核载 {v.capacity} 吨 · 剩余 {amount(v.info?.remainingT)} 吨 · {v.status}
            </span>
            <span>
              {v.trip
                ? compact(v.trip.company) + ' · ' + v.trip.status
                : v.zone + ' · ' + (v.info?.busy ? '执行中' : v.status === '在线' ? '空闲' : '不可派')}{' '}
              · 位置模拟
            </span>
            <span className="pc-codes" title={v.codes || '类别待核验'}>
              资质 {v.expiry || '待核验'} · {v.codes || '类别待核验'}
            </span>
            {v.info?.busy && v.matches.length > 0 && <span className="pc-caution">合并后将更新同车站序</span>}
            {!!v.reasons.length && (
              <span className="pc-caution">
                {v.matches.length ? '部分任务 · ' : ''}
                {v.reasons.join('、')}
              </span>
            )}
          </button>
        ))}
        {!shown.length && <p className="pc-muted">暂无可见车辆</p>}
      </div>
    </section>
  )
}

export function PlanningPool({
  model,
  queue,
  selected,
  active,
  focus,
  data,
  groups,
  plate,
  choosePlate,
  changeIds,
  ordered,
  fleet,
  openTasks,
  error,
}) {
  const [slot, setSlot] = useState('')
  const [mass, setMass] = useState('')
  const [match, setMatch] = useState('')
  const [reorder, setReorder] = useState(false)
  const ids = selected.map((r) => r.id)
  const options = new Map(queue.map((r) => [r.id, matchInfo(r, data, groups, plate)]))
  const compatible = queue.filter((r) => options.get(r.id).plates.includes(plate))
  const shown = reorder
    ? selected
    : queue.filter(
        (row) =>
          (!slot || row.slot === slot) &&
          (!match || options.get(row.id).status === match) &&
          (!mass ||
            (mass === '轻'
              ? row.amount <= 2
              : mass === '中'
                ? row.amount > 2 && row.amount <= 5
                : row.amount > 5)) &&
          (!plate || compatible.includes(row) || ids.includes(row.id)),
      )
  function move(index, delta) {
    const next = [...ids]
    next.splice(index + delta, 0, next.splice(index, 1)[0])
    changeIds(next, true)
  }
  function toggle(row) {
    const next = ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id]
    changeIds(next, ordered, next.includes(row.id) ? row.id : undefined)
  }
  function clearFilters() {
    setSlot('')
    setMass('')
    setMatch('')
    if (plate) choosePlate('')
  }
  return (
    <aside className="pc-left">
      <section className="pc-panel pc-pool" aria-label="调度任务池">
        <div className="pc-head">
          <h2>调度任务池</h2>
          <small>
            已选 {ids.length} / {queue.length} 批
          </small>
          {!reorder && (
            <button
              onClick={() => changeIds(shown.map((r) => r.id))}
              disabled={!shown.length}
              title="选择筛选后的任务"
            >
              全选
            </button>
          )}
          <button
            onClick={() => {
              changeIds([])
              setReorder(false)
            }}
            disabled={!ids.length}
          >
            清空
          </button>
        </div>
        {!reorder ? (
          <div className="pc-filters">
            <button onClick={clearFilters}>全部</button>
            <select aria-label="按预约时间" value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="">预约时间</option>
              {[...new Set(queue.map((r) => r.slot))].sort().map((s) => (
                <option value={s} key={s}>
                  {s}
                </option>
              ))}
            </select>
            <select aria-label="按申报重量" value={mass} onChange={(e) => setMass(e.target.value)}>
              <option value="">申报量</option>
              <option value="轻">≤ 2 吨</option>
              <option value="中">2～5 吨</option>
              <option value="重">＞5 吨</option>
            </select>
            <select aria-label="资质匹配" value={match} onChange={(e) => setMatch(e.target.value)}>
              <option value="">资质匹配</option>
              <option>可匹配</option>
              <option>需校验</option>
              <option>无法匹配</option>
            </select>
          </div>
        ) : (
          <p className="pc-muted">同车按下列顺序收运，调整后自动重算。</p>
        )}
        {plate && (
          <button className="pc-lock" onClick={() => choosePlate('')}>
            锁定 {plate} · 单批可承接 {compatible.length} 项 · 解除 ×
          </button>
        )}
        {error && (
          <p className="pc-caution" role="alert">
            {error}
          </p>
        )}
        <div className="pc-scroll" data-scene-scroll="">
          {shown.map((row, index) => {
            const info = options.get(row.id)
            const chosen = ids.includes(row.id)
            return (
              <article key={row.id} className="pc-item" data-selected={chosen} data-focus={active === row.id}>
                <div className="pc-row">
                  {!reorder ? (
                    <input
                      type="checkbox"
                      aria-label={row.id}
                      checked={chosen}
                      onChange={() => toggle(row)}
                    />
                  ) : (
                    <span>{index + 1}.</span>
                  )}
                  <button title="在任务中心查看" onClick={() => openTasks({ id: row.id })}>
                    <b>{row.id}</b>
                  </button>
                  {!reorder ? (
                    <em className={info.tone}>
                      {info.status} · {info.reason}
                    </em>
                  ) : (
                    <span className="pc-move">
                      <button disabled={!index} aria-label={'上移 ' + row.id} onClick={() => move(index, -1)}>
                        ↑
                      </button>
                      <button
                        disabled={index === ids.length - 1}
                        aria-label={'下移 ' + row.id}
                        onClick={() => move(index, 1)}
                      >
                        ↓
                      </button>
                    </span>
                  )}
                </div>
                <button className="pc-select" aria-pressed={chosen} onClick={() => toggle(row)}>
                  <strong>
                    {compact(row.company)} · 申报 {amount(row.amount)} 吨
                  </strong>
                  <span>
                    {row.waste} · {row.slot?.slice(5)}
                  </span>
                  <span>
                    {compact(row.destination)} ·{' '}
                    <span className={row.deadline.rank < 2 ? 'pc-caution' : ''}>{row.deadline.label}</span>
                  </span>
                  {row.fullDate && (
                    <span className="pc-caution">未清运时预计 {row.fullDate.slice(5)} 满罐
                      {row.slot && row.fullDate <= row.slot.slice(0, 10) && ' · 请核对预约'}
                    </span>
                  )}
                  {info.detail && <span className="pc-caution">{info.detail}</span>}
                </button>
                {chosen && (
                  <button
                    className="pc-locate"
                    title="地图定位"
                    aria-label={'地图定位 ' + row.id}
                    onClick={() => focus(row.id)}
                  >
                    <Icon name="MapPin" size={14} />
                  </button>
                )}
              </article>
            )
          })}
          {!shown.length && (
            <p className="pc-muted">{queue.length ? '当前条件下暂无任务' : '暂无待派车任务'}</p>
          )}
        </div>
        <div className="pc-actions">
          <button
            className="pc-btn"
            disabled={!reorder && ids.length < 2}
            onClick={() => setReorder(!reorder)}
          >
            {reorder ? '完成排序' : '调整执行顺序'}
          </button>
          {ordered && (
            <button className="pc-btn" onClick={() => changeIds(ids, false)}>
              恢复自动排序
            </button>
          )}
          {!ordered && <small>勾选即试算 · 最多 40 批</small>}
        </div>
      </section>
      <VehiclePool {...{ model, data, fleet, plate, choosePlate, selected, groups, options }} />
    </aside>
  )
}
