import { Icon } from '../../components/icons/Icon'
import { wrap } from './archives'
import { businessEnd, canVisit } from '../../router/audience'
import { useWorkspace } from '../supervision/stores/workspace'
import { useArchives } from './useArchives'
import { ArchiveBusiness } from './ArchiveBusiness'
import './archive-pages.css'

export function ArchiveHeading({ page }: { page: string }) {
  const showIndex = useWorkspace(s => canVisit(s.current ?? '访客', 'registry'))
  const end = useWorkspace(s => businessEnd(s.current ?? '访客'))
  const archives = useArchives()
  const index = archives.findIndex(item => item.id === page)
  const current = archives[index]
  return (
    <div className="archive-heading">
      <div className="archive-path">
        {showIndex && <a href="#registry" className="archive-back"><Icon name="ArrowRight" size={16} />返回档案</a>}
        {showIndex && <span aria-hidden>/</span>}
        {archives.length > 1 && <span>{current.number} / {String(archives.length).padStart(2, '0')}</span>}
        {archives.length > 1 && [-1, 1].map(step => {
          const target = archives[wrap(index + step, archives.length)]
          return (
            <a key={step} href={target.href} aria-label={target.title} title={target.title}>
              <Icon name="ChevronRight" size={16} />
            </a>
          )
        })}
      </div>
      <h1>{page !== 'companies' ? current.title : end === '产废企业端' ? '企业信息'
        : end === '处置企业端' ? '单位信息' : current.title}</h1>
      {(page === 'companies' || page === 'registry') && <ArchiveBusiness />}
    </div>
  )
}
