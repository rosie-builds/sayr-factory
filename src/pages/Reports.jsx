import React, { useMemo, useState } from 'react'
import { rpc, num, money, fmtDate, fmtDateTime, shiftDays, todayStr, useAsync, pct } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, Input, Field, Tabs, EmptyState, LoadingBlock, Kpi, Segmented, useToast,
} from '../components/ui.jsx'

export default function Reports() {
  const { t, currency, settings, factoryName, toast } = useApp()
  const [tab, setTab] = useState('production')
  const [from, setFrom] = useState(shiftDays(-29))
  const [to, setTo] = useState(todayStr())

  const data = useAsync(() => {
    const method = `reports.${tab}`
    return rpc(method, { from, to })
  }, [tab, from, to])

  const quick = (days) => {
    setFrom(shiftDays(-(days - 1)))
    setTo(todayStr())
  }

  const csvRows = useMemo(() => {
    if (!data.data) return null
    const d = data.data
    if (tab === 'production') {
      return [
        [t('orders.product'), t('common.code'), t('reports.producedUnits'), t('reports.scrappedUnits'), t('reports.ordersCount'), t('reports.avgHours')],
        ...d.byProduct.map((r) => [r.name_ar, r.code, r.produced, r.scrapped, r.orders, Math.round(r.avg_hours * 10) / 10]),
      ]
    }
    if (tab === 'materials') {
      return [
        [t('orders.material'), t('common.code'), t('reports.issued'), t('reports.received'), t('common.cost')],
        ...d.rows.map((r) => [r.name_ar, r.code, r.issued, r.received, r.cost]),
      ]
    }
    if (tab === 'machines') {
      return [
        [t('common.machine'), t('common.code'), t('reports.services'), t('reports.downtime'), t('reports.maintenanceCost'), t('machines.output7')],
        ...d.rows.map((r) => [r.name_ar, r.code, r.services, r.downtime, r.cost, r.output]),
      ]
    }
    return [
      [t('common.worker'), t('common.code'), t('reports.presentDays'), t('reports.lateDays'), t('reports.absentDays'), t('reports.leaveDays'), t('people.totalHours')],
      ...d.rows.map((r) => [r.name, r.code, r.present, r.late, r.absent, r.leave_days, r.hours]),
    ]
  }, [data.data, tab, t])

  const exportCsv = async () => {
    if (!csvRows) return
    try {
      const res = await window.sayr.exportCsv(`sayr-${tab}-${from}_${to}`, csvRows)
      if (res && res.ok) toast.ok(t('toast.exported'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  const exportPdf = async () => {
    try {
      const res = await window.sayr.exportPdf(`sayr-${tab}-${from}_${to}`)
      if (res && res.ok) toast.ok(t('toast.exported'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  const d = data.data

  return (
    <div>
      <div className="report-head">
        <div>
          <h1>{factoryName}</h1>
          <div style={{ fontSize: 12, color: '#4b5a68' }}>{t('app.name')} · {t('reports.title')}</div>
        </div>
        <div className="meta">
          <div>{t('reports.period')}: {fmtDate(from)} — {fmtDate(to)}</div>
          <div>{t('reports.generatedAt')}: {fmtDateTime(new Date().toISOString().slice(0, 19).replace('T', ' '))}</div>
          <div>{settings.printed_by || ''}</div>
        </div>
      </div>

      <div className="toolbar">
        <Field label={t('common.from')}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('common.to')}><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <div className="seg" style={{ marginTop: 18 }}>
          <button type="button" onClick={() => quick(7)}>{t('common.last7')}</button>
          <button type="button" onClick={() => quick(30)}>{t('common.last30')}</button>
          <button type="button" onClick={() => quick(90)}>{t('common.last90')}</button>
        </div>
        <div className="spacer" />
        <Button icon="download" onClick={exportCsv}>{t('reports.exportCsv')}</Button>
        <Button icon="print" onClick={() => window.print()}>{t('common.print')}</Button>
        <Button variant="primary" icon="save" onClick={exportPdf}>{t('reports.exportPdf')}</Button>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'production', label: t('reports.tabProduction') },
          { value: 'materials', label: t('reports.tabMaterials') },
          { value: 'machines', label: t('reports.tabMachines') },
          { value: 'attendance', label: t('reports.tabAttendance') },
        ]}
      />

      {!d ? (
        <LoadingBlock label={t('common.loading')} />
      ) : tab === 'production' ? (
        <div className="stack">
          <div className="grid grid-kpi">
            <Kpi label={t('reports.producedUnits')} value={num(d.totals.produced)} unit={t('common.units')} icon="box" />
            <Kpi label={t('reports.scrappedUnits')} value={num(d.totals.scrapped)} tone={d.totals.scrapped ? 'bad' : 'ok'} icon="alert" />
            <Kpi label={t('reports.scrapRate')} value={`${d.totals.scrapPct}%`} tone={d.totals.scrapPct > 2 ? 'bad' : 'ok'} icon="trend" />
            <Kpi label={t('reports.ordersCount')} value={num(d.totals.orders)} icon="orders" />
          </div>
          <Card>
            <CardHead title={t('reports.byProduct')} />
            {d.byProduct.length === 0 ? (
              <EmptyState text={t('reports.noData')} />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('orders.product')}</th>
                      <th className="right">{t('reports.producedUnits')}</th>
                      <th className="right">{t('reports.scrappedUnits')}</th>
                      <th className="right">{t('reports.ordersCount')}</th>
                      <th className="right">{t('reports.avgHours')}</th>
                      <th className="right">{t('reports.scrapRate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.byProduct.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div className="cell-main">{r.name_ar}</div>
                          <div className="cell-sub mono">{r.code}</div>
                        </td>
                        <td className="right mono">{num(r.produced)}</td>
                        <td className="right mono">{num(r.scrapped)}</td>
                        <td className="right mono">{num(r.orders)}</td>
                        <td className="right mono">{num(r.avg_hours, 1)}</td>
                        <td className="right mono">{pct(r.scrapped, r.produced + r.scrapped)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card>
            <CardHead title={t('reports.byDay')} />
            <div className="table-wrap">
              <table className="tbl compact">
                <thead>
                  <tr>
                    <th>{t('common.date')}</th>
                    <th className="right">{t('reports.producedUnits')}</th>
                    <th className="right">{t('reports.scrappedUnits')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.byDay.map((r) => (
                    <tr key={r.day}>
                      <td className="mono">{fmtDate(r.day)}</td>
                      <td className="right mono">{num(r.produced)}</td>
                      <td className="right mono">{num(r.scrapped)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : tab === 'materials' ? (
        <div className="stack">
          <div className="grid grid-kpi">
            <Kpi label={t('reports.materialCost')} value={money(d.totalCost, currency)} icon="materials" />
            <Kpi label={t('orders.material')} value={num(d.rows.length)} icon="layers" />
            <Kpi label={t('reports.variance')} value={num(d.variance.length)} icon="trend" tone="steel" />
          </div>
          <Card>
            <CardHead title={t('nav.materials')} sub={`${fmtDate(d.from)} — ${fmtDate(d.to)}`} />
            {d.rows.length === 0 ? (
              <EmptyState text={t('reports.noData')} />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('orders.material')}</th>
                      <th className="right">{t('reports.issued')}</th>
                      <th className="right">{t('reports.received')}</th>
                      <th className="right">{t('materials.unitCost')}</th>
                      <th className="right">{t('common.cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div className="cell-main">{r.name_ar}</div>
                          <div className="cell-sub mono">{r.code}</div>
                        </td>
                        <td className="right mono">{num(r.issued, 2)} {r.unit}</td>
                        <td className="right mono">{num(r.received, 2)}</td>
                        <td className="right mono">{num(r.unit_cost, 2)}</td>
                        <td className="right mono">{money(r.cost, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card>
            <CardHead title={t('reports.variance')} sub={t('reports.variance')} />
            {d.variance.length === 0 ? (
              <EmptyState text={t('reports.noData')} />
            ) : (
              <div className="table-wrap">
                <table className="tbl compact">
                  <thead>
                    <tr>
                      <th>{t('orders.product')}</th>
                      <th>{t('orders.material')}</th>
                      <th className="right">{t('reports.planned')}</th>
                      <th className="right">{t('reports.used')}</th>
                      <th className="right">{t('reports.variance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.variance.map((r, i) => (
                      <tr key={i}>
                        <td>{r.product}</td>
                        <td>{r.material}</td>
                        <td className="right mono">{num(r.planned, 2)}</td>
                        <td className="right mono">{num(r.used, 2)}</td>
                        <td className="right mono" style={{ color: r.variance > 0 ? 'var(--bad)' : 'var(--ok)' }}>
                          {r.variance > 0 ? '+' : ''}{num(r.variance, 2)} ({r.variancePct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : tab === 'machines' ? (
        <div className="stack">
          <div className="grid grid-kpi">
            <Kpi label={t('reports.totalDowntime')} value={num(d.totalDowntimeHours, 1)} unit={t('common.hoursShort')} tone="bad" icon="clock" />
            <Kpi label={t('reports.maintenanceCost')} value={money(d.totalCost, currency)} icon="wrench" />
            <Kpi label={t('reports.services')} value={num(d.detail.length)} icon="checkCircle" tone="steel" />
          </div>
          <Card>
            <CardHead title={t('nav.machines')} />
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('common.machine')}</th>
                    <th>{t('machines.line')}</th>
                    <th className="right">{t('reports.services')}</th>
                    <th className="right">{t('reports.downtime')} ({t('common.hoursShort')})</th>
                    <th className="right">{t('reports.maintenanceCost')}</th>
                    <th className="right">{t('machines.output7')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="cell-main">{r.name_ar}</div>
                        <div className="cell-sub mono">{r.code}</div>
                      </td>
                      <td>{r.line_name || '—'}</td>
                      <td className="right mono">{num(r.services)}</td>
                      <td className="right mono">{num(r.downtimeHours, 1)}</td>
                      <td className="right mono">{money(r.cost, currency)}</td>
                      <td className="right mono">{num(r.output)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <CardHead title={t('machines.history')} />
            {d.detail.length === 0 ? (
              <EmptyState text={t('reports.noData')} />
            ) : (
              <div className="table-wrap">
                <table className="tbl compact">
                  <thead>
                    <tr>
                      <th>{t('common.date')}</th>
                      <th>{t('common.machine')}</th>
                      <th>{t('machines.kind')}</th>
                      <th>{t('machines.technician')}</th>
                      <th className="right">{t('machines.downtimeMinutes')}</th>
                      <th className="right">{t('common.cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.detail.map((r) => (
                      <tr key={r.id}>
                        <td className="mono">{fmtDate(r.performed_at)}</td>
                        <td>{r.machine_name}</td>
                        <td><Pill tone={r.kind === 'corrective' ? 'warn' : 'info'} dot={false}>{t(`status.${r.kind}`)}</Pill></td>
                        <td>{r.technician || '—'}</td>
                        <td className="right mono">{num(r.downtime_minutes)}</td>
                        <td className="right mono">{money(r.cost, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="stack">
          <div className="grid grid-kpi">
            <Kpi label={t('people.totalHours')} value={num(d.totalHours, 1)} unit={t('common.hoursShort')} icon="clock" />
            <Kpi label={t('people.tabWorkers')} value={num(d.rows.length)} icon="people" tone="steel" />
            <Kpi
              label={t('reports.absentDays')}
              value={num(d.rows.reduce((s, r) => s + r.absent, 0))}
              tone="bad"
              icon="alert"
            />
          </div>
          <Card>
            <CardHead title={t('nav.people')} />
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('common.worker')}</th>
                    <th>{t('people.department')}</th>
                    <th className="right">{t('reports.presentDays')}</th>
                    <th className="right">{t('reports.lateDays')}</th>
                    <th className="right">{t('reports.absentDays')}</th>
                    <th className="right">{t('reports.leaveDays')}</th>
                    <th className="right">{t('people.totalHours')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="cell-main">{r.name}</div>
                        <div className="cell-sub mono">{r.code} · {r.role}</div>
                      </td>
                      <td>{r.department || '—'}</td>
                      <td className="right mono">{num(r.present)}</td>
                      <td className="right mono">{num(r.late)}</td>
                      <td className="right mono">{num(r.absent)}</td>
                      <td className="right mono">{num(r.leave_days)}</td>
                      <td className="right mono">{num(r.hours, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <CardHead title={t('reports.byDay')} />
            <div className="table-wrap">
              <table className="tbl compact">
                <thead>
                  <tr>
                    <th>{t('common.date')}</th>
                    <th className="right">{t('people.present')}</th>
                    <th className="right">{t('people.absent')}</th>
                    <th className="right">{t('people.totalHours')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.byDay.map((r) => (
                    <tr key={r.day}>
                      <td className="mono">{fmtDate(r.day)}</td>
                      <td className="right mono">{num(r.present)}</td>
                      <td className="right mono">{num(r.absent)}</td>
                      <td className="right mono">{num(r.hours, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
