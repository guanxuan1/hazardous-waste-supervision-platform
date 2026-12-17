import { useEffect } from 'react'
import { FacilityScene } from '../../features/portal/components/FacilityScene'
import { ModuleIndex } from '../../features/portal/components/ModuleIndex'
import { Workflow } from '../../features/portal/components/Workflow'
import { chapters } from '../../features/portal/content/catalog'

export function HomePage() {
  useEffect(() => {
    const chapter = chapters.find((c) => '#' + c.id === location.hash)
    if (chapter && window.scrollY === 0) {
      document.getElementById(chapter.id)?.scrollIntoView({ behavior: 'instant' })
    }
    if (!('IntersectionObserver' in window)) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const entering = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entering.unobserve(entry.target)
          if (!reduce.matches && entry.target.animate) {
            entry.target.animate(
              [
                { opacity: 0.08, transform: 'translateY(35px)' },
                { opacity: 1, transform: 'translateY(0)' },
              ],
              { duration: 620, easing: 'cubic-bezier(.2,.72,.22,1)' },
            )
          }
        }
      },
      { threshold: 0.08 },
    )
    document.querySelectorAll('[data-enter], .modules-list a').forEach((el) => entering.observe(el))
    return () => entering.disconnect()
  }, [])
  return (
    <>
      <FacilityScene />
      <Workflow />
      <ModuleIndex />
    </>
  )
}
