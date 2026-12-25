import { btn, delta, esc, fmt, icon, pct, table } from '../../components/operations/ui.js'
import { batchSteps, distance, verificationModel } from './verification-model.js'
import { chooseBatch } from './batch-picker.js'
import './verification-flow.css'

let sequence = 0

const unit = { site: '个点位', batch: '批', alert: '单', signal: '条' }
const symbols = {
  ok: 'CheckCheck',
  wait: 'Minus',
  warn: 'TriangleAlert',
  danger: 'ShieldAlert',
  info: 'Info',
}
const number = (i) => String(i + 1).padStart(2, '0')

function showRecords(c, stage, kind, title, rows, locate) {
  function details(r) {
    if (kind === 'site')
      return r.count ? '理论 ' + fmt(r.theory) + ' 吨 · 申报 ' + fmt(r.real) + ' 吨' : '无试剂记录'
    if (kind === 'alert') return r.type + ' · ' + r.status
    if (kind === 'signal') return r.type + ' · ' + r.status
    if (stage.key === 'anomalies') return r.peers + ' 个样本 · ' + distance(r) + ' · ' + r.flag
    if (stage.key === 'variance')
      return delta(r) == null ? '待签收' : '差额 ' + fmt(delta(r)) + ' 吨 · ' + pct(r)
    return [r.amount, r.handover, r.received, r.disposed].map((n) => fmt(n)).join(' / ') + ' 吨'
  }
  function action(r) {
    if (kind === 'batch')
      return btn(
        '查看流程',
        () => {
          c.close()
          locate(r.id)
        },
        'ghost',
      )
    if (kind === 'alert') return btn('查看工单', () => c.alert(r), 'ghost')
    return btn(
      '查看来源',
      () => {
        c.close()
        c.go(kind === 'site' ? 'theory/' + r.id : r.href)
      },
      'ghost',
    )
  }
  c.modal(
    title,
    '<div class="vf-records">' +
      table({
        title: '匹配记录',
        search: '搜索编号或企业',
        size: 6,
        rows,
        columns: [
          ['编号 / 对象', (r) => `<b>${esc(r.id)}</b> <small>${esc(r.company || r.title)}</small>`],
          [stage.key === 'cross' ? '申报 / 交接 / 签收 / 处置' : '记录', (r) => esc(details(r))],
          ['操作', action],
        ],
      }) +
      '</div>',
  )
}

function rulePanel(stage, index, step, id) {
  const code = 'ABCDE'[index]
  const lines = stage.rules
    .map((rule, i) => {
      const kind = rule.kind || stage.kind
      const chips = rule.results
        .map(
          ({ label, rows, color, value }, j) =>
            `<button type="button" data-result-id="${i}-${j}" data-tone="${rows.length ? color : 'wait'}" ${rows.length ? '' : 'disabled'}>${esc(label)} <b>${esc(value ?? rows.length + ' ' + unit[kind])}</b></button>`,
        )
        .join('')
      return `<div class="vf-rule">
      <button type="button" class="vf-help" aria-expanded="false" aria-controls="${id}-explain-${i}" aria-describedby="${id}-explain-${i}">
        <span>${code}${i + 1}</span>${esc(rule.title)}${icon('Info', 14)}<small>${esc(rule.caption)}</small>
      </button>
      <span class="vf-fact">${esc(step?.facts[i] ?? '—')}</span>
      <div class="vf-counts">${chips}</div>
      <div class="vf-explain" id="${id}-explain-${i}" role="tooltip">${esc(rule.explanation)}</div>
    </div>`
    })
    .join('')
  return `<div class="vf-rule-head"><h3>${esc(stage.title)}</h3><small>${esc(stage.scope)}</small>
      <a href="#${stage.key}">查看明细${icon('ArrowUpRight', 15)}</a></div>
    <div class="vf-columns"><span>核对规则</span><span>${stage.key === 'theory' ? '本批所在点位' : '当前批次'}</span><span>全部可见记录</span></div>
    ${lines}`
}

function flowMarkup(model, id) {
  const { stages, today } = model
  return `<div class="vf" id="${id}">
    <section class="vf-flow" aria-label="批次校验流程">
      <div class="vf-head">
        <h2>${icon('Route', 20)}批次校验流程</h2>
        <small>业务日 ${esc(today)} · AI提示，仅供复核</small>
        <div class="vf-recent" role="group" aria-label="最近查看的批次"></div>
        <button type="button" class="vf-choose" aria-haspopup="dialog" ${model.ordered.length ? '' : 'disabled'}>
          ${icon('Layers', 17)}切换批次<span>${model.ordered.length} 批</span>
        </button>
      </div>
      <div class="vf-summary"><div aria-live="polite"></div><span class="vf-links"><button type="button" class="vf-ticket">${icon('ShieldAlert', 15)}关联工单</button><button type="button" class="vf-evidence">${icon('FileCheck2', 15)}批次证据</button></span></div>
      <div class="vf-rail">${stages
        .map(
          (stage, i) => `
        <button type="button" class="vf-step" data-step="${stage.key}" aria-controls="${id}-detail" aria-describedby="${id}-tip-${i}">
          <span class="vf-dot"></span>
          <strong>${esc(stage.title)}</strong><span class="vf-value"></span>
          <span class="vf-tip" id="${id}-tip-${i}" role="tooltip"></span>
        </button>`,
        )
        .join('')}</div>
      <div class="vf-touch-note" aria-live="polite"></div>
    </section>
    <section class="vf-rules" aria-label="分析规则">
      <div class="vf-stages" role="group" aria-label="选择分析环节">
        <h2>分析规则</h2>
        ${stages
          .map(
            (stage, i) => `<button type="button" data-stage="${stage.key}" aria-controls="${id}-detail">
          <span>${number(i)}</span>${esc(stage.title)}<small>${esc(stage.summary)}</small></button>`,
          )
          .join('')}
      </div>
      <div class="vf-detail" id="${id}-detail"></div>
    </section>
  </div>`
}

function bindFlow(root, c, model) {
  const find = (selector) => root.querySelector(selector)
  let current = model.ordered[0]
  let recent = []
  let stage = model.stages.find((s) => s.key === 'variance')
  let steps
  function showRules() {
    find('.vf-rules').dataset.active = stage.key
    find('.vf-touch-note').textContent = steps[stage.key]?.detail ?? ''
    for (const button of root.querySelectorAll('[data-step],[data-stage]')) {
      button.setAttribute('aria-pressed', String((button.dataset.step || button.dataset.stage) === stage.key))
    }
    find('.vf-detail').innerHTML = rulePanel(stage, model.stages.indexOf(stage), steps[stage.key], root.id)
  }

  function showBatch() {
    const b = current
    steps = batchSteps(model, b)
    find('.vf-recent').innerHTML = recent.length
      ? '<span>最近查看</span>' +
        recent
          .map(
            (item) =>
              `<button type="button" data-recent="${esc(item.id)}" title="${esc(item.company)} · ${esc(item.waste)}">${esc(item.id)}</button>`,
          )
          .join('')
      : ''
    find('.vf-ticket').hidden = !steps.ticket
    find('.vf-evidence').hidden = !b
    find('.vf-summary div').innerHTML = b
      ? `<b>${esc(b.id)}</b><strong>${esc(b.company)}</strong><span>${esc(b.code)} · ${esc(b.waste)}</span><span>${esc(b.date)}</span>`
      : '暂无可见批次'
    for (const button of root.querySelectorAll('[data-step]')) {
      const step = steps[button.dataset.step]
      const tone = step?.color ?? 'wait'
      button.dataset.tone = tone
      button.querySelector('.vf-dot').innerHTML = icon(symbols[tone], 20)
      button.querySelector('.vf-value').textContent = step?.label ?? '—'
      button.querySelector('.vf-tip').textContent = step?.detail ?? '选择批次后查看此环节的校验结果'
    }
    showRules()
  }

  function selectBatch(id) {
    const next = model.ordered.find((item) => item.id === id)
    if (!next || next === current) return
    recent = [current, ...recent.filter((item) => item !== next)].slice(0, 3)
    current = next
    showBatch()
  }

  function locate(id) {
    selectBatch(id)
    find('.vf-choose').focus({ preventScroll: true })
    find('.vf-flow').scrollIntoView({ block: 'nearest' })
  }

  root.onclick = (e) => {
    const button = e.target.closest('button')
    if (!button || button.hidden || button.disabled) return
    const { step, stage: key, recent: previous, resultId } = button.dataset
    if (step || key) {
      stage = model.stages.find((s) => s.key === (step || key))
      showRules()
    } else if (button.matches('.vf-choose')) chooseBatch(c, model, current, selectBatch)
    else if (previous) {
      selectBatch(previous)
      find('.vf-recent button').focus({ preventScroll: true })
    } else if (button.matches('.vf-evidence')) c.detail(current.id)
    else if (button.matches('.vf-ticket')) c.alert(steps.ticket)
    else if (resultId) {
      const [i, j] = resultId.split('-')
      const rule = stage.rules[i],
        result = rule.results[j]
      showRecords(c, stage, rule.kind || stage.kind, rule.title + ' · ' + result.label, result.rows, locate)
    } else if (button.matches('.vf-help')) {
      const expand = button.getAttribute('aria-expanded') !== 'true'
      root
        .querySelectorAll('.vf-help')
        .forEach((b) => b.setAttribute('aria-expanded', String(expand && b === button)))
    }
  }
  root.onkeydown = (e) => {
    if (e.key === 'Escape') {
      root.querySelectorAll('.vf-help').forEach((b) => b.setAttribute('aria-expanded', 'false'))
      root.classList.add('vf-quiet')
    }
  }
  const resumeTips = () => root.classList.remove('vf-quiet')
  root.addEventListener('pointerover', resumeTips)
  root.addEventListener('focusin', resumeTips)
  showBatch()
}

export function verificationFlow(c) {
  const id = 'verification-' + ++sequence
  const model = verificationModel(c)
  queueMicrotask(() => {
    const root = document.getElementById(id)
    if (root) bindFlow(root, c, model)
  })
  return flowMarkup(model, id)
}
