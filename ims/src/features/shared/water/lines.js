import { esc } from '../../../components/operations/ui.js'
import { procedures, requiredFiles, waterTypes, overLimit } from './records.js'

const types = ['清洗废水', '检测废水', '研磨废水', '漂洗废水']
export const options = (values) => values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')
const choice = (name, label, choices, value) =>
  `<label>${label}<select data-key="${name}"><option value="">请选择</option>${choices.map((v) =>
    `<option ${v === value ? 'selected' : ''} value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`
const input = (name, label, value, attrs = '') =>
  `<label>${label}<input data-key="${name}" value="${esc(value)}" ${attrs}></label>`
const number = (name, label, value, step = '0.001') =>
  input(name, label, value, `type="number" min="0" step="${step}" inputmode="decimal"`)

// The common editor owns the submit and version checks. Read repeated inputs
// by row so empty readings remain absent and never become zero.
function lines(editor, title, initial, render, before) {
  const section = document.createElement('fieldset')
  section.className = 'ww-group'
  section.innerHTML = `<legend>${title}</legend><div class="ww-list"></div>
    <button class="btn compact" type="button">＋ 添加明细</button><small role="status"></small>`
  before.before(section)
  const list = section.querySelector('.ww-list')
  const hint = section.querySelector('small')
  const addButton = section.querySelector('button')
  function add(item, focus = false) {
    const row = document.createElement('div')
    row.className = 'ww-line'
    row.innerHTML = render(item) + '<button class="btn ghost compact" type="button">移除</button>'
    list.append(row)
    row.querySelector('button').onclick = () => {
      row.remove()
      addButton.focus()
      section.dispatchEvent(new Event('input', { bubbles: true }))
    }
    if (focus) row.querySelector('input,select').focus()
  }
  const reset = (rows) => {
    list.replaceChildren()
    for (const row of rows.length ? rows : [{}]) add(row)
  }
  reset(initial)
  addButton.onclick = () => {
    add({}, true)
    section.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const read = () => Array.from(list.children, (row) => {
    const values = {}
    for (const el of row.querySelectorAll('[data-key]')) {
      if (!el.disabled && el.value.trim()) values[el.dataset.key] = el.type === 'number' ? el.valueAsNumber : el.value.trim()
    }
    return values
  })
  function restrict(categories) {
    addButton.hidden = list.children.length >= categories
    for (const line of list.children) line.querySelector('button').hidden = list.children.length === 1
  }
  return { section, list, hint, read, reset, restrict }
}

export function profileLines(editor, data, row) {
  const before = editor.elements.permit.parentElement
  const checks = document.createElement('fieldset')
  checks.className = 'ww-group'
  const selected = row.procedures ?? [procedures[0]]
  checks.innerHTML = `<legend>环保手续</legend>
    <small>前三项最多选一项，第四、五项可同时选择。临时转运单独办理。</small>
    <div class="ww-checks">${procedures.map((title) =>
      `<label><input type="checkbox" value="${esc(title)}" ${selected.includes(title) ? 'checked' : ''}>${esc(title)}</label>`,
    ).join('')}</div>`
  before.before(checks)
  const boxes = [...checks.querySelectorAll('input')]
  const checked = () => boxes.filter((el) => el.checked).map((el) => el.value)
  const approved = data.dossiers.filter(r => r.kind === 'filing' && r.status === '通过审核' && r.effective !== false)
    .flatMap(r => waterTypes(r).map(w => w.waterType)).filter(name => name?.endsWith('废水'))
  const possible = [...new Set([...approved, ...types])]
  const details = lines(editor, '批复废水明细', waterTypes(row), (item) =>
    input('waterType', '废水类别', item.waterType, 'list="ww-types" placeholder="选择或输入废水类别"') +
    number('limit', '批复水量（吨/年）', item.limit), editor.querySelector('.ww-end'))
  details.section.insertAdjacentHTML('beforeend', `<datalist id="ww-types">${options(possible)}</datalist>`)
  const update = () => {
    const daily = boxes[1].checked
    for (const el of details.list.querySelectorAll('[data-key="limit"]')) {
      el.disabled = daily
      el.placeholder = daily ? '按日计量' : ''
    }
    const permit = boxes[0].checked || daily
    for (const name of ['permit', 'permitExpiry', 'permitNo']) {
      const required = name === 'permit' ? permit : boxes[3].checked || boxes[5].checked
      const control = editor.elements[name]
      control.disabled = control.parentElement.hidden = !required
      control.parentElement.classList.toggle('ww-needed', required)
    }
    const amount = daily ? '默认每天 3 吨，无需填写年量。' :
      boxes[0].checked || boxes[2].checked ? '每类废水均需填写批复水量。' : ''
    details.hint.textContent = amount + '保存草稿后请上传' +
      requiredFiles({ kind: 'filing', procedures: checked() }).join('、') + '。'
  }
  boxes.forEach((el, index) => {
    el.onchange = () => {
      if (el.checked) boxes.forEach((other, i) => {
        if (i !== index && (index === 5 || i === 5 || (index < 3 && i < 3))) other.checked = false
      })
      update()
    }
  })
  details.section.addEventListener('input', update)
  update()
  return () => {
    const items = details.read().filter((item) => Object.keys(item).length)
    return { procedures: checked(), waterTypes: items }
  }
}

export function contractLines(editor, row, getProfile) {
  const details = lines(editor, '合同签订明细', row.items || [], (item) =>
    choice('waterType', '已批准类别', waterTypes(getProfile()).map((w) => w.waterType), item.waterType) +
    '<span class="ww-limit"></span>' + number('contractAmount', '签订水量（吨/年）', item.contractAmount, '0.0001'),
  editor.elements.explanation.parentElement)
  const read = () => details.read().filter((item) => Object.keys(item).length)
  function update() {
    const profile = getProfile()
    details.restrict(waterTypes(profile).length)
    for (const line of details.list.children) {
      const limit = waterTypes(profile).find((w) => w.waterType === line.querySelector('select').value)?.limit
      line.querySelector('.ww-limit').textContent = limit == null ? '年批复量待核' : '批复 ' + limit + ' 吨/年'
    }
    const excess = overLimit(read(), profile)
    details.hint.classList.toggle('ww-warn', !!excess.length)
    details.hint.textContent = excess.length
      ? excess.join('、') + '超过批复水量。提交前请填写超量说明，并上传超量证明和转移合同。'
      : '签订水量最多四位小数。保存草稿后请上传转移合同。'
    const explanation = editor.elements.explanation
    explanation.disabled = explanation.parentElement.hidden = !excess.length
    explanation.parentElement.classList.toggle('ww-needed', !!excess.length)
  }
  details.section.addEventListener('input', update)
  editor.elements.company.addEventListener('change', () => {
    details.reset([])
    update()
  })
  update()
  return () => ({items: read()})
}

export function annualLines(editor, row, parents) {
  const { parent } = editor.elements
  let signed = []
  const section = lines(editor, '年度计划明细 · 每种废水一行', [], (item) =>
    choice('waterType', '合同废水类别', signed.map(w => w.waterType), item.waterType || (signed.length === 1 ? signed[0].waterType : '')) +
    number('amount', '计划转移量（吨）', item.amount) +
    '<small class="ww-quota"></small>', editor.querySelector('.ww-end'))
  const update = () => {
    section.restrict(signed.length)
    let total = 0
    const used = new Set()
    for (const node of section.list.children) {
      const select = node.querySelector('select')
      const type = select.value
      const ref = signed.find(w => w.waterType === type)
      select.setCustomValidity(type && used.has(type) ? '请合并相同类别' : '')
      used.add(type)
      const amount = Number(node.querySelector('[data-key="amount"]').value)
      total += Math.round(amount * 1000)
      const hint = node.querySelector('small')
      const exceeds = ref?.limit != null && amount > ref.limit
      const over = ref?.contractAmount != null && amount > ref.contractAmount
      hint.classList.toggle('ww-warn', exceeds || over)
      hint.textContent = ref ? [
        ref.limit == null ? '未明确批复年量' : '批复 ' + ref.limit + ' 吨',
        ref.contractAmount == null ? '' : '签订 ' + ref.contractAmount + ' 吨',
        exceeds && '超过批复量', over && '超过签订量',
      ].filter(Boolean).join(' · ') : '请从合同中选择类别'
    }
    section.hint.textContent = '年度合计 ' + total / 1000 + ' 吨。同一合同同年同类不可重复申报。'
  }
  const reset = () => {
    const agreement = parents.find(p => p.id === parent.value)
    signed = agreement?.items?.length ? agreement.items : waterTypes(agreement)
    section.reset(row.parent === parent.value ? row.planLines || [row] : signed.map(({ waterType }) => ({waterType})))
    update()
  }
  parent.onchange = reset
  section.section.classList.add('ww-annual')
  section.section.addEventListener('input', update)
  reset()
  return () => ({ planLines: section.read().filter(line => Object.keys(line).length) })
}
