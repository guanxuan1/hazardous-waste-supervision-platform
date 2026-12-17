import { useEffect, useRef, useState } from 'react'
import { stageAtProgress, stages, wrapStage } from '../content/catalog'

export function useWorkflow() {
  const flow = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const phase = useRef(-1)
  const [index, setIndex] = useState(0)
  const [compact, setCompact] = useState(false)
  const [tracking, setTracking] = useState(false)

  useEffect(() => {
    const block = stage.current
    if (!block) return
    const narrow = matchMedia('(max-width: 760px)')
    const canTrack = matchMedia(
      '(min-width: 1000px) and (min-height: 680px) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    )
    const columns = Array.from(block.children)
    function configure() {
      setCompact(narrow.matches)
      setTracking(canTrack.matches && columns.every((el) => el.clientHeight < innerHeight - 118))
    }
    configure()
    const observer = new ResizeObserver(configure)
    columns.forEach((el) => observer.observe(el))
    window.addEventListener('resize', configure)
    canTrack.addEventListener('change', configure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', configure)
      canTrack.removeEventListener('change', configure)
    }
  }, [])

  useEffect(() => {
    const section = flow.current
    const block = stage.current
    if (!section || !block || !tracking) return
    let frame = 0
    const update = () => {
      frame = 0
      const range = section.offsetHeight - block.offsetHeight
      if (range <= 0) return
      const progress = (68 - section.getBoundingClientRect().top) / range
      if (progress < -0.05 || progress > 1.05) {
        phase.current = -1
        return
      }
      const next = stageAtProgress(progress)
      if (next !== phase.current) {
        phase.current = next
        setIndex(next)
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [tracking])

  function select(next: number) {
    const i = wrapStage(next)
    setIndex(i)
    const section = flow.current
    const block = stage.current
    if (!tracking || !section || !block) return
    const range = section.offsetHeight - block.offsetHeight
    const y = section.getBoundingClientRect().top
    if (y <= 69 && y >= 67 - range) {
      // Keep the view anchored while moving to the chosen phase in the scroll rail.
      phase.current = i
      window.scrollTo({ top: scrollY + y - 68 + (range * i) / (stages.length - 1), behavior: 'instant' })
    }
  }

  return { flow, stage, compact, tracking, index, select }
}
