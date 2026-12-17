import { $, clean, ib, esc } from './controls.js'
const dialog = $('#dialog')
export function close() {
  if (dialog.open) dialog.close()
  dialog.innerHTML = ''
  clean()
}
export function modal(title, html) {
  dialog.innerHTML = `<div class="modalTop bar"><h2 id="modal-title">${esc(title)}</h2>${ib('X', '关闭', close)}</div><div class="modalBody stack">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  clean()
}
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
})
dialog.addEventListener('click', (e) => {
  if (
    e.target === dialog &&
    (e.offsetX < 0 || e.offsetY < 0 || e.offsetX > dialog.clientWidth || e.offsetY > dialog.clientHeight)
  )
    close()
})
