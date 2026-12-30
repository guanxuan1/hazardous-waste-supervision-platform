import { Icon } from '../../../components/icons/Icon'
import { csv } from '../../../components/operations/download'
import { offerAssignment } from '../../logistics/actions/assignment'
import { driverNext, driverRecord } from '../../logistics/actions/driver'
import { openReceipt } from '../../logistics/actions/receipt'
import { canBook, canDispatch, canProcess, workflow } from '../../logistics/domain/stages'
import { bestPlan, useDispatchPlan } from '../../logistics/domain/useDispatchPlan'
import { amount, compact, total } from './screenData'
import { auditTrail, evidenceLabel, exportTable, taskEta } from './taskCenterData'
import { isAwaitingReceipt } from './taskTiming'

const tones = { 已批准: 'gold', 待派车: 'gold', 已派车: 'green', 在途: 'green', 已签收: 'blue' }
export function TaskStatus({ row }) {
  return (
    <span className="tc-tag" data-tone={tones[row.status]}>
      {row.status}
    </span>
  )
}

function SectionTitle({ children, hint }) {
  return (
    <h3 className="tc-caption">
      {children}
      <small>{hint}</small>
    </h3>
  )
}

function Basics({ row }) {
  const eta = taskEta(row)
  const transport = isAwaitingReceipt(row) ? '在途 · 待签收' : row.status
  const fields = [
    ['申报重量', amount(row.amount) + ' 吨'],
    ['预约时间', row.slot || '待预约'],
    ['接收单位', compact(row.destination) || '待确定'],
    ['运输状态', transport],
  ]
  if (row.plate) {
    fields.push(['运输车辆', row.plate], ['驾驶员', row.driver || '未登记'])
    if (row.tripId) fields.push(['运输车次', row.tripId])
    if (row.stopNumber) fields.push(['取运顺序', '第 ' + row.stopNumber + ' / ' + row.stopCount + ' 站'])
    if (eta) fields.push(['预计到达', eta])
  }
  if (row.handover != null) fields.push(['交接净重', amount(row.handover) + ' 吨'])
  if (row.received != null) fields.push(['接收净重', amount(row.received) + ' 吨'])
  return (
    <section>
      <SectionTitle hint="只读">01 基础信息</SectionTitle>
      <dl className="tc-basics">
        {fields.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function DispatchAction({ row, c, startPlan }) {
  const { output, error, retry, loading } = useDispatchPlan([row.id], c.version)
  const best = bestPlan(output)
  const plan = row.routeMetric ? output?.plans.find((p) => p.metric === row.routeMetric) : best
  const group = plan?.groups.find((g) => g.added.includes(row.id))
  const label = plan && '方案 ' + 'ABC'[output.plans.indexOf(plan)]
  const eta = group && taskEta(row, group)
  const estimate = group?.serviceBreakdown.find((item) => item.id === row.id)
  const shared = group?.order.filter((id) => id !== row.id)
  const canAssign = canDispatch(c, row)
  const conflict = (plan || output?.plans[0])?.checks.find((item) => item.hard && item.status === '不通过')
  function confirm() {
    if (!canAssign || !group || output.version !== c.version) return
    c.form(
      '确认派车 · ' + row.id,
      [
        {
          key: 'task',
          label: row.company,
          displayOnly: true,
          full: true,
          value: row.waste + ' · ' + amount(row.amount) + ' 吨 → ' + compact(row.destination),
          hint: '预约 ' + row.slot + ' · 预计到达 ' + eta + ' · 现场作业 ' + estimate.minutes + ' 分钟',
        },
        {
          key: 'vehicle',
          label: label + ' · 快照 v' + output.version,
          displayOnly: true,
          full: true,
          value: group.plate + (group.driver ? ' · ' + group.driver : ''),
          hint:
            (shared.length ? '合并后将更新同车站序，相关批次 ' + shared.join('、') + '。' : '') +
            '确认后本批次更新为已派车，并写入流转记录。',
        },
        ...(plan !== best ? [{ key: 'note', label: '采用已选路线的原因', type: 'textarea', required: true, maxlength: 300 }] : []),
      ],
      ({ note }) =>
        c.act('adoptPlan', 'batches', '', { ids: [row.id], metric: plan.metric, previewModel: output.model, note }),
      '确认派车',
    )
  }
  return (
    <>
      <strong>确认车辆并派车</strong>
      {loading && <p role="status">正在校验车辆和预约时窗…</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="tc-link" onClick={retry}>
            重试
          </button>
        </p>
      )}
      {output && !group && (
        <p className="tc-warn">
          {row.routeMetric && best ? '已选路线不可行，请在方案中切换策略' : '暂无可行方案'} · {conflict?.detail || '请复核车辆及路线约束'}
        </p>
      )}
      {group && (
        <>
          <p>
            {label} · {canAssign ? '待确认' : '只读预演，由调度员派车'} · 快照 v{output.version}
          </p>
          <div className="tc-recommend">
            <span>
              推荐车辆<b>{group.plate}</b>
            </span>
            <span>
              预计到达<b>{eta}</b>
            </span>
          </div>
          {estimate && (
            <p>
              预计作业 {estimate.minutes} 分钟 · {estimate.basis}
            </p>
          )}
          {!!shared.length && <p className="tc-warn">合并后将更新同车站序 · {shared.join('、')}</p>}
        </>
      )}
      <div className="tc-buttons">
        {canAssign && (
          <button className="tc-primary" disabled={!group} onClick={confirm}>
            确认派车 <Icon name="ArrowRight" size={14} />
          </button>
        )}
        <button className={!canAssign ? 'tc-primary' : ''} onClick={() => startPlan([row.id])}>
          查看方案
        </button>
        {canBook(c, row) && <button onClick={() => c.next('rebook', row.id)}>调整预约</button>}
      </div>
    </>
  )
}

function WorkflowAction({ row, c, openBatch }) {
  const step = workflow[row.status]
  const active = ['已派车', '在途'].includes(row.status)
  const next = active && driverNext(row)
  const driver = active && c.can('驾驶员')
  const feedback = driver && ['接单', '到达', '离开'].includes(next)
  const canAdvance = step && canProcess(step, c, row)
  const previous = row.events.at(-1)
  const title = {
    已批准: '核对申报并预约收运',
    已派车: row.tripWait || '等待司机' + next,
    在途: isAwaitingReceipt(row) ? '现场计量与签收' : row.tripWait || '司机离开并跟踪运输',
    已签收: '核对签收量并登记处置',
    已处置: row.evidence?.closed ? '处置完成 · 证据已闭环' : '处置完成 · ' + evidenceLabel(row),
  }[row.status]
  return (
    <>
      <strong>{title}</strong>
      {active && <a href={'#governance/'+row.id}>{row.evidence?.photo?'补录计量与联单':'上传现场影像与核对联单'} →</a>}
      {previous && (
        <p>
          {previous.action} · {previous.time}
        </p>
      )}
      {!canAdvance && !feedback && step && !row.tripWait && (
        <p>
          {step[1]}由{step[2]}
          {row.status === '已批准' && '或调度员'}办理
        </p>
      )}
      <div className="tc-buttons">
        {feedback && (
          <button className="tc-primary" onClick={() => driverRecord(c, row, next)}>
            {next}
          </button>
        )}
        {canAdvance && (
          <button className="tc-primary" onClick={() => c.next(step[0], row.id)}>
            {step[1]}
          </button>
        )}
        {active && <button onClick={() => openBatch(row)}>跟踪运输</button>}
        {driver && <button onClick={() => driverRecord(c, row, '异常')}>上报异常</button>}
        {row.status === '已派车' && canDispatch(c, row) && (
          <button onClick={() => offerAssignment(row, c, true)}>改派车辆</button>
        )}
        {row.received != null && <button onClick={() => openReceipt(row, c)}>查看回单</button>}
        {!active && (
          <button className={!canAdvance ? 'tc-primary' : ''} onClick={() => c.detail(row.id)}>
            {row.status === '已批准' ? '审核任务' : '查看任务档案'}
          </button>
        )}
      </div>
    </>
  )
}

function CurrentAction({ row, c, startPlan, openBatch, openRisk }) {
  const { label, minutes, rank } = row.deadline
  const hint = rank < 2 ? label + ' · ' + Math.abs(minutes) + ' 分钟' : label
  return (
    <section className="tc-action">
      <SectionTitle hint={<span className={rank < 2 ? 'tc-warn' : ''}>{hint}</span>}>
        02 当前办理
      </SectionTitle>
      {row.exception && (
        <button
          className="tc-warning"
          onClick={() => (row.alerts.length ? openRisk(row.alerts[0]) : openBatch(row))}
        >
          <Icon name="TriangleAlert" size={14} />
          {row.warning} · 查看异常并处理 →
        </button>
      )}
      {row.status === '待派车' ? (
        row.evidence?.preflight?.length ? <>
          <strong>准入待补</strong>
          <p>{row.evidence.preflight.join(' · ')}</p>
          <a href={'#governance/'+row.id}>核对缺件与办理岗位 →</a>
          {canBook(c, row)&&<button onClick={()=>c.next('rebook',row.id)}>调整预约</button>}
        </> : <DispatchAction {...{ row, c, startPlan }} />
      ) : (
        <WorkflowAction {...{ row, c, openBatch }} />
      )}
    </section>
  )
}

function Progress({ row }) {
  const steps = [
    ['预约申报', ['产废申报', '重新申报']],
    ['审核确认', ['审批通过']],
    ['车辆调度', ['派车', '改派']],
    ['运输交接', ['现场交接']],
    ['计量签收', ['末端签收', '更正签收']],
  ]
  const stage = { 已批准: 0, 待派车: 2, 已派车: 3, 在途: 4, 已签收: 5, 已处置: 5 }[row.status]
  return (
    <section>
      <SectionTitle hint={Math.min(stage + 1, 5) + ' / 5'}>03 任务流转</SectionTitle>
      <ol className="tc-timeline">
        {steps.map(([name, actions], i) => {
          const record = row.events.findLast((event) => actions.includes(event.action))
          const current = stage === i
          const done = i < stage || (i === 1 && !!record)
          return (
            <li key={name} data-done={done} aria-current={current ? 'step' : undefined}>
              <b>{name}</b>
              {current
                ? '当前环节 · ' +
                  (stage === 0
                    ? '待预约'
                    : stage === 3
                      ? driverNext(row)
                      : stage === 4
                        ? driverNext(row)
                        : row.status)
                : done
                  ? record
                    ? record.action + ' · ' + record.time.slice(5, 16)
                    : '已完成'
                  : '待执行'}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DispatchReview({ decision }) {
  if (!decision?.review) return null
  const describe = (choice) => {
    if (!choice) return '暂无可行方案'
    const metric = { km: 'A', mins: 'B', balanced: 'C' }[choice.metric]
    return (
      '方案 ' +
      metric +
      ' · ' +
      choice.plate +
      ' · ' +
      choice.km +
      ' km · ' +
      choice.mins +
      ' 分钟 · ' +
      choice.score +
      ' 分'
    )
  }
  return (
    <details className="tc-evidence">
      <summary>调度复盘 · {decision.review.manual ? '人工调整' : '采纳推荐'}</summary>
      {[...(decision.reviews ?? [decision.review])].reverse().map((entry, i) => (
        <article key={i}>
          <b>
            {entry.model} · v{entry.version} · {entry.account} · {entry.time}
          </b>
          <p>推荐　{describe(entry.recommended)}</p>
          {entry.recommended && <p>推荐顺序　{entry.recommended.order.join(' → ')}</p>}
          <p>实际选择　{describe(entry.selected)}</p>
          <p>确认顺序　{entry.selected.order.join(' → ')}</p>
          <p>
            {entry.changes.join('、') || '采纳推荐'} · 原因 {entry.reason}
          </p>
        </article>
      ))}
      {decision.trip.serviceBreakdown?.map((s) => (
        <p key={s.id}>
          {s.id} 作业 {s.minutes} 分钟 · {s.scene} · {s.samples} 批样本 · {s.basis}
        </p>
      ))}
    </details>
  )
}

function Audit({ row, users }) {
  const events = auditTrail(row)
  return (
    <section className="tc-audit">
      <SectionTitle hint="最近操作在前">流转记录</SectionTitle>
      <DispatchReview decision={row.dispatchDecision} />
      {!events.length && <p>暂无流转记录</p>}
      {events.map((event, i) => {
        const actor = users.find((user) => user.account === event.account)
        const exception = event.abnormal ?? (event.action === '司机异常' ? true : null)
        return (
          <article key={i}>
            <header>
              <b>{event.action}</b>
              <time>{event.time}</time>
            </header>
            <p>{[actor?.name, event.account, event.role].filter(Boolean).join(' · ') || '操作人未登记'}</p>
            <p>{event.note || '无附加说明'}</p>
            <footer>
              <span>
                {event.before || '—'} → {event.after || '—'} {event.inferred && '（按历史事件还原）'}
              </span>
              <span className="tc-tag" data-tone={exception ? 'red' : ''}>
                {exception == null ? '异常未登记' : exception ? '异常' : '正常'}
              </span>
            </footer>
          </article>
        )
      })}
    </section>
  )
}

function EvidenceStatus({ row, expanded }) {
  const proof = row.evidence
  if (!proof) return null
  const outstanding = !proof.closed && row.status === '已处置'
  return (
    <details className="tc-evidence" open={expanded || outstanding || proof.conflict} key={row.id}>
      <summary>
        <b>批次证据 · {proof.complete}/{proof.total}</b>
        <span className={outstanding || proof.conflict ? 'tc-warn' : ''}>{evidenceLabel(row)}</span>
      </summary>
      <p>
        有效来源 {proof.validSources}/5 · {proof.calibrated ? '有标定依据' : '不确定度待标定'} ·{' '}
        {proof.openCases} 单未结
      </p>
      {proof.preflight?.length>0 && ['待派车','已派车'].includes(row.status) && <p className="tc-warn">暂停派车 · {proof.preflight.join('、')}</p>}
      <a href={'#governance/' + row.id}>办理定性、资质和现场补证 →</a>
      {proof.missing.length > 0 && <p>尚未满足　{proof.missing.join('、')}</p>}
      <p>
        {proof.model} · {proof.closed ? '可计入闭环统计' : '暂不计入闭环统计'}。
        {!row.files.length && '附件按当前权限显示。'}
      </p>
      <a href={'#traceability/' + encodeURIComponent(row.id)}>核对全过程证据 →</a>
    </details>
  )
}

function Related({ row, c, history, expanded, openRisk, showHistory, changeTab }) {
  const issues = c.data.alerts.filter((item) => item.batch === row.id || item.source === row.id)
  const counts = [row.manifest, row.receipt].filter(Boolean).length + issues.length + history.length
  return (
    <section className="tc-related">
      <SectionTitle hint={counts + ' 条'}>{expanded ? '关联信息' : '04 关联业务'}</SectionTitle>
      <EvidenceStatus row={row} expanded={expanded} />
      <button onClick={() => c.detail(row.id)}>
        <b>转移联单</b>
        <span>{row.manifest || '暂未关联'}</span>
        <small>{row.manifestStatus || '查看记录与凭证'} →</small>
      </button>
      {expanded && row.receipt && (
        <button onClick={() => openReceipt(row, c)}>
          <b>签收回单</b>
          <span>{row.receipt}</span>
          <small>查看 →</small>
        </button>
      )}
      {!issues.length && (
        <div>
          <b>风险提示</b>
          <span>{row.offline ? '车辆离线' : '暂无关联工单'}</span>
        </div>
      )}
      {(expanded ? issues : issues.slice(0, 1)).map((alert) => (
        <button key={alert.id} onClick={() => (alert.status === '已办结' ? c.alert(alert) : openRisk(alert))}>
          <b>风险提示</b>
          <span>
            {alert.type} · {alert.id}
          </span>
          <small className={alert.status !== '已办结' ? 'tc-warn' : ''}>{alert.status} →</small>
        </button>
      ))}
      {expanded ? (
        <>
          <SectionTitle hint="近 30 日 · 同企业">历史收运</SectionTitle>
          {!history.length && <p>暂无其他已签收或已处置记录</p>}
          {history.map((r) => (
            <button key={r.id} onClick={() => showHistory(r.id)}>
              <b>{r.id}</b>
              <span>
                {r.waste} · 申报 {amount(r.amount)} 吨
              </span>
              <small>{r.date} →</small>
            </button>
          ))}
        </>
      ) : (
        <button onClick={() => changeTab('关联信息')}>
          <b>历史收运</b>
          <span>
            {history.length} 批 · 申报 {amount(total(history, 'amount'))} 吨
          </span>
          <small>近 30 日 →</small>
        </button>
      )}
    </section>
  )
}

export function TaskDetails({
  row,
  c,
  today,
  tab,
  records,
  openBatch,
  openRisk,
  startPlan,
  changeTab,
  showHistory,
}) {
  const history = records
    .filter((r) => {
      const days = (Date.parse(today) - Date.parse(r.date)) / 86400000
      return r.id !== row.id && r.company === row.company && r.received != null && days >= 0 && days < 30
    })
    .sort((a, b) => b.date.localeCompare(a.date))
  const expanded = tab === '关联信息'
  return (
    <>
      <div className="tc-tabs" role="group" aria-label="任务详情视图">
        {['任务详情', '流转记录', '关联信息'].map((name) => (
          <button key={name} aria-pressed={tab === name} onClick={() => changeTab(name)}>
            {name}
            {name === '流转记录' && <small> {row.events.length}</small>}
          </button>
        ))}
      </div>
      <div className="tc-detail ds-scroll" key={row.id + tab}>
        <header>
          <div>
            <TaskStatus row={row} />
            <time>申报日 · {row.date}</time>
          </div>
          <h2>{row.id}</h2>
          <b>{row.company}</b>
          <p>
            {row.waste} · {row.code} · {row.site}
          </p>
        </header>
        {tab === '任务详情' && (
          <>
            <Basics row={row} />
            <CurrentAction {...{ row, c, openBatch, openRisk, startPlan }} />
            <Progress row={row} />
          </>
        )}
        {tab === '流转记录' ? (
          <Audit row={row} users={c.data.users} />
        ) : (
          <Related {...{ row, c, history, expanded, openRisk, showHistory, changeTab }} />
        )}
      </div>
      <footer className="tc-footer">
        <button onClick={() => csv('任务详情-' + row.id, exportTable([row]))}>导出详情</button>
        <button onClick={() => openBatch(row)}>地图定位</button>
        <button onClick={() => changeTab('流转记录')}>操作日志</button>
      </footer>
    </>
  )
}
