import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import type { Dataset } from '../supervision/api/supervision.api'
import { wrap } from './archives'
import { useArchives } from './useArchives'
import { categories } from './water-categories.js'
import { decodeTitle, flyToArchive } from './archive-flight'
import { useArchiveMotion } from './useArchiveMotion'
import { ArchiveBusiness } from './ArchiveBusiness'
import './archive-gallery.css'

const pad = (value: number) => String(value).padStart(2, '0')

// Keep the selected cover across record links that remount RegistryPage.
let resume = { group: '全部档案', position: 0, startPaused: false, scope: '' }

export function ArchiveGallery({ data }: { data: Dataset }) {
  const archives = useArchives()
  const scope = archives.map(item => item.id).join(',')
  const groups = ['全部档案', ...new Set(archives.map(item => item.group))]
  const [{ group, position, startPaused }, setSelection] = useState(
    resume.scope === scope ? resume : { group: groups[0], position: 0, startPaused: false, scope },
  )
  const items = group === groups[0] ? archives : archives.filter(item => item.group === group)
  const count = items.length
  const { gallery, strip, move, current, paused, setPaused, reduced, hovered } = useArchiveMotion(group, position, startPaused)
  const [focus, setFocus] = useState<number | null>(null)
  const preview = items[focus ?? hovered ?? -1]
  const active = items[current] ?? items[0]
  const title = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (title.current && preview && !reduced) return decodeTitle(title.current, preview.title)
  }, [preview, reduced])

  return (
    <section ref={gallery} data-inert-scroll="" className="archive-gallery" aria-label="档案分类"
      aria-roledescription="轮播图" data-paused={paused} data-preview={!!preview}>
      <div className="archive-sky" aria-hidden />
      <div className="archive-orbit" aria-hidden />
      <div className="archive-trail" aria-hidden>
        {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
      </div>
      <ArchiveBusiness />
      <div className="archive-strip" ref={strip} onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const next = wrap(current + (event.key === 'ArrowLeft' ? -1 : 1), count)
        move.current(next, true)
        strip.current?.querySelectorAll('a')[next].focus({ preventScroll: true })
      }}>
        {items.map((item, i) => (
          <a key={item.id} className="archive-slide" href={item.href} style={item.style} draggable={false}
            aria-label={item.title} aria-current={i === current || undefined} tabIndex={i === current ? 0 : -1}
            data-preview={item === preview}
            onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setFocus(i) }}
            onBlur={() => setFocus(null)}
            onClick={event => {
              if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
              resume = { group, position: i, startPaused: paused, scope }
              if (reduced) {
                move.current(i, true)
                return
              }
              event.preventDefault()
              flyToArchive(event.currentTarget, item, () => move.current(i, true))
            }}>
            <span className="archive-face">
              <span className="archive-photo" />
              <span className="archive-caption">
                <strong>{item.id === 'sites' ? <>实验室与<br />产废点档案</> : item.title}</strong>
                <Icon name="ArrowUpRight" size={19} />
              </span>
              <span className="archive-data" aria-hidden>
                <span>ARCHIVE <b> / {item.number}</b></span>
                <span>{item.group}</span>
                {item.id === 'wastes' ? <span>分类 <b>{categories.length} 类</b></span>
                  : <span>记录 <b>{data[item.collection].length} {item.unit}</b></span>}
              </span>
            </span>
            <span aria-hidden className="archive-mirror archive-photo" />
          </a>
        ))}
      </div>
      {preview && <div className="archive-preview" key={preview.id} aria-hidden>
        <div data-long={preview.title.length > 7}><svg viewBox="0 0 34 30" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 1v10q0 8 8 8h21m-10-10 10 10-10 10" />
        </svg><span ref={title}>{preview.title}</span></div>
        <p>{preview.summary}</p>
      </div>}
      {!reduced && <button type="button" className="archive-pause"
        aria-label={paused ? '继续轮播' : '暂停轮播'} title={paused ? '继续轮播' : '暂停轮播'}
        onClick={() => setPaused(!paused)}>
        <svg aria-hidden viewBox="0 0 20 20" width="20" height="20" fill="currentColor">
          <path d={paused ? 'M5 2L18 10 5 18Z' : 'M4 3h4v14H4ZM12 3h4v14h-4Z'} />
        </svg>
      </button>}
      <div className="archive-controls">
        <button type="button" aria-label="上一类档案" onClick={() => move.current(current - 1)}>
          <Icon name="ArrowRight" size={20} />
        </button>
        <label className="archive-filter">
          {group}
          <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.5">
            <path d="M1 4h16M4 9h10M7 14h4" />
          </svg>
          <select aria-label="筛选档案分类" value={group} onChange={event => {
            setSelection({ group: event.target.value, position: 0, startPaused: paused, scope })
          }}>
            {groups.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" aria-label="下一类档案" onClick={() => move.current(current + 1)}>
          <Icon name="ArrowRight" size={20} />
        </button>
      </div>
      <div className="archive-ticks">
        <span aria-live={paused || reduced ? "polite" : "off"} aria-atomic="true">{pad(current + 1)}<span className="archive-sr">{active.title}</span></span>
        {items.map((item, i) => (
          <button key={item.id} type="button" aria-label={'定位到' + item.title} title={item.title}
            aria-pressed={i === current} onClick={() => move.current(i)} />
        ))}
        <span>{pad(count)}</span>
      </div>
    </section>
  )
}
