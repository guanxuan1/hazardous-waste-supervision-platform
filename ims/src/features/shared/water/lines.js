import { esc } from '../../../components/operations/ui.js'
import { procedures, requiredFiles, waterTypes, overLimit } from './records.js'

const pollutants = ['pH 值', '色度', '化学需氧量', '五日生化需氧量', '悬浮物', '氨氮', '总氮', '总磷', '石油类', '总铜', '总铅', '总镍', '总汞', '总镉', '总铬', '六价铬']
const types = ['有机废水', '酸碱废水', '重金属类废水', '含油废水', '其他']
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
  return { section, list, hint, read, reset }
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
  const possible = [...new Set([...(data.wastes || []).filter((w) => w.status === '启用').map((w) => w.name), ...types])]
  const details = lines(editor, '批复废水明细', waterTypes(row), (item) =>
    input('waterType', '废水名称', item.waterType, 'list="ww-types" placeholder="查找类别或自填名称"') +
    number('limit', '批复水量（吨/年）', item.limit), editor.elements.note.parentElement)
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
      editor.elements[name].parentElement.classList.toggle('ww-needed', required)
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
    return { procedures: checked(), waterTypes: items, waterType: items[0]?.waterType, limit: items[0]?.limit }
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
    for (const line of details.list.children) {
      const limit = waterTypes(profile).find((w) => w.waterType === line.querySelector('select').value)?.limit
      line.querySelector('.ww-limit').textContent = limit == null ? '年批复量待核' : '批复 ' + limit + ' 吨/年'
    }
    const excess = overLimit(read(), profile)
    details.hint.classList.toggle('ww-warn', !!excess.length)
    details.hint.textContent = excess.length
      ? excess.join('、') + '超过批复水量。提交前请填写超量说明，并上传超量证明和转移合同。'
      : '签订水量最多四位小数。保存草稿后请上传转移合同。'
    editor.elements.explanation.parentElement.classList.toggle('ww-needed', !!excess.length)
  }
  details.section.addEventListener('input', update)
  editor.elements.company.addEventListener('change', () => {
    details.reset([])
    update()
  })
  update()
  return () => {
    const items = read()
    const contractAmount = items.reduce((sum, item) => sum + Math.round((item.contractAmount || 0) * 10000), 0) / 10000
    return { items, contractAmount, waterType: items[0]?.waterType }
  }
}

export function qualityLines(editor, row) {
  const details = lines(editor, '检测指标', row.indicators || [], (item) =>
    input('indicator', '指标名称', item.indicator, 'list="ww-indicators"') +
    number('reading', '检测值', item.reading, 'any') +
    input('unit', '单位', item.unit ?? 'mg/L', 'list="ww-units"') +
    number('limit', '对照值（选填）', item.limit, 'any'), editor.elements.note.parentElement)
  details.section.insertAdjacentHTML('beforeend', `<datalist id="ww-indicators">${options(pollutants)}</datalist>
    <datalist id="ww-units">${options(['mg/L', 'μg/L', 'g/L', '无量纲', '倍'])}</datalist>`)
  details.hint.textContent = '仅录入报告内的项目，未测值留空。保存后请上传带 CMA 章的检测报告。'
  return () => ({ indicators: details.read().filter((item) => item.indicator || item.reading != null || item.limit != null) })
}
