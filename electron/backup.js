'use strict'
// Backup: export a full JSON dump, restore it into a brand-new database file and
// only swap it in after the copy passes integrity and foreign-key checks.

const fs = require('node:fs')
const { openDatabase } = require('./db')

const TABLE_ORDER = [
  'settings', 'suppliers', 'products', 'materials', 'bom', 'machines', 'maintenance', 'workers',
  'shifts', 'attendance', 'production_orders', 'production_materials', 'stock_moves', 'receipts', 'receipt_items',
]
const REQUIRED = ['products', 'materials', 'production_orders', 'stock_moves']

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('الملف مش نسخة احتياطية صالحة')
  if (data.app !== 'sayr-factory') throw new Error('الملف ده مش نسخة من برنامج سَير')
  if (!data.tables || typeof data.tables !== 'object') throw new Error('الملف مفيهوش بيانات')
  for (const t of REQUIRED) {
    if (!Array.isArray(data.tables[t])) throw new Error(`الملف ناقص جدول: ${t}`)
  }
  if (!data.tables.products.length) throw new Error('الملف مفيهوش أي منتجات — مش هيستبدل بياناتك')
  return data
}

function readBackup(filePath) {
  let raw
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch {
    throw new Error('مش قادر أفتح الملف')
  }
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('الملف مش JSON صالح')
  }
  return validate(data)
}

function unlinkQuiet(p) {
  try {
    fs.unlinkSync(p)
  } catch {
    /* ignore */
  }
}

function restoreInto(dbFile, data) {
  validate(data)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const tmp = `${dbFile}.import-${stamp}`
  const db = openDatabase(tmp)
  const counts = {}
  try {
    db.pragma('foreign_keys = OFF')
    const tx = db.transaction(() => {
      for (const t of TABLE_ORDER) {
        const rows = data.tables[t] || []
        db.prepare(`DELETE FROM ${t}`).run()
        counts[t] = rows.length
        if (!rows.length) continue
        const columns = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)
        const use = Object.keys(rows[0]).filter((c) => columns.includes(c))
        if (!use.length) throw new Error(`جدول غير مفهوم: ${t}`)
        const stmt = db.prepare(`INSERT INTO ${t} (${use.join(', ')}) VALUES (${use.map(() => '?').join(', ')})`)
        for (const row of rows) stmt.run(use.map((c) => (row[c] === undefined ? null : row[c])))
      }
    })
    tx()
    db.pragma('foreign_keys = ON')
    const broken = db.pragma('foreign_key_check')
    if (broken.length) throw new Error(`الملف فيه ${broken.length} سجل مربوط بحاجة مش موجودة`)
    const integrity = db.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new Error('فحص سلامة قاعدة البيانات فشل')
  } catch (err) {
    db.close()
    unlinkQuiet(tmp)
    unlinkQuiet(`${tmp}-wal`)
    unlinkQuiet(`${tmp}-shm`)
    throw err
  }
  db.close()

  const keep = `${dbFile}.before-import-${stamp}`
  if (fs.existsSync(dbFile)) fs.renameSync(dbFile, keep)
  unlinkQuiet(`${dbFile}-wal`)
  unlinkQuiet(`${dbFile}-shm`)
  fs.renameSync(tmp, dbFile)
  unlinkQuiet(`${tmp}-wal`)
  unlinkQuiet(`${tmp}-shm`)
  return { counts, previous: keep }
}

module.exports = { readBackup, restoreInto, validate, TABLE_ORDER }
