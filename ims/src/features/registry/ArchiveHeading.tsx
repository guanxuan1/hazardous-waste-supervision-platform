import { Icon } from '../../components/icons/Icon'
import { wrap } from './archives'
import { useArchives } from './useArchives'
import { ArchiveBusiness } from './ArchiveBusiness'
import './archive-pages.css'

export function ArchiveHeading({ page }: { page: string }) {
  const archives = useArchives()
  const index = archives.findIndex(item => item.id === page)
  const current = archives[index]
  return (
    <div className="archive-heading">
      <div className="archive-path">
        <a href="#registry" className="archive-back"><Icon name="ArrowRight" size={16} />返回档案</a>
        <span aria-hidden>/</span>
        <span>{current.number} / {String(archives.length).padStart(2, '0')}</span>
        {[-1, 1].map(step => {
          const target = archives[wrap(index + step, archives.length)]
          return (
            <a key={step} href={target.href} aria-label={target.title} title={target.title}>
              <Icon name="ChevronRight" size={16} />
            </a>
          )
        })}
      </div>
      <h1>{current.title}</h1>
      {(page === 'companies' || page === 'registry') && <ArchiveBusiness />}
    </div>
  )
}
