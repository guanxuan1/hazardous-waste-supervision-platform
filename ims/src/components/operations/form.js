import { $, btn, esc } from './controls.js'
import { modal, close } from './dialog.js'
export function form(title, fields, callback, submitText = '确认') {
  function field({
    key,
    label,
    type = 'text',
    options = [],
    value = '',
    required = false,
    placeholder = '',
    ...rest
  }) {
    const attrs = `name="${esc(key)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}" ${[
      'min',
      'max',
      'step',
      'maxlength',
      'pattern',
      'accept',
    ]
      .filter((a) => rest[a] != null)
      .map((a) => a + '="' + esc(rest[a]) + '"')
      .join(' ')} ${type === 'number' && rest.step == null ? 'step="any"' : ''}`
    const control =
      type === 'select'
        ? `<select ${attrs}>${!required || !value ? '<option value="">请选择</option>' : ''}${options
            .map((o) => {
              const id = typeof o === 'object' ? o.value : o
              return `<option value="${esc(id)}" ${String(id) === String(value) ? 'selected' : ''}>${esc(o?.label ?? id)}</option>`
            })
            .join('')}</select>`
        : type === 'textarea'
          ? `<textarea ${attrs} rows="3">${esc(value)}</textarea>`
          : `<input type="${esc(type)}" ${attrs} value="${esc(value)}">`
    return `<label class="field ${type === 'textarea' || rest.full || fields.length === 1 ? 'wide' : ''}"><span>${esc(label)}${required ? '<em> *</em>' : ''}</span>${control}${rest.hint ? '<small>' + esc(rest.hint) + '</small>' : ''}</label>`
  }
  modal(
    title,
    `<form id="editor"><div class="formFields">${fields.map(field).join('')}</div><div class="errorText" role="alert"></div><div class="flex end">${btn('取消', close)}<button type="submit" class="btn primary">${esc(submitText)}</button></div></form>`,
  )
  const f = $('#editor')
  f.onsubmit = async (e) => {
    e.preventDefault()
    const submit = $('[type=submit]', f)
    submit.disabled = true
    try {
      const values = {}
      for (const [k, v] of new FormData(f)) {
        const ctrl = f.elements.namedItem(k)
        values[k] = ctrl.type === 'number' && v !== '' ? Number(v) : typeof v === 'string' ? v.trim() : v
        if (ctrl.required && values[k] === '') throw Error('请填写必填项目')
      }
      if ((await callback(values)) !== false && f.isConnected) close()
    } catch (error) {
      $('.errorText', f).textContent = error.message
    } finally {
      submit.disabled = false
    }
  }
  f.querySelector('input,textarea,select')?.focus({ preventScroll: true })
  return f
}
