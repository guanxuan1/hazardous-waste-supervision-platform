import { btn, esc } from '../../../components/operations/ui.js'
import { missingFiles } from './records.js'
import { useWorkspace } from '../../supervision/stores/workspace'

export function batchCandidates(c, rows) {
  return c.role === '企业经办人' ? rows.filter(r => r.company === c.actorCompany && r.status === '草稿' &&
    ['filing','change','annual','agreement','pickup','quality','supplement'].includes(r.kind)) : []
}

export function batchDialog(c, rows, profiles) {
  const drafts = batchCandidates(c,rows)
  let started = false
  const selected = new Set()
  const checks = drafts.map(r => {
    const missing = missingFiles(r,profiles.get(r.company))
    if (r.kind === 'pickup' && !r.evidence?.permitted) missing.push('定性及资质核查')
    return '<label class="ww-batch-choice"><input type="checkbox" value="' + esc(r.id) + '">' +
      esc([r.id,r.waterType,r.destination,r.year].filter(Boolean).join(' · ')) +
      (missing.length ? '<small class="ww-warn">待补 ' + esc(missing.join('、')) + '</small>' : '') + '</label>'
  }).join('')
  async function send() {
    if (started || !selected.size) return
    started = true
    let version = c.version
    const results = []
    let stop = false
    for (const id of selected) {
      if (stop) { results.push([id,'未提交，请刷新后重试']); continue }
      const store = useWorkspace.getState()
      if (store.current?.id !== c.current?.id || store.state?.version !== version) {
        results.push([id,'已停止，账号或版本已变化'])
        stop = true
        continue
      }
      try {
        const saved = await store.submit({action:'submit',key:'dossiers',id,fields:{}},version)
        version = saved.version
        results.push([id,'已提交'])
      } catch (e) {
        results.push([id,e.message || '未确认，请先核对原单'])
        stop = ![400,409].includes(e.status)
      }
    }
    if (useWorkspace.getState().current?.id === c.current?.id)
      c.modal('批量提交结果', results.map(([id,result]) => '<p>' + esc(id + '　' + result) + '</p>').join('') +
        '<small>失败项保留草稿。重试前请先核对原单。</small>')
  }
  c.modal('批量提交 · 核对当前筛选的草稿','<p>勾选后逐笔提交。缺件或核查未通过的单据保留在草稿中。</p>' +
    '<div id="ww-drafts">' + checks + '</div>' + btn('确认提交',send,'primary'))
  document.querySelectorAll('#ww-drafts input').forEach(el => {
    el.onchange = () => el.checked ? selected.add(el.value) : selected.delete(el.value)
  })
}
