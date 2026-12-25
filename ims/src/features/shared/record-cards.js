import { esc, event, icon, tag } from '../../components/operations/ui.js'

// Use the booking table's existing search, pagination, view preference and CSV path.
export function deck(c, label, glyph, card) {
  return {
    presentation: 'record',
    label,
    icon: glyph,
    key: 'record-view:' + c.page,
    size: 9,
    focus: c.pageId,
    render: (part, all) =>
      `<div class="lg-visual batch-deck record-deck">${part.map((r) => card(r, all)).join('')}</div>`,
  }
}

export function ribbon(items) {
  return `<div class="lg-ribbon">${items
    .map(
      ([url, glyph, title, value, unit]) =>
        `<a href="#${esc(url)}"><span class="lg-phase">${icon(glyph)}</span><span>${esc(title)}<b>${esc(value)} <small>${esc(unit)}</small></b></span>${icon('ArrowUpRight', 17)}</a>`,
    )
    .join('')}</div>`
}

export function card(
  c,
  row,
  { title, sub, body, status = row.status, tone = 'blue', foot = '', actions = '', onOpen },
) {
  const id = onOpen
    ? `<button type="button" class="lg-id" ${event(onOpen)}>${esc(row.id)}</button>`
    : `<span class="lg-id">${esc(row.id)}</span>`
  return `<article class="batch-card record-card" data-tone="${tone}" ${c.pageId === row.id ? 'aria-current="true"' : ''}>
    <div class="batch-top">${id}${tag(status)}</div>
    <h3>${esc(title)}</h3>
    <div class="batch-sub">${esc(sub)}</div>
    ${row.batchNo ? '<small class="bi-card">' + esc(row.batchNo) + '</small>' : ''}
    ${body}
    <footer class="batch-foot">${foot ? `<span>${foot}</span>` : ''}<div>${actions}</div></footer>
  </article>`
}

export function facts(items) {
  return `<dl class="record-facts">${items.map(([key, value]) => `<div><dt>${esc(key)}</dt><dd>${esc(value ?? '—')}</dd></div>`).join('')}</dl>`
}

export function feature(glyph, label, main, note, graphic = '') {
  return `<div class="record-feature"><div><span>${icon(glyph, 16)}${esc(label)}</span>
    <strong>${esc(main)}</strong><small>${esc(note)}</small></div>${graphic}</div>`
}

export function dial(value) {
  const fill = Math.min(100, Math.max(0, Number(value) || 0))
  return `<svg viewBox="0 0 100 100" class="record-dial" aria-hidden="true">
    <path d="M50 2a48 48 0 1 1 0 96a48 48 0 1 1 0 -96" pathLength="100" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray=".35 4.65" stroke-opacity=".65"/>
    <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-opacity=".13" stroke-width="9"/>
    <circle cx="50" cy="50" r="40" pathLength="100" fill="none" stroke="currentColor" stroke-width="9" stroke-dasharray="${fill} 100" transform="rotate(-90 50 50)"/>
    <path d="M50 30 Q56 42 61 49 A13 13 0 1 1 39 49 Q44 42 50 30" fill="currentColor"/>
  </svg>`
}

export function priority(rows, id) {
  if (!id) return rows
  return [...rows].sort((a, b) => Number(b.id === id) - Number(a.id === id))
}
