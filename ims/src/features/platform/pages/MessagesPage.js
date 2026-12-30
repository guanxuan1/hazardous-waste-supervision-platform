import { transportPanel } from '../../shared/water/transport.js'
import { waterRecord } from '../../shared/jurisdiction'
import { esc, btn } from '../../../components/operations/ui.js'
import { applicationTypes, applications, deadline, overdue } from '../../workspace/water-tasks'
import { openWaterHub } from '../../shared/water/hub'

export function waterNotices(context) {
  const rows = applications(context.data.dossiers).map(row => waterRecord(context, row))
  const events = rows.flatMap(r => (r.events || []).slice().reverse().map((event,i) => ({ r, event, i })))
    .sort((a,b)=>b.event.time.localeCompare(a.event.time))
  const notices = events.map(({ r, event, i }) =>
    '<div class="gov-line">' +
      btn(esc(r.id), () => { context.close(); openWaterHub(r.kind, r.id) }) +
      '<div><b>'+esc(applicationTypes[r.kind])+' · '+esc(event.action)+'</b><small>'+
      esc([r.company,event.organization||event.role,event.note].filter(Boolean).join(' · '))+'</small></div>'+
      '<div>'+esc(event.time)+(i ? '' : Number(r.readCount||0)>=r.events.length ? ' · 已读' :
        btn('标为已读', async () => {
          await context.act('readNotice','dossiers',r.id,{count:r.events.length})
          context.close()
        }))+'<small data-warn="'+overdue(r)+'">'+esc(deadline(r))+'</small></div></div>')
  const showAll = () => context.modal('全部废水办理通知', '<div class="gov">'+notices.join('')+'</div>')
  const main = '<section class="gov ports" aria-label="废水办理通知"><div class="gov-bar"><h3>废水办理通知</h3>'+
    ''+btn('返回收件箱', () => openWaterHub('inbox'))+'</div>'+
    (notices.slice(0,3).join('')||'<p>暂无废水办理通知</p>')+
    (notices.length>3?btn('全部通知（'+notices.length+'）',showAll):'')+'</section>'
  return main
}

export default function MessagesPage(context) {
  return transportPanel(context) + waterNotices(context)
}
