import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readTile, tileKeys, paintMap } from './dongguanTiles'
import '../styles/detail-map.css'

export const MAX_ZOOM = 64
export function nextZoom(zoom, step) {
  return Math.max(1, Math.min(MAX_ZOOM, Number((zoom * 1.5 ** (step * 2)).toFixed(5))))
}

export function useScrolledView(viewport, zoom) {
  const [box, set] = useState(null)
  useLayoutEffect(() => {
    const el = viewport.current,
      sheet = el.firstElementChild
    function update() {
      set({ width: sheet.getBoundingClientRect().width, style: { left: -el.scrollLeft, top: -el.scrollTop } })
    }
    const observer = new ResizeObserver(update)
    observer.observe(sheet)
    el.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [viewport, zoom])
  return box && { ...box, zoom }
}

export function DetailMap({ view, points, dark = false }) {
  const canvas = useRef(null)
  const [size, setSize] = useState([0, 0])
  const [loaded, setLoaded] = useState({})
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const root = canvas.current.parentElement
    function update() {
      setSize([root.clientWidth, root.clientHeight])
    }
    const observer = new ResizeObserver(update)
    observer.observe(root)
    update()
    return () => observer.disconnect()
  }, [])
  const [w, h] = size
  const visible = view?.zoom > 1 && view.width > 0 && w > 0 && h > 0
  const keys = visible ? tileKeys(view, w, h) : ''
  useEffect(() => {
    if (!keys) return
    let live = true
    setFailed(false)
    const ids = keys.split(',')
    Promise.all(ids.map(readTile))
      .then((tiles) => {
        if (live) setLoaded(Object.fromEntries(ids.map((key, i) => [key, tiles[i]])))
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [keys])
  const ready = visible && loaded.city
  const locations = JSON.stringify(points)
  const width = view?.width,
    zoom = view?.zoom,
    left = view?.style.left,
    top = view?.style.top
  useLayoutEffect(() => {
    if (!ready) return
    const tiles = keys
      .split(',')
      .map((id) => loaded[id])
      .filter(Boolean)
    paintMap(canvas.current, tiles, { width, zoom, style: { left, top } }, w, h, JSON.parse(locations), dark)
  }, [ready, keys, loaded, width, zoom, left, top, w, h, locations, dark])
  // At Dongguan’s latitude one projected map unit is about 84 metres.
  const ratio = width / 1000 / 84
  const distance = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((v) => v * ratio <= 95) || 10
  return (
    <>
      <canvas
        className="dg-detail"
        ref={canvas}
        hidden={!ready}
        aria-label="东莞街区地图，含道路名称、公共设施及建筑轮廓"
      />
      {visible && (
        <div className="dg-detail-scale">
          <span>
            {failed
              ? '街区数据加载失败'
              : !ready
                ? '加载路网…'
                : zoom >= 8
                  ? '街区'
                  : zoom >= 4
                    ? '街道'
                    : zoom >= 2
                      ? '片区'
                      : '镇街'}{' '}
            · {Number(zoom.toFixed(1))}×
          </span>
          <div style={{ width: distance * ratio }}>
            {distance >= 1000 ? distance / 1000 + ' km' : distance + ' m'}
          </div>
        </div>
      )}
    </>
  )
}
