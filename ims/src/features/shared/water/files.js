import { materialControls, screening } from './materials.js'
import { btn, esc, icon } from '../../../components/operations/ui.js'
import { returnToPortal } from '../../../api/session'
import { field } from '../record-controls.js'
import { editable, isProfile, missingFiles, requiredFiles } from './records.js'

const path = (file) => '/api/v1/file/' + encodeURIComponent(file.id)
const download = (file) => '<a class="btn compact" download href="' + path(file) + '">' + icon('FileDown', 16) + '下载</a>'

export function readFile(file) {
  if (!file || !file.size) throw Error('请选择非空文件')
  if (file.size > 1048576) throw Error('文件超过 1 MB')
  if (!['image/png', 'image/jpeg', 'application/pdf'].includes(file.type)) throw Error('仅支持 PDF、PNG 或 JPEG 文件')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('文件读取失败，请重试'))
    reader.readAsDataURL(file)
  })
}

export function uploadFile(c, r, profile) {
  const extra = isProfile(r.kind) ? ['验收意见', '排污许可证'] : (r.kind === 'agreement' || r.kind === 'annual' && (r.exceeds || r.overContract)) ? ['超量证明'] : []
  const options = [...new Set([...requiredFiles(r, profile), ...extra, '其他佐证'])]
  const first = missingFiles(r, profile)[0] || options[0]
  const form = c.form('添加附件 · ' + r.id, [
    field('purpose', '附件用途', 'select', first, { options, full: true }),
    field('attachment', '选择文件', 'file', '', {
      full: true, accept: '.pdf,.jpg,.jpeg,.png',
      hint: '支持 PDF、PNG 或 JPEG，大小不超过 1 MB。演示时请使用虚构文件。',
    }),
    field('note', '附件说明', 'textarea', '', { required: false }),
  ], async (v) => {
    const file = form.elements.attachment.files[0]
    const dataURL = await readFile(file)
    return c.act('upload', 'dossiers', r.id, { name: file.name, purpose: v.purpose, note: v.note || v.purpose, dataURL })
  }, '上传附件')
}

function remove(c, r, file) {
  c.form('删除附件 · ' + r.id, [
    field('file', '确认从当前版本删除此附件', 'text', file.name, { displayOnly: true, full: true }),
    field('note', '删除说明', 'textarea', '', { required: false }),
  ], (v) => c.act('deleteFile', 'dossiers', r.id, { fileId: file.id, note: v.note }), '删除附件')
}

async function preview(c, file, back, button) {
  // Always recheck access via the authorised binary route, including older submissions.
  const response = await fetch(path(file), { credentials: 'same-origin', cache: 'no-store' })
  if (response.status === 401) return returnToPortal()
  if (!response.ok) throw Error('无法预览，请核对文件权限或刷新重试')
  const blob = await response.blob()
  const src = await readFile(blob)
  if (!button.isConnected) return
  const view = blob.type === 'application/pdf'
    ? '<object type="application/pdf" data="' + src + '">浏览器不支持 PDF 预览，请下载查看。</object>'
    : '<img alt="' + esc(file.name) + '" src="' + src + '">'
  c.modal('预览 · ' + file.name, '<div class="flex">' + btn('返回单据', back) + download(file) +
    '</div><div class="ww-preview">' + view + '</div>')
}

export function documents(c, r, back, current = true) {
  const canRemove = current && c.can('企业经办人') && editable(r)
  return (r.files || []).map((file) =>
    '<section class="ww-file"><div><strong>' + esc(file.purpose || '历史附件') + ' · ' + esc(file.name) +
    '</strong><small>' + esc([file.time, file.note].filter(Boolean).join(' · ')) + '</small>' +
    screening(file) + (file.sha256 ? '<small>SHA-256　' + esc(file.sha256) + '</small>' : '') +
    '</div><div class="flex">' + btn('预览', (event) => preview(c, file, back, event.target.closest('button')), 'compact') +
    download(file) + (r.kind && materialControls(c,r,file) || '') + (canRemove && !file.supersededBy && file.purpose!=='工单补证' && !file.references?.length && !['需补传','待核验'].includes(file.verification) ? btn('删除附件', () => remove(c, r, file), 'compact ghost') : '') +
    '</div></section>').join('')
}
