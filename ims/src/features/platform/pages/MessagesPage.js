import { platformTable } from '../platform-table.js'
import { messages } from '../resources.js'
import { esc, btn } from '../../../components/operations/ui.js'
import { applicationTypes, applications, deadline, overdue } from '../../workspace/water-tasks'
import { openWaterHub } from '../../shared/water/hub'

export function waterNotices(context) {
  const rows = applications(context.data.dossiers)
  const events = rows.flatMap(r => (r.events || []).slice().reverse().map(event => ({ r, event })))
    .sort((a,b)=>b.event.time.localeCompare(a.event.time))
  const notices = events.map(({ r, event }) =>
    '<div class="gov-line">' +
      btn(esc(r.id), () => { context.close(); openWaterHub(r.kind, r.id) }) +
      '<div><b>'+esc(applicationTypes[r.kind])+' · '+esc(event.action)+'</b><small>'+
      esc([r.company,event.organization||event.role,event.note].filter(Boolean).join(' · '))+'</small></div>'+
      '<div>'+esc(event.time)+'<small data-warn="'+overdue(r)+'">'+esc(deadline(r))+'</small></div></div>')
  const showAll = () => context.modal('全部废水办理通知', '<div class="gov">'+notices.join('')+'</div>')
  const main = '<section class="gov ports" aria-label="废水办理通知"><div class="gov-bar"><h3>废水办理通知</h3>'+
    '<small>站内记录 · 短信待接入</small>'+btn('返回收件箱', () => openWaterHub('inbox'))+'</div>'+
    (notices.slice(0,3).join('')||'<p>暂无废水办理通知</p>')+
    (notices.length>3?btn('全部通知（'+notices.length+'）',showAll):'')+'</section>'
  return main
}

export default function MessagesPage(context) {
  return '<div class="stack">'+waterNotices(context)+platformTable(context, messages)+'</div>'
}
