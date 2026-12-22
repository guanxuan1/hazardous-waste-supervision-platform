import { $, btn, esc } from './controls.js'
import { modal, close } from './dialog.js'

// A suggested list remains open to new values. A normal select is still a closed list.
export function setChoices(select, choices, value = '', allowOther = true) {
  const items = [...new Set([...choices, value].filter(Boolean))]
  select.replaceChildren(new Option('请选择', ''), ...items.map((item) => new Option(item, item)))
  if (allowOther) {
    select.add(new Option('手动填写…', '__manual__'))
    select.lastElementChild.dataset.custom = ''
  }
  select.hidden = allowOther && !items.length
  select.value = select.hidden ? '__manual__' : value
  const input = select.nextElementSibling
  input.id = select.id + '-manual'
  select.previousElementSibling.htmlFor = select.hidden ? input.id : select.id
  input.value = ''
  select.onchange = (event) => {
    const manual = !select.disabled && select.selectedOptions[0]?.hasAttribute('data-custom')
    input.disabled = input.hidden = !manual
    input.required = manual && select.required
    if (manual && event) input.focus()
  }
  select.onchange()
}

export function form(title, fields, callback, submitText = '确认', host = { modal, close }) {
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
    const constraints = ['min', 'max', 'step', 'maxlength', 'pattern', 'accept']
      .filter((a) => rest[a] != null)
      .map((a) => a + '="' + esc(rest[a]) + '"')
      .join(' ')
    const attrs = `name="${esc(key)}" ${required ? 'required' : ''} ${rest.displayOnly ? 'readonly disabled' : ''} placeholder="${esc(placeholder)}" ${constraints} ${type === 'number' && rest.step == null ? 'step="any"' : ''}`
    const control = rest.allowOther
      ? `<select ${attrs}></select><input type="text" ${constraints} aria-label="手动填写${esc(label)}" placeholder="请输入${esc(label)}" hidden disabled>`
      : type === 'select'
        ? `<select ${attrs}>${!required || !value ? '<option value="">请选择</option>' : ''}${options
            .map((o) => {
              const id = typeof o === 'object' ? o.value : o
              return `<option value="${esc(id)}" ${String(id) === String(value) ? 'selected' : ''}>${esc(o?.label ?? id)}</option>`
            })
            .join('')}</select>`
        : type === 'textarea'
          ? `<textarea ${attrs} rows="3">${esc(value)}</textarea>`
          : `<input type="${esc(type)}" ${attrs} value="${esc(value)}">`
    return `<div class="field ${type === 'textarea' || rest.full || fields.length === 1 ? 'wide' : ''}"><label for="editor-${esc(key)}">${esc(label)}${required ? '<em> *</em>' : ''}</label>${control}${rest.hint ? '<small>' + esc(rest.hint) + '</small>' : ''}</div>`
  }
  host.modal(
    title,
    `<form id="editor"><div class="formFields">${fields.map(field).join('')}</div><div class="errorText" role="alert"></div><div class="flex end">${btn('取消', host.close)}<button type="submit" class="btn primary">${esc(submitText)}</button></div></form>`,
  )
  const f = $('#editor', host.root)
  for (const { key, options, value, allowOther } of fields) {
    const ctrl = f.elements.namedItem(key)
    ctrl.id = 'editor-' + key
    if (allowOther) setChoices(ctrl, options, value)
  }
  f.onsubmit = async (e) => {
    e.preventDefault()
    const submit = $('[type=submit]', f)
    submit.disabled = true
    try {
      const values = {}
      for (const [k, v] of new FormData(f)) {
        const ctrl = f.elements.namedItem(k)
        const raw = ctrl.selectedOptions?.[0]?.hasAttribute('data-custom') ? ctrl.nextElementSibling.value : v
        values[k] =
          ctrl.type === 'number' && raw !== '' ? Number(raw) : typeof raw === 'string' ? raw.trim() : raw
        if (ctrl.required && values[k] === '') throw Error('请填写必填项目')
      }
      if ((await callback(values)) !== false && f.isConnected) host.close()
    } catch (error) {
      $('.errorText', f).textContent = error.message
    } finally {
      submit.disabled = false
    }
  }
  f.querySelector(':is(input,textarea,select):enabled:not([hidden])')?.focus({ preventScroll: true })
  return f
}
