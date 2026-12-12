import React from 'react'
import { rpc, num, fmtDate, daysUntil, cn, useAsync } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Kpi, Pill, Button, BarChart, LoadingBlock, Progress, EmptyState,
} from '../components/ui.jsx'

export default function Dashboard() {
  const { t, goto } = useApp()
  const { data, loading, error } = useAsync(() => rpc('dashboard.summary'), [])

  if (loading && !data) return <LoadingBlock label={t('common.loading')} />
  if (error) return <div className="danger-box">{error.message}</div>

  const k = data.kpis
  const totalOutput = data.outputByDay.reduce((s, d) => s + d.qty, 0)
  const att = k.attendance
  const attTotal = att.present + att.late + att.absent + att.leave + att.unmarked

  const isEmpty = !data.machinesList || data.machinesList.length === 0

  return (
    <div className="stack">
      {isEmpty && (
        <Card>
          <div className="card-body">
            <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="card-title">{t('dashboard.emptyTitle')}</div>
                <div className="hint" style={{ marginTop: 4, maxWidth: 720 }}>{t('dashboard.emptyBody')}</div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Button variant="primary" icon="download" onClick={async () => {
                  const res = await window.sayr.loadDemo()
                  if (res && res.ok) window.location.reload()
                }}>{t('dashboard.loadDemo')}</Button>
                <Button icon="plus" onClick={() => goto('#/products')}>{t('dashboard.addProduct')}</Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-kpi">
        <Kpi
          label={t('dashboard.kpiOutputToday')}
          value={num(k.outputToday)}
          unit={t('common.units')}
          icon="box"
          meta={<span>{t('dashboard.kpiOutputWeek')}: <b className="mono">{num(k.outputWeek)}</b></span>}
        />
        <Kpi
          label={t('dashboard.kpiRunning')}
          value={num(k.runningOrders)}
          unit={t('dashboard.ordersUnit')}
          tone="steel"
          icon="orders"
          meta={
            <>
              <span>{num(k.dueToday)} {t('dashboard.dueToday')}</span>
              {k.overdueOrders > 0 && (
                <Pill tone="bad" dot={false}>
                  {num(k.overdueOrders)} {t('dashboard.overdue')}
                </Pill>
              )}
            </>
          }
        />
        <Kpi
          label={t('dashboard.kpiOnTime')}
          value={k.onTimePct == null ? '—' : `${k.onTimePct}%`}
          tone={k.onTimePct != null && k.onTimePct < 85 ? 'bad' : 'ok'}
          icon="checkCircle"
          meta={<span>{t('dashboard.overLast30')}</span>}
        />
        <Kpi
          label={t('dashboard.kpiScrap')}
          value={`${k.scrapPct}%`}
          tone={k.scrapPct > 2 ? 'bad' : 'ok'}
          icon="alert"
          meta={
            <span>
              {num(k.scrapWeek)} {t('common.scrapped')} · {t('dashboard.thisWeek')}
            </span>
          }
        />
      </div>

      <div className="grid grid-dash">
        <Card>
          <CardHead
            title={t('dashboard.outputChart')}
            sub={t('dashboard.outputChartHint')}
            actions={
              <span className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                {num(totalOutput)} {t('common.units')}
              </span>
            }
          />
          <div className="card-body">
            <BarChart data={data.outputByDay} t={t} />
          </div>
        </Card>

        <Card>
          <CardHead
            title={t('dashboard.machinesBoard')}
            sub={t('machines.output7')}
            actions={<Button size="sm" variant="ghost" iconEnd="chevronLeft" onClick={() => goto('#/machines')}>{t('dashboard.viewAll')}</Button>}
          />
          <div className="card-body" style={{ paddingTop: 12 }}>
            <div className="chips" style={{ marginBottom: 12 }}>
              <Pill tone="ok">{t('status.running')} {k.machines.running}</Pill>
              <Pill tone="neutral">{t('status.idle')} {k.machines.idle}</Pill>
              <Pill tone="warn">{t('status.maintenance')} {k.machines.maintenance}</Pill>
              <Pill tone="bad">{t('status.down')} {k.machines.down}</Pill>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              {(data.machinesList || []).map((m) => (
                <div key={m.id} className="row" style={{ gap: 9 }}>
                  <span className={cn('mc-dot', m.status)} style={{ marginTop: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontSize: 13, fontWeight: 600 }}>{m.name_ar}</div>
                    <div className="mini-sub">{m.line_name}</div>
                  </div>
                  <div className="mono" style={{ fontSize: 13 }}>{num(m.output_7)}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div className="grid grid-dash">
        <Card>
          <CardHead
            title={t('dashboard.runningOrders')}
            sub={`${num(k.runningOrders)} ${t('status.running')} · ${num(k.draftOrders)} ${t('status.draft')}`}
            actions={<Button size="sm" variant="ghost" iconEnd="chevronLeft" onClick={() => goto('#/orders')}>{t('dashboard.viewAll')}</Button>}
          />
          {data.runningOrders.length === 0 ? (
            <EmptyState icon="orders" text={t('dashboard.noRunning')} />
          ) : (
            <div className="table-wrap">
              <table className="tbl compact">
                <thead>
                  <tr>
                    <th>{t('orders.code')}</th>
                    <th>{t('orders.product')}</th>
                    <th style={{ width: 158 }}>{t('orders.progress')}</th>
                    <th>{t('common.machine')}</th>
                    <th>{t('common.dueDate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.runningOrders.map((o) => {
                    const days = daysUntil(o.due_at)
                    return (
                      <tr key={o.id} className="clickable" onClick={() => goto('#/orders')}>
                        <td className="mono">{o.code}</td>
                        <td>
                          <div className="cell-main">{o.product_name}</div>
                          <div className="cell-sub">{o.product_code}</div>
                        </td>
                        <td>
                          <div className="row" style={{ gap: 8 }}>
                            <Progress value={o.qty_produced} max={o.qty_planned} />
                            <span className="mono" style={{ fontSize: 11.5 }}>
                              {num(o.qty_produced)}/{num(o.qty_planned)}
                            </span>
                          </div>
                        </td>
                        <td>{o.machine_name || '—'}</td>
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            <span className="mono" style={{ fontSize: 12 }}>{fmtDate(o.due_at)}</span>
                            {days != null && days < 0 && <Pill tone="bad" dot={false}>{t('dashboard.overdue')}</Pill>}
                            {days === 0 && <Pill tone="warn" dot={false}>{t('common.today')}</Pill>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card>
            <CardHead
              title={t('dashboard.lowMaterials')}
              actions={<Pill tone={k.lowMaterialCount ? 'warn' : 'ok'} dot={false}>{num(k.lowMaterialCount)}</Pill>}
            />
            {data.lowMaterials.length === 0 ? (
              <EmptyState icon="materials" text={t('dashboard.noLow')} />
            ) : (
              <div className="mini-list">
                {data.lowMaterials.map((m) => (
                  <div className="mini-row" key={m.id}>
                    <div className="mini-main">
                      <div className="truncate">{m.name_ar}</div>
                      <div className="bar-mini">
                        <span style={{ width: `${Math.min(100, (m.stock / (m.reorder_level || 1)) * 100)}%` }} />
                      </div>
                    </div>
                    <div className="mini-num">
                      {num(m.stock)} <span className="muted">/ {num(m.reorder_level)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHead title={t('dashboard.upcomingMaintenance')} actions={<Button size="sm" variant="ghost" iconEnd="chevronLeft" onClick={() => goto('#/machines')}>{t('dashboard.viewAll')}</Button>} />
            {data.upcomingMaintenance.length === 0 ? (
              <EmptyState icon="wrench" text={t('dashboard.noUpcoming')} />
            ) : (
              <div className="mini-list">
                {data.upcomingMaintenance.map((m) => {
                  const d = daysUntil(m.next_due)
                  return (
                    <div className="mini-row" key={m.id}>
                      <span className={cn('mc-dot', m.status)} style={{ marginTop: 0 }} />
                      <div className="mini-main">
                        <div className="truncate">{m.name_ar}</div>
                        <div className="mini-sub mono">{fmtDate(m.next_due)}</div>
                      </div>
                      <Pill tone={d != null && d < 0 ? 'bad' : d != null && d <= 7 ? 'warn' : 'neutral'} dot={false}>
                        {d == null
                          ? '—'
                          : d < 0
                            ? `${Math.abs(d)} ${t('common.days')} ${t('machines.overdue')}`
                            : d === 0
                              ? t('machines.today')
                              : `${t('dashboard.inDays')} ${d} ${t('common.days')}`}
                      </Pill>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHead title={t('dashboard.attendanceToday')} sub={`${attTotal} ${t('dashboard.workers')}`} />
            <div className="card-body">
              <div className="chips">
                <Pill tone="ok">{t('status.present')} {att.present}</Pill>
                <Pill tone="warn">{t('status.late')} {att.late}</Pill>
                <Pill tone="bad">{t('status.absent')} {att.absent}</Pill>
                <Pill tone="info">{t('status.leave')} {att.leave}</Pill>
              </div>
              <div className="row" style={{ marginTop: 12, gap: 18 }}>
                <div className="detail">
                  <div className="dt">{t('people.totalHours')}</div>
                  <div className="dd mono">{num(att.hours, 1)}</div>
                </div>
                <div className="detail">
                  <div className="dt">{t('dashboard.ofWorkers')}</div>
                  <div className="dd mono">{att.present + att.late} / {attTotal}</div>
                </div>
                <div className="spacer" />
                <Button size="sm" variant="soft" onClick={() => goto('#/people')}>{t('nav.people')}</Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
