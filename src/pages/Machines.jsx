import React, { useEffect, useState } from 'react'
import { rpc, num, money, fmtDate, fmtDateTime, daysUntil, cn, useAsync, todayStr } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, Input, Select, Textarea, Field, Modal, EmptyState, LoadingBlock,
  SectionTitle, useToast, Icon, IconButton, StatusPill, Confirm, Detail,
} from '../components/ui.jsx'

export default function Machines() {
  const { t, currency, registerHandlers } = useApp()
  const toast = useToast()
  const list = useAsync(() => rpc('machines.list'), [])
  const log = useAsync(() => rpc('maintenance.list', { perPage: 25 }), [])
  const [edit, setEdit] = useState(null)
  const [maint, setMaint] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const machines = (list.data) || []

  useEffect(() => {
    registerHandlers({ openMaintenanceDialog: () => setMaint({ machineId: machines[0] ? machines[0].id : '' }) })
  }, [machines, registerHandlers])

  const refresh = () => {
    list.reload()
    log.reload()
  }

  const setStatus = async (machine, status) => {
    try {
      await rpc('machines.save', { ...machine, status })
      list.reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const removeMachine = async (m) => {
    try {
      await rpc('machines.remove', { id: m.id })
      refresh()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="stat-line">
          <span>{t('status.running')}: <b>{machines.filter((m) => m.status === 'running').length}</b></span>
          <span>{t('status.idle')}: <b>{machines.filter((m) => m.status === 'idle').length}</b></span>
          <span>{t('status.maintenance')}: <b>{machines.filter((m) => m.status === 'maintenance').length}</b></span>
          <span>{t('status.down')}: <b>{machines.filter((m) => m.status === 'down').length}</b></span>
        </div>
        <div className="spacer" />
        <Button icon="wrench" onClick={() => setMaint({ machineId: machines[0] ? machines[0].id : '' })}>{t('machines.logMaintenance')}</Button>
        <Button variant="primary" icon="plus" onClick={() => setEdit({})}>{t('machines.new')}</Button>
      </div>

      {list.loading && !list.data ? (
        <LoadingBlock label={t('common.loading')} />
      ) : machines.length === 0 ? (
        <Card><EmptyState icon="machines" text={t('machines.noMachines')} /></Card>
      ) : (
        <div className="machine-grid">
          {machines.map((m) => {
            const next = daysUntil(m.next_service)
            return (
              <div className="machine-card" key={m.id}>
                <div className="mc-top">
                  <span className={cn('mc-dot', m.status)} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="mc-code">{m.code}</div>
                    <div className="mc-name truncate">{m.name_ar}</div>
                    <div className="mc-line">{m.line_name || '—'}</div>
                  </div>
                  <StatusPill status={m.status} t={t} />
                </div>
                <div className="mc-stats">
                  <div className="mc-stat">
                    <b>{num(m.output_7)}</b>
                    <span>{t('machines.output7')}</span>
                  </div>
                  <div className="mc-stat">
                    <b>{num(Math.round((m.downtime_30 || 0) / 60))}</b>
                    <span>{t('machines.downtime30')} ({t('common.hoursShort')})</span>
                  </div>
                  <div className="mc-stat">
                    <b>{num(m.capacity_per_hour)}</b>
                    <span>{t('machines.capacity')}</span>
                  </div>
                </div>
                <div className="mc-foot">
                  <Pill tone={next == null ? 'neutral' : next < 0 ? 'bad' : next <= 7 ? 'warn' : 'plain'} dot={false}>
                    <Icon name="wrench" size={11} />
                    {m.next_service ? fmtDate(m.next_service) : t('machines.nextService') + ': —'}
                  </Pill>
                  <div className="spacer" />
                  <IconButton icon="wrench" label={t('machines.logMaintenance')} onClick={() => setMaint({ machineId: m.id })} />
                  <IconButton icon="edit" label={t('common.edit')} onClick={() => setEdit(m)} />
                  <IconButton icon="trash" label={t('common.delete')} onClick={() => setConfirm(m)} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Card className="mt-16">
        <CardHead title={t('machines.history')} sub={`${num(log.data ? log.data.total : 0)}`} />
        {!log.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : log.data.rows.length === 0 ? (
          <EmptyState icon="wrench" text={t('machines.noMaintenance')} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.date')}</th>
                  <th>{t('common.machine')}</th>
                  <th>{t('machines.kind')}</th>
                  <th>{t('machines.technician')}</th>
                  <th className="right">{t('machines.downtimeMinutes')}</th>
                  <th className="right">{t('common.cost')}</th>
                  <th>{t('machines.nextDue')}</th>
                  <th>{t('common.notes')}</th>
                </tr>
              </thead>
              <tbody>
                {log.data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="mono nowrap" style={{ fontSize: 12 }}>{fmtDate(r.performed_at)}</td>
                    <td>
                      <div className="cell-main">{r.machine_name}</div>
                      <div className="cell-sub mono">{r.machine_code}</div>
                    </td>
                    <td><Pill tone={r.kind === 'corrective' ? 'warn' : r.kind === 'preventive' ? 'info' : 'neutral'} dot={false}>{t(`status.${r.kind}`)}</Pill></td>
                    <td>{r.technician || '—'}</td>
                    <td className="right mono">{num(r.downtime_minutes)}</td>
                    <td className="right mono">{money(r.cost, currency)}</td>
                    <td className="mono nowrap" style={{ fontSize: 12 }}>{fmtDate(r.next_due_at)}</td>
                    <td className="truncate" style={{ maxWidth: 220 }}>{r.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {edit && (
        <MachineForm
          machine={edit}
          onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); refresh(); toast.ok(t('machines.saved')) }}
        />
      )}

      {maint && (
        <MaintenanceForm
          machines={machines}
          initial={maint}
          onClose={() => setMaint(null)}
          onDone={() => { setMaint(null); refresh(); toast.ok(t('machines.maintenanceSaved')) }}
        />
      )}

      {confirm && (
        <Confirm
          title={t('machines.confirmDelete')}
          message={confirm.name_ar}
          confirmLabel={t('common.delete')}
          onClose={() => setConfirm(null)}
          onConfirm={() => { removeMachine(confirm); setConfirm(null) }}
        />
      )}
    </div>
  )
}

function MachineForm({ machine, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const isNew = !machine.id
  const [form, setForm] = useState({
    id: machine.id,
    code: machine.code || '',
    name_ar: machine.name_ar || '',
    name_en: machine.name_en || '',
    line_name: machine.line_name || '',
    status: machine.status || 'idle',
    capacity_per_hour: machine.capacity_per_hour ?? '',
    purchased_at: machine.purchased_at || '',
    notes: machine.notes || '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('machines.save', form)
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isNew ? t('machines.new') : t('common.edit')}
      onClose={onClose}
      size="wide"
      titleIcon="machines"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.name')}><Input value={form.name_ar} onChange={set('name_ar')} autoFocus /></Field>
        <Field label={t('products.nameEn')}><Input value={form.name_en} onChange={set('name_en')} /></Field>
        <Field label={t('common.code')}><Input className="num" value={form.code} onChange={set('code')} /></Field>
        <Field label={t('machines.line')}><Input value={form.line_name} onChange={set('line_name')} /></Field>
        <Field label={t('common.status')}>
          <Select value={form.status} onChange={set('status')}>
            <option value="running">{t('status.running')}</option>
            <option value="idle">{t('status.idle')}</option>
            <option value="maintenance">{t('status.maintenance')}</option>
            <option value="down">{t('status.down')}</option>
          </Select>
        </Field>
        <Field label={t('machines.capacity')}>
          <Input type="number" className="num" value={form.capacity_per_hour} onChange={set('capacity_per_hour')} />
        </Field>
        <Field label={t('common.date')}><Input type="date" value={form.purchased_at} onChange={set('purchased_at')} /></Field>
        <Field label={t('common.notes')}><Textarea value={form.notes} onChange={set('notes')} rows={2} /></Field>
      </div>
    </Modal>
  )
}

function MaintenanceForm({ machines, initial, onClose, onDone }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const [form, setForm] = useState({
    machineId: initial.machineId || '',
    kind: 'preventive',
    performedAt: todayStr(),
    technician: '',
    cost: '',
    downtimeMinutes: 0,
    nextDueAt: '',
    notes: '',
    setStatus: '',
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('maintenance.save', { ...form, machineId: Number(form.machineId) })
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('machines.logTitle')}
      onClose={onClose}
      size="wide"
      titleIcon="wrench"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy || !form.machineId} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.machine')}>
          <Select value={form.machineId} onChange={set('machineId')}>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>{m.name_ar} · {m.code}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('machines.kind')}>
          <Select value={form.kind} onChange={set('kind')}>
            <option value="preventive">{t('status.preventive')}</option>
            <option value="corrective">{t('status.corrective')}</option>
            <option value="inspection">{t('status.inspection')}</option>
          </Select>
        </Field>
        <Field label={t('common.date')}><Input type="date" value={form.performedAt} onChange={set('performedAt')} /></Field>
        <Field label={t('machines.technician')}><Input value={form.technician} onChange={set('technician')} /></Field>
        <Field label={t('machines.downtimeMinutes')}>
          <Input type="number" className="num" value={form.downtimeMinutes} onChange={set('downtimeMinutes')} />
        </Field>
        <Field label={t('common.cost')}>
          <Input type="number" className="num" value={form.cost} onChange={set('cost')} />
        </Field>
        <Field label={t('machines.nextDue')}><Input type="date" value={form.nextDueAt} onChange={set('nextDueAt')} /></Field>
        <Field label={t('machines.setStatus')}>
          <Select value={form.setStatus} onChange={set('setStatus')}>
            <option value="">—</option>
            <option value="running">{t('status.running')}</option>
            <option value="idle">{t('status.idle')}</option>
            <option value="maintenance">{t('status.maintenance')}</option>
            <option value="down">{t('status.down')}</option>
          </Select>
        </Field>
        <Field label={t('common.notes')}><Textarea value={form.notes} onChange={set('notes')} rows={2} /></Field>
      </div>
    </Modal>
  )
}
