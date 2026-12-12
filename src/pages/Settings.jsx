import React, { useEffect, useState } from 'react'
import { rpc, num, useAsync } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Field, Input, Select, Textarea, useToast, Detail, Confirm, SectionTitle, Pill, Icon,
} from '../components/ui.jsx'

export default function Settings() {
  const { t, info, reloadInfo, setLang, lang } = useApp()
  const toast = useToast()
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  useEffect(() => {
    if (info && info.settings && !form) setForm({ ...info.settings })
  }, [info, form])

  if (!form) return null
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async () => {
    setBusy(true)
    try {
      await rpc('settings.save', form)
      await reloadInfo()
      toast.ok(t('settings.settingsSaved'))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const exportBackup = async () => {
    const res = await window.sayr.exportBackup()
    if (res && res.ok) toast.ok(`${t('settings.exported')}\n${res.data.path}`)
    else if (res && res.error) toast.error(res.error.message)
  }

  const importBackup = async () => {
    const res = await window.sayr.importBackup()
    if (res && res.ok) {
      await reloadInfo()
      toast.ok(t('settings.imported'))
    } else if (res && res.error) {
      toast.error(res.error.message)
    }
  }

  const resetDemo = async () => {
    setConfirmReset(false)
    const res = await window.sayr.resetDemo()
    if (res && res.ok) {
      await reloadInfo()
      window.location.hash = '#/dashboard'
      window.location.reload()
    } else if (res && res.error) toast.error(res.error.message)
  }

  const recalc = async () => {
    try {
      await rpc('products.recalcCosts')
      toast.ok(t('settings.costsRecalculated'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  const bytes = info && info.dbBytes ? info.dbBytes : 0
  const size = bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`

  return (
    <div className="page-narrow stack">
      <Card>
        <CardHead title={t('settings.factoryInfo')} sub={t('settings.footerHint')} />
        <div className="card-body">
          <div className="grid grid-2" style={{ gap: 14 }}>
            <Field label={t('settings.factoryName')}>
              <Input value={form.factory_name || ''} onChange={set('factory_name')} />
            </Field>
            <Field label={t('settings.factoryNameEn')}>
              <Input value={form.factory_name_en || ''} onChange={set('factory_name_en')} />
            </Field>
            <Field label={t('settings.currency')}>
              <Select value={form.currency || 'EGP'} onChange={set('currency')}>
                <option value="EGP">EGP — ج.م</option>
                <option value="USD">USD — $</option>
                <option value="SAR">SAR — ر.س</option>
                <option value="AED">AED — د.إ</option>
                <option value="EUR">EUR — €</option>
              </Select>
            </Field>
            <Field label={t('settings.workHours')}>
              <Input type="number" className="num" value={form.work_hours_per_shift || ''} onChange={set('work_hours_per_shift')} />
            </Field>
            <Field label={t('settings.graceMinutes')}>
              <Input type="number" className="num" value={form.shift_grace_minutes || ''} onChange={set('shift_grace_minutes')} />
            </Field>
            <Field label={t('settings.scrapTolerance')}>
              <Input type="number" className="num" value={form.scrap_tolerance_pct || ''} onChange={set('scrap_tolerance_pct')} />
            </Field>
            <Field label={t('settings.printedBy')}>
              <Input value={form.printed_by || ''} onChange={set('printed_by')} />
            </Field>
            <Field label={t('settings.language')}>
              <Select value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <div className="spacer" />
            <Button variant="primary" icon="save" disabled={busy} onClick={save}>{t('settings.saveSettings')}</Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHead title={t('settings.data')} sub={t('settings.backupHint')} />
        <div className="card-body">
          <div className="detail-grid">
            <Detail label={t('settings.dbPath')}><span className="mono" style={{ fontSize: 11.5, wordBreak: 'break-all' }}>{info ? info.dbPath : ''}</span></Detail>
            <Detail label={t('settings.dbSize')}>{size}</Detail>
            <Detail label={t('settings.version')}>{info ? info.version : ''}</Detail>
            <Detail label={t('nav.products')}>{num(info && info.counts.products)}</Detail>
            <Detail label={t('nav.materials')}>{num(info && info.counts.materials)}</Detail>
            <Detail label={t('nav.orders')}>{num(info && info.counts.orders)}</Detail>
            <Detail label={t('nav.people')}>{num(info && info.counts.workers)}</Detail>
            <Detail label={t('products.moves')}>{num(info && info.counts.moves)}</Detail>
          </div>

          <SectionTitle>{t('settings.backupExport')}</SectionTitle>
          <div className="row row-wrap">
            <Button icon="download" onClick={exportBackup}>{t('settings.backupExport')}</Button>
            <Button icon="upload" onClick={importBackup}>{t('settings.backupImport')}</Button>
            <Button icon="refresh" onClick={recalc}>{t('settings.recalcCosts')}</Button>
            <div className="spacer" />
            <Button variant="danger" icon="alert" onClick={() => setConfirmReset(true)}>{t('settings.demoReset')}</Button>
          </div>
          <div className="hint" style={{ marginTop: 10 }}>{t('settings.importHint')}</div>
        </div>
      </Card>

      <Card>
        <CardHead title={t('settings.about')} />
        <div className="card-body">
          <div className="row row-wrap" style={{ gap: 22 }}>
            <Detail label="Electron">{info ? info.electron : ''}</Detail>
            <Detail label="Chromium">{info ? info.chrome : ''}</Detail>
            <Detail label="Node">{info ? info.node : ''}</Detail>
          </div>
          <div className="hint" style={{ marginTop: 14 }}>
            {t('app.name')} — {t('app.tagline')} · SQLite (better-sqlite3) · {t('settings.localDb')}
          </div>
        </div>
      </Card>

      {confirmReset && (
        <Confirm
          title={t('settings.demoReset')}
          message={t('settings.confirmReset')}
          confirmLabel={t('settings.demoReset')}
          onClose={() => setConfirmReset(false)}
          onConfirm={resetDemo}
        />
      )}
    </div>
  )
}
