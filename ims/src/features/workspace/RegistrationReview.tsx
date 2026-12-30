import { useState, type FormEvent } from 'react'
import { registrationRequest, type Registration } from '../../../../frontend/src/components/account/registrationApi'
import { useWorkspace } from '../supervision/stores/workspace'
import { useRegistrationQueue } from './useRegistrationQueue'
import './registration-review.css'

export function RegistrationReview({ focusId }: { focusId?: string } = {}) {
  const jurisdiction = useWorkspace(s => s.state?.demoJurisdiction)
  const load = useWorkspace(s => s.load)
  const queue = useRegistrationQueue()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  // Keep the same keyed form if another reviewer handles the application while we are typing.
  const [drafts, setDrafts] = useState<Registration[]>([])
  const live = new Map(queue.rows.map(row => [row.id, row.revision]))
  const stale = drafts.filter(row => live.get(row.id) !== row.revision)
  const staleIds = new Set(stale.map(row => row.id))
  const term = query.trim().toLowerCase()
  const rows = [...stale, ...queue.rows.filter(row => !staleIds.has(row.id))].filter(row =>
    [row.id, row.kind, row.company, jurisdiction || row.zone].join(' ').toLowerCase().includes(term),
  ).sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId))

  async function submit(e: FormEvent<HTMLFormElement>, row: Registration) {
    e.preventDefault()
    if (saving || queue.loading || !queue.allowed || staleIds.has(row.id)) return
    const input = new FormData(e.currentTarget)
    const decision = input.get('decision')
    setError('')
    setNotice('')
    if (decision === '通过审核' && !input.has('checked')) {
      setError('请确认已线下核实主体身份和经办人授权。模拟验证码不能证明身份。')
      return
    }
    setSaving(true)
    try {
      const result = await registrationRequest<Registration>('review', {
        id: row.id, revision: row.revision, decision, note: input.get('note'), checked: input.has('checked'),
      })
      setDrafts(previous => previous.filter(item => item.id !== row.id))
      setNotice([row.id, row.company, result.status, result.companyId].filter(Boolean).join(' · '))
      await load()
      if (useWorkspace.getState().error) queue.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : '核验失败，请刷新后重试。')
    } finally {
      setSaving(false)
    }
  }

  if (!queue.allowed) return null
  return (
    <section className="entry-review" aria-label="企业入驻核验" aria-busy={queue.loading}>
      <header>
        <h2>企业入驻与找回核验 <b>{queue.loading || queue.error ? '—' : queue.rows.length}</b></h2>
        <input type="search" aria-label="筛选入驻申请" placeholder="申请编号或企业"
          value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" disabled={saving || queue.loading} onClick={() => {
          setError('')
          setNotice('')
          setDrafts(previous => previous.filter(row => !staleIds.has(row.id)))
          queue.reload()
        }}>刷新入驻申请</button>
      </header>
      {(error || queue.error) && <p role="alert">{error || queue.error}</p>}
      {notice && <p role="status">{notice}</p>}
      {queue.loading && <p>正在加载入驻申请…</p>}
      {!queue.loading && !queue.error && !notice && !rows.length && (
        <p role="status">{term ? '没有匹配的申请，请调整筛选条件。' : '暂无待核验申请。'}</p>
      )}
      {rows.map(row => (
        <details key={row.id + row.revision} open={row.id === focusId || undefined}>
          <summary>
            <span>{row.company}<small>{row.id} · {jurisdiction || row.zone}</small></span>
            <span>{row.kind}<small>{row.submittedAt}</small></span>
          </summary>
          <form onSubmit={e => submit(e, row)}
            onChange={() => setDrafts(previous => previous.some(item => item.id === row.id) ? previous : [...previous, row])}>
            {staleIds.has(row.id) && <p role="alert">申请已变更，已保留填写内容供核对。点击“刷新入驻申请”将清除此旧表单。</p>}
            <p>申请账号　{row.account}　联系人　{row.contact}　手机号　{row.phone}</p>
            {row.address && <p>企业地址　{row.address}</p>}
            {(['license','authorization'] as const).map(key => {
              const file = row[key]
              return file && <p key={key}>
                <a className="btn compact" download={file.name} href={'/api/v1/account/registration-file/'+encodeURIComponent(row.id)+'/'+key}>
                  核对{key === 'license' ? '营业执照' : '经办人授权书'} · V{file.materialVersion}
                </a> {file.materialNo} · {file.screening.model} · {file.screening.status} · {file.screening.region} · {file.screening.reason}
              </p>
            })}
            {row.note && <p>上次意见　{row.note}</p>}
            <p>{row.kind === '找回密码' ? '核验后启用新密码，原会话失效。' : row.kind === '存量认领' ? '通过后授予该单位经办权限，原企业主账号保持不变。' : '通过后建立企业档案并激活企业主账号。'}</p>
            <label><input name="checked" type="checkbox" /> 已线下核实主体身份和经办人授权</label>
            <div className="er-fields">
              <select aria-label="核验结果" name="decision" required defaultValue="">
                <option value="">请选择核验结果</option>
                <option>通过审核</option>
                {row.kind !== '找回密码' && <option>退回修改</option>}
                <option>不予通过</option>
              </select>
              <input name="note" aria-label="核验依据或退回原因" placeholder="核验依据或退回原因" maxLength={400} required />
              <button disabled={saving || queue.loading || staleIds.has(row.id)} type="submit">提交核验结果</button>
            </div>
          </form>
        </details>
      ))}
    </section>
  )
}
