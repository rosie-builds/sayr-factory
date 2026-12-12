import React, { useEffect, useMemo, useState } from 'react'
import { rpc, num, money, fmtDate, fmtTime, useAsync, useDebounced, todayStr, cn } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, Input, Select, Field, Modal, Tabs, EmptyState, LoadingBlock,
  SectionTitle, useToast, IconButton, Segmented, Confirm, StatusPill,
} from '../components/ui.jsx'

export default function People() {
  const { t } = useApp()
  const [tab, setTab] = useState('attendance')

  return (
    <div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'attendance', label: t('people.tabAttendance') },
          { value: 'workers', label: t('people.tabWorkers') },
          { value: 'shifts', label: t('people.tabShifts') },
        ]}
      />
      {tab === 'attendance' && <AttendanceTab />}
      {tab === 'workers' && <WorkersTab />}
      {tab === 'shifts' && <ShiftsTab />}
    </div>
  )
}

// --------------------------------------------------------------- attendance
function AttendanceTab() {
  const { t } = useApp()
  const toast = useToast()
  const [day, setDay] = useState(todayStr())
  const [shiftId, setShiftId] = useState('')
  const shifts = useAsync(() => rpc('shifts.list'), [])
  const att = useAsync(() => rpc('attendance.day', { day, shiftId: shiftId ? Number(shiftId) : null }), [day, shiftId])
  const [rows, setRows] = useState([])

  useEffect(() => {
    if (att.data) setRows(att.data.rows)
  }, [att.data])

  useEffect(() => {
    if (shiftId || !shifts.data || !shifts.data.length) return
    const now = new Date()
    const mins = now.getHours() * 60 + now.getMinutes()
    const toMin = (s) => Number(String(s).slice(0, 2)) * 60 + Number(String(s).slice(3, 5))
    const covering = shifts.data.find((s) => {
      const a = toMin(s.start_time)
      const b = toMin(s.end_time)
      return b > a ? mins >= a && mins < b : mins >= a || mins < b
    })
    setShiftId(String((covering || shifts.data[0]).id))
  }, [shifts.data, shiftId])

  const totals = useMemo(() => {
    const base = { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0, hours: 0 }
    for (const r of rows) {
      const st = r.status || 'unmarked'
      base[st] = (base[st] || 0) + 1
      if (r.status && r.status !== 'absent' && r.status !== 'leave') base.hours += Number(r.hours) || 0
    }
    return base
  }, [rows])

  const saveRow = async (row, patch) => {
    const next = { ...row, ...patch }
    setRows((list) => list.map((r) => (r.worker_id === row.worker_id ? next : r)))
    try {
      await rpc('attendance.save', {
        workerId: row.worker_id,
        day,
        shiftId: shiftId ? Number(shiftId) : null,
        machineId: next.machine_id ? Number(next.machine_id) : null,
        status: next.status,
        hours: Number(next.hours) || 0,
        note: next.note,
      })
      att.reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const markAll = async () => {
    try {
      await rpc('attendance.markAll', { day, shiftId: shiftId ? Number(shiftId) : null, status: 'present', hours: 8 })
      att.reload()
      toast.ok(t('people.attendanceSaved'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  const machines = useAsync(() => rpc('machines.list'), [])

  return (
    <div>
      <div className="toolbar">
        <Field label={t('common.date')}>
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label={t('common.shift')}>
          <Select value={shiftId} onChange={(e) => setShiftId(e.target.value)} style={{ minWidth: 170 }}>
            <option value="">{t('common.all')}</option>
            {(shifts.data || []).map((s) => (
              <option key={s.id} value={s.id}>{s.name_ar} · {fmtTime(s.start_time)}</option>
            ))}
          </Select>
        </Field>
        <div className="spacer" />
        <Button icon="checkCircle" onClick={markAll}>{t('people.markAll')}</Button>
      </div>

      <Card>
        <CardHead
          title={t('people.summary')}
          sub={
            <span className="stat-line">
              <span>{t('people.present')}: <b>{totals.present}</b></span>
              <span>{t('people.late')}: <b>{totals.late}</b></span>
              <span>{t('people.absent')}: <b>{totals.absent}</b></span>
              <span>{t('people.leave')}: <b>{totals.leave}</b></span>
              <span>{t('people.totalHours')}: <b>{num(totals.hours, 1)}</b></span>
            </span>
          }
        />
        {att.loading && !att.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState icon="people" text={t('people.noWorkers')} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.worker')}</th>
                  <th>{t('people.department')}</th>
                  <th style={{ width: 320 }}>{t('common.status')}</th>
                  <th style={{ width: 90 }}>{t('people.hours')}</th>
                  <th>{t('people.machineAssign')}</th>
                  <th>{t('people.note')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.worker_id}>
                    <td>
                      <div className="cell-main">{r.name}</div>
                      <div className="cell-sub mono">{r.code} · {r.role}</div>
                    </td>
                    <td>{r.department || '—'}</td>
                    <td>
                      <Segmented
                        tiny
                        value={r.status || 'unmarked'}
                        onChange={(v) => saveRow(r, { status: v, hours: v === 'absent' || v === 'leave' ? 0 : Number(r.hours) || 8 })}
                        options={[
                          { value: 'present', label: t('people.present') },
                          { value: 'late', label: t('people.late') },
                          { value: 'absent', label: t('people.absent') },
                          { value: 'leave', label: t('people.leave') },
                        ]}
                      />
                    </td>
                    <td>
                      <Input
                        type="number"
                        className="num"
                        style={{ height: 28, width: 70, textAlign: 'end' }}
                        value={r.hours ?? ''}
                        onChange={(e) => setRows((list) => list.map((x) => (x.worker_id === r.worker_id ? { ...x, hours: e.target.value } : x)))}
                        onBlur={(e) => saveRow(r, { hours: e.target.value })}
                      />
                    </td>
                    <td>
                      <Select
                        style={{ height: 28, minWidth: 140 }}
                        value={r.machine_id || ''}
                        onChange={(e) => saveRow(r, { machine_id: e.target.value })}
                      >
                        <option value="">—</option>
                        {((machines.data) || []).map((m) => (
                          <option key={m.id} value={m.id}>{m.name_ar}</option>
                        ))}
                      </Select>
                    </td>
                    <td>
                      <Input
                        style={{ height: 28 }}
                        value={r.note || ''}
                        onChange={(e) => setRows((list) => list.map((x) => (x.worker_id === r.worker_id ? { ...x, note: e.target.value } : x)))}
                        onBlur={(e) => saveRow(r, { note: e.target.value })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ workers
function WorkersTab() {
  const { t, currency } = useApp()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const list = useAsync(() => rpc('workers.list', { q, includeInactive: true }), [q])
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const rows = (list.data) || []

  const remove = async (w) => {
    try {
      await rpc('workers.remove', { id: w.id })
      list.reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div>
      <div className="toolbar">
        <Input placeholder={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
        <div className="spacer" />
        <Button variant="primary" icon="plus" onClick={() => setEdit({})}>{t('people.newWorker')}</Button>
      </div>
      <Card>
        <CardHead title={`${num(rows.length)} ${t('people.tabWorkers')}`} />
        {list.loading && !list.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState icon="people" text={t('people.noWorkers')} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.code')}</th>
                  <th>{t('common.name')}</th>
                  <th>{t('people.role')}</th>
                  <th>{t('people.department')}</th>
                  <th>{t('people.phone')}</th>
                  <th className="right">{t('people.dailyWage')}</th>
                  <th>{t('people.hiredAt')}</th>
                  <th>{t('common.status')}</th>
                  <th style={{ width: 76 }} />
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.id}>
                    <td className="mono nowrap">{w.code}</td>
                    <td className="cell-main">{w.name}</td>
                    <td>{w.role || '—'}</td>
                    <td>{w.department || '—'}</td>
                    <td className="mono nowrap" style={{ fontSize: 12 }}>{w.phone || '—'}</td>
                    <td className="right mono">{money(w.daily_wage, currency)}</td>
                    <td className="mono nowrap" style={{ fontSize: 12 }}>{fmtDate(w.hired_at)}</td>
                    <td>{w.active ? <Pill tone="ok">{t('products.active')}</Pill> : <Pill tone="plain">{t('products.filterInactive')}</Pill>}</td>
                    <td className="right nowrap">
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 2 }}>
                        <IconButton icon="edit" label={t('common.edit')} onClick={() => setEdit(w)} />
                        <IconButton icon="trash" label={t('common.delete')} onClick={() => setConfirm(w)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {edit && (
        <WorkerForm
          worker={edit}
          onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); list.reload(); toast.ok(t('people.workerSaved')) }}
        />
      )}

      {confirm && (
        <Confirm
          title={t('people.confirmDelete')}
          message={confirm.name}
          confirmLabel={t('common.delete')}
          onClose={() => setConfirm(null)}
          onConfirm={() => { remove(confirm); setConfirm(null) }}
        />
      )}
    </div>
  )
}

function WorkerForm({ worker, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const isNew = !worker.id
  const [form, setForm] = useState({
    id: worker.id,
    code: worker.code || '',
    name: worker.name || '',
    role: worker.role || '',
    department: worker.department || '',
    phone: worker.phone || '',
    daily_wage: worker.daily_wage ?? '',
    hired_at: worker.hired_at || '',
    active: worker.active !== 0,
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('workers.save', form)
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isNew ? t('people.newWorker') : t('common.edit')}
      onClose={onClose}
      size="wide"
      titleIcon="people"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.name')}><Input value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label={t('common.code')}><Input className="num" value={form.code} onChange={set('code')} /></Field>
        <Field label={t('people.role')}><Input value={form.role} onChange={set('role')} /></Field>
        <Field label={t('people.department')}><Input value={form.department} onChange={set('department')} /></Field>
        <Field label={t('people.phone')}><Input value={form.phone} onChange={set('phone')} /></Field>
        <Field label={t('people.dailyWage')}><Input type="number" className="num" value={form.daily_wage} onChange={set('daily_wage')} /></Field>
        <Field label={t('people.hiredAt')}><Input type="date" value={form.hired_at} onChange={set('hired_at')} /></Field>
        <Field label={t('common.status')}>
          <Select value={form.active ? '1' : '0'} onChange={(e) => setForm((f) => ({ ...f, active: e.target.value === '1' }))}>
            <option value="1">{t('products.active')}</option>
            <option value="0">{t('products.filterInactive')}</option>
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------- shifts
function ShiftsTab() {
  const { t } = useApp()
  const toast = useToast()
  const list = useAsync(() => rpc('shifts.list'), [])
  const [edit, setEdit] = useState(null)

  return (
    <div>
      <div className="toolbar">
        <div className="spacer" />
        <Button variant="primary" icon="plus" onClick={() => setEdit({})}>{t('people.newShift')}</Button>
      </div>
      <div className="grid grid-3">
        {((list.data) || []).map((s) => (
          <Card key={s.id}>
            <div className="card-body">
              <div className="row">
                <div style={{ flex: 1 }}>
                  <div className="card-title">{s.name_ar}</div>
                  <div className="card-sub">{s.name_en || ''}</div>
                </div>
                <IconButton icon="edit" label={t('common.edit')} onClick={() => setEdit(s)} />
              </div>
              <div className="row" style={{ marginTop: 12, gap: 16 }}>
                <div className="detail">
                  <div className="dt">{t('people.startTime')}</div>
                  <div className="dd mono">{fmtTime(s.start_time)}</div>
                </div>
                <div className="detail">
                  <div className="dt">{t('people.endTime')}</div>
                  <div className="dd mono">{fmtTime(s.end_time)}</div>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {edit && (
        <ShiftForm
          shift={edit}
          onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); list.reload(); toast.ok(t('people.shiftSaved')) }}
        />
      )}
    </div>
  )
}

function ShiftForm({ shift, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const [form, setForm] = useState({
    id: shift.id,
    name_ar: shift.name_ar || '',
    name_en: shift.name_en || '',
    start_time: shift.start_time || '08:00',
    end_time: shift.end_time || '16:00',
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <Modal
      title={shift.id ? t('common.edit') : t('people.newShift')}
      onClose={onClose}
      titleIcon="clock"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            icon="save"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await rpc('shifts.save', form)
                onDone()
              } catch (err) {
                toast.error(err.message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.name')}><Input value={form.name_ar} onChange={set('name_ar')} autoFocus /></Field>
        <Field label={t('products.nameEn')}><Input value={form.name_en} onChange={set('name_en')} /></Field>
        <Field label={t('people.startTime')}><Input type="time" value={form.start_time} onChange={set('start_time')} /></Field>
        <Field label={t('people.endTime')}><Input type="time" value={form.end_time} onChange={set('end_time')} /></Field>
      </div>
    </Modal>
  )
}
