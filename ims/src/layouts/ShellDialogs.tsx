import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../components/icons/Icon'
import { resourceDetail } from '../features/registry/records.js'
import type { Operations } from '../features/supervision/operations'
import { useWorkspace } from '../features/supervision/stores/workspace'
import { titles } from '../router/navigation'

export type Panel = 'help' | 'search' | 'account'
const guide = [
  ['approval', '提交产废申报并审批'],
  ['booking', '选择处置单位和预约时间'],
  ['dispatch', '匹配运力并派车'],
  ['handover', '登记现场交接量'],
  ['receive', '按实签收'],
  ['disposal', '完成处置并登记回执'],
  ['review', '核查差异并复核归档'],
]
function Help({ today }: { today: string }) {
  return (
    <>
      <p>
        按 <kbd>/</kbd> 搜索功能或凭证编号，按 Esc 关闭弹窗。右上角可切换演示岗位。
      </p>
      <div className="guide">
        {guide.map(([page, text], i) => (
          <a key={page} href={'#' + page} className="btn ghost">
            0{i + 1}　{text}
            <Icon name="ArrowRight" />
          </a>
        ))}
      </div>
      <p className="muted">演示业务日为 {today}。地图点位和轨迹为示意。请勿录入真实敏感数据。</p>
    </>
  )
}
interface DialogProps {
  context: Operations
  close: () => void
}
function Accounts({ context, close }: DialogProps) {
  const { select, current } = useWorkspace()
  return (
    <>
      <p className="muted">
        切换后按所选岗位限制办理操作，所有岗位可查看演示记录。演示管理员可走通完整流程。
      </p>
      <div className="rolelist">
        {context.data.users
          .filter((u) => u.status === '启用')
          .map((user) => (
            <button
              type="button"
              key={user.id}
              className={'btn ' + (current?.account === user.account ? 'primary' : '')}
              onClick={() => {
                select(user)
                close()
              }}
            >
              <Icon name={current?.account === user.account ? 'CheckCircle2' : 'UserRound'} />
              <span>
                {user.role}
                {user.role !== user.name && <small>{user.name}</small>}
              </span>
            </button>
          ))}
      </div>
    </>
  )
}
function Search({ context: c, close }: DialogProps) {
  const [value, set] = useState('')
  const q = value.trim().toLowerCase()
  const hits: { label: string; category: string; run: () => void }[] = []
  function hit(label: string, category: string, run: () => void, extra?: unknown) {
    if (
      hits.length < 30 &&
      ((label + category).toLowerCase().includes(q) ||
        (extra && JSON.stringify(extra).toLowerCase().includes(q)))
    )
      hits.push({ label, category, run })
  }
  Object.entries(titles).forEach(([k, title]) => hit(title, '功能入口', () => c.go(k)))
  c.data.batches.forEach((b) => hit(b.id + '　' + b.company, b.status, () => c.detail(b.id), b))
  for (const key of ['companies', 'vehicles', 'sites', 'devices'] as const) {
    c.data[key].forEach((row) => hit(row.name, titles[key], () => resourceDetail(key, row, c), row))
  }
  c.data.alerts.forEach((a) => hit(a.id + '　' + a.type, a.status, () => c.alert(a), a.company))
  function open(index: number) {
    if (!hits[index]) return
    close()
    hits[index].run()
  }
  return (
    <>
      <label className="lookup">
        <Icon name="Search" />
        <input
          id="finder"
          type="search"
          value={value}
          placeholder="搜索功能、企业、批次、车牌、联单或回执"
          aria-label="关键词"
          onChange={(e) => set(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) open(0)
          }}
        />
      </label>
      <div id="matches">
        {hits.length ? (
          hits.map(({ label, category }, i) => (
            <button key={i} type="button" className="btn hit" onClick={() => open(i)}>
              {label}
              <small>{category}</small>
              <Icon name="ArrowUpRight" size={16} />
            </button>
          ))
        ) : (
          <div className="empty">未找到相关内容</div>
        )}
      </div>
    </>
  )
}
export function ShellDialogs({ panel, context, close }: DialogProps & { panel: Panel }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    dialog?.querySelector('input')?.focus()
    return () => dialog?.close()
  }, [])
  const done = () => {
    ref.current?.close()
    close()
  }
  const screens: Record<Panel, [string, ReactNode]> = {
    account: ['切换演示岗位', <Accounts context={context} close={done} />],
    search: ['全局搜索', <Search context={context} close={done} />],
    help: ['使用帮助', <Help today={context.today} />],
  }
  const [title, content] = screens[panel]
  return (
    <dialog
      ref={ref}
      aria-labelledby="shell-dialog-title"
      onCancel={done}
      onClick={(e) => {
        if (e.target === ref.current) done()
      }}
    >
      <div className="modalTop bar">
        <h2 id="shell-dialog-title">{title}</h2>
        <button className="ib" aria-label="关闭" onClick={done}>
          <Icon name="X" />
        </button>
      </div>
      <div className="modalBody stack">{content}</div>
    </dialog>
  )
}
