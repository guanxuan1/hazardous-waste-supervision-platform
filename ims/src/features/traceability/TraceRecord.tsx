import { useRef, useLayoutEffect, useState } from 'react'
import { Icon } from '../../components/icons/Icon'
import { saveBlob } from '../../components/operations/download.js'
import { delta, fmt } from '../../components/operations/controls.js'
import type { Dataset } from '../supervision/api/supervision.api'
import { companyFor, relatedReagents, weight, type Order, type Journey } from './trace-stages'
import { title, note, declaration } from './declaration'
import './trace-record.css'

type Props = { order: Order; step: Journey[number]; data: Dataset; demo: boolean; dismiss: () => void }
export function TraceRecord({ order: b, step: s, data, demo, dismiss }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const close = () => dialog.close()
    window.addEventListener('hashchange', close)
    return () => {
      window.removeEventListener('hashchange', close)
      dialog.close()
    }
  }, [])
  const form = s.card === 'declaration' ? declaration(b, data, demo) : null
  async function download() {
    if (!form) return
    try {
      const { makeDocx } = await import('./declaration-docx')
      saveBlob(
        b.id + '-零散工业废水年度计划转移申报表.docx',
        makeDocx(form),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      )
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  const company = s.card === 'company' ? companyFor(b, data) : undefined
  const details: [string, string | undefined][] =
    s.card === 'company'
      ? company
        ? [
            ['档案编号', company.id],
            ['档案状态', company.status],
            ['单位类型', company.type],
            ['所属园区', company.zone],
            ['联系人', company.contact],
            ['联系电话', company.phone?.includes('*') ? '已隐藏' : company.phone],
            ['单位地址', company.address],
            ['本批次产废点', b.site],
          ]
        : [
            ['批次所属园区', b.zone],
            ['本批次产废点', b.site],
          ]
      : s.card === 'receive'
        ? [
            ['接收单位', b.destination],
            ['运输车辆', b.plate],
            ['现场交接量', weight(b.handover)],
            ['末端签收量', weight(b.received)],
            ['交接量 − 签收量', b.received != null && b.handover != null ? weight(delta(b)) : undefined],
            ['签收来源', b.receiveSource],
          ]
        : s.card === 'disposal'
          ? [
              ['处置单位', b.destination],
              ['处置方式', b.method],
              ['签收量', weight(b.received)],
              ['处置量', weight(b.disposed)],
              ['处置回执', b.receipt || undefined],
            ]
          : s.card === 'receipt'
            ? [
                ['电子联单', b.manifest || '待关联'],
                ['处置回执', b.receipt || undefined],
                ['接收单位', b.destination],
                ['处置方式', b.method],
                ['联单状态', b.manifestStatus],
                ['处置量', weight(b.disposed)],
              ]
            : [
                ['产废点', b.site],
                ['业务日期', b.date],
              ]
  const materials = s.card === 'reagent' ? relatedReagents(b, data) : []
  return (
    <dialog
      ref={ref}
      className={'tg-record' + (form ? ' sheet' : '')}
      aria-labelledby="tg-record-title"
      onClose={(e) => {
        if (!e.currentTarget.open) dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
    >
      <div className="tr-bar">
        <Icon name={s.icon} size={20} />
        <b id="tg-record-title">{s.card === 'company' ? '企业档案' : s.title}</b>
        {form && (
          <button onClick={download}>
            <Icon name="Download" size={16} />
            下载申报表
          </button>
        )}
        <button aria-label="关闭记录" onClick={() => ref.current?.close()}>
          <Icon name="X" />
        </button>
      </div>
      <div className="tr-body">
        {failed && <p role="alert">下载失败，请重试。</p>}
        {form ? (
          <>
            <div className="tr-source">{form.source}</div>
            <section className="tr-paper">
              <h3>{title}</h3>
              <table>
                <tbody>
                  {form.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((c, j) =>
                        c.label ? (
                          <th key={j} colSpan={c.span}>
                            {c.text}
                          </th>
                        ) : (
                          <td key={j} colSpan={c.span}>
                            {c.text}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>{note}</p>
            </section>
          </>
        ) : (
          <>
            <div className="tr-source">
              {demo ? '演示数据 · ' : ''}
              {b.id}　{b.waste} · {b.status}
            </div>
            <h3>{b.company}</h3>
            {s.card === 'company' && !company && <p>未匹配到唯一企业档案，仅展示本批次信息。</p>}
            <dl>
              {details.map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value || '待登记'}</dd>
                </div>
              ))}
            </dl>
            {s.card === 'reagent' && (
              <>
                <div className="tr-source">
                  同企业、同点位、同日消耗记录，仅供参考。采购与领用尚未关联批次。
                </div>
                {materials.length ? (
                  materials.map((r) => (
                    <div className="tr-material" key={r.id}>
                      <span>
                        {r.name}
                        <small>
                          {r.id} · {r.status}
                        </small>
                      </span>
                      <strong>{r.usage == null ? '待登记' : fmt(r.usage) + ' kg'}</strong>
                    </div>
                  ))
                ) : (
                  <p>未匹配到试剂消耗记录</p>
                )}
              </>
            )}
            {s.event && (
              <footer>
                {[s.event.action, s.event.time, s.event.role, s.event.note].filter(Boolean).join(' · ')}
              </footer>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}
