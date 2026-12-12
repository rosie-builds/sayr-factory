'use strict'
// Sayr Factory - database layer
// SQLite (better-sqlite3), WAL, forward-only migrations keyed on user_version.

const fs = require('node:fs')
const path = require('node:path')
const Database = require('better-sqlite3')

const MIGRATIONS = [
  // ---- 1: base schema -------------------------------------------------------
  `
  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE suppliers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    phone      TEXT,
    address    TEXT,
    notes      TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE products (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    code          TEXT NOT NULL UNIQUE,
    name_ar       TEXT NOT NULL,
    name_en       TEXT,
    category      TEXT,
    unit          TEXT NOT NULL DEFAULT 'قطعة',
    sale_price    REAL NOT NULL DEFAULT 0,
    std_cost      REAL NOT NULL DEFAULT 0,
    reorder_level REAL NOT NULL DEFAULT 0,
    active        INTEGER NOT NULL DEFAULT 1,
    notes         TEXT,
    created_at    TEXT NOT NULL
  );
  CREATE INDEX idx_products_name ON products(name_ar);
  CREATE INDEX idx_products_active ON products(active);

  CREATE TABLE materials (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    code          TEXT NOT NULL UNIQUE,
    name_ar       TEXT NOT NULL,
    name_en       TEXT,
    unit          TEXT NOT NULL DEFAULT 'كجم',
    unit_cost     REAL NOT NULL DEFAULT 0,
    reorder_level REAL NOT NULL DEFAULT 0,
    supplier_id   INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    active        INTEGER NOT NULL DEFAULT 1,
    notes         TEXT,
    created_at    TEXT NOT NULL
  );
  CREATE INDEX idx_materials_name ON materials(name_ar);

  CREATE TABLE bom (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id   INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    material_id  INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
    qty_per_unit REAL NOT NULL,
    waste_pct    REAL NOT NULL DEFAULT 0,
    UNIQUE(product_id, material_id)
  );
  CREATE INDEX idx_bom_product ON bom(product_id);

  CREATE TABLE machines (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    code              TEXT NOT NULL UNIQUE,
    name_ar           TEXT NOT NULL,
    name_en           TEXT,
    line_name         TEXT,
    status            TEXT NOT NULL DEFAULT 'idle',
    capacity_per_hour REAL NOT NULL DEFAULT 0,
    purchased_at      TEXT,
    notes             TEXT
  );

  CREATE TABLE maintenance (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id       INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
    kind             TEXT NOT NULL DEFAULT 'preventive',
    performed_at     TEXT NOT NULL,
    technician       TEXT,
    cost             REAL NOT NULL DEFAULT 0,
    downtime_minutes INTEGER NOT NULL DEFAULT 0,
    next_due_at      TEXT,
    notes            TEXT
  );
  CREATE INDEX idx_maint_machine ON maintenance(machine_id, performed_at);
  CREATE INDEX idx_maint_due ON maintenance(next_due_at);

  CREATE TABLE workers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    code       TEXT NOT NULL UNIQUE,
    name       TEXT NOT NULL,
    role       TEXT,
    department TEXT,
    phone      TEXT,
    daily_wage REAL NOT NULL DEFAULT 0,
    hired_at   TEXT,
    active     INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE shifts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name_ar    TEXT NOT NULL,
    name_en    TEXT,
    start_time TEXT NOT NULL,
    end_time   TEXT NOT NULL,
    active     INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE attendance (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    worker_id  INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    shift_id   INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
    machine_id INTEGER REFERENCES machines(id) ON DELETE SET NULL,
    status     TEXT NOT NULL DEFAULT 'present',
    hours      REAL NOT NULL DEFAULT 8,
    note       TEXT,
    UNIQUE(worker_id, day, shift_id)
  );
  CREATE INDEX idx_att_day ON attendance(day);
  CREATE INDEX idx_att_worker ON attendance(worker_id, day);

  CREATE TABLE production_orders (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    code         TEXT NOT NULL UNIQUE,
    product_id   INTEGER NOT NULL REFERENCES products(id),
    qty_planned  REAL NOT NULL,
    qty_produced REAL NOT NULL DEFAULT 0,
    qty_scrapped REAL NOT NULL DEFAULT 0,
    status       TEXT NOT NULL DEFAULT 'draft',
    machine_id   INTEGER REFERENCES machines(id) ON DELETE SET NULL,
    supervisor_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
    priority     TEXT NOT NULL DEFAULT 'normal',
    started_at   TEXT,
    due_at       TEXT,
    finished_at  TEXT,
    notes        TEXT,
    created_at   TEXT NOT NULL
  );
  CREATE INDEX idx_orders_status ON production_orders(status, created_at);
  CREATE INDEX idx_orders_product ON production_orders(product_id);
  CREATE INDEX idx_orders_due ON production_orders(due_at);

  CREATE TABLE production_materials (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id    INTEGER NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    material_id INTEGER NOT NULL REFERENCES materials(id),
    qty_planned REAL NOT NULL DEFAULT 0,
    qty_used    REAL NOT NULL DEFAULT 0,
    unit_cost   REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_pm_order ON production_materials(order_id);
  CREATE INDEX idx_pm_material ON production_materials(material_id);

  CREATE TABLE stock_moves (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    item_type  TEXT NOT NULL,
    item_id    INTEGER NOT NULL,
    qty_change REAL NOT NULL,
    unit_cost  REAL NOT NULL DEFAULT 0,
    reason     TEXT NOT NULL,
    ref_type   TEXT,
    ref_id     INTEGER,
    ref_code   TEXT,
    note       TEXT,
    at         TEXT NOT NULL
  );
  CREATE INDEX idx_moves_item ON stock_moves(item_type, item_id, at);
  CREATE INDEX idx_moves_at ON stock_moves(at);
  CREATE INDEX idx_moves_reason ON stock_moves(reason, at);

  CREATE TABLE receipts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT NOT NULL UNIQUE,
    supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    received_at TEXT NOT NULL,
    total       REAL NOT NULL DEFAULT 0,
    notes       TEXT
  );

  CREATE TABLE receipt_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_id INTEGER NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    material_id INTEGER NOT NULL REFERENCES materials(id),
    qty        REAL NOT NULL,
    unit_cost  REAL NOT NULL
  );
  CREATE INDEX idx_ri_receipt ON receipt_items(receipt_id);
  `,
]

const DEFAULT_SETTINGS = {
  factory_name: 'مصنع الأمل للبلاستيك',
  factory_name_en: 'Al Amal Plastics Factory',
  currency: 'EGP',
  lang: 'ar',
  work_hours_per_shift: '8',
  shift_grace_minutes: '10',
  scrap_tolerance_pct: '2',
  printed_by: 'إدارة الإنتاج',
}

function ts(d) {
  const x = d instanceof Date ? d : new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}`
}

function day(d) {
  return ts(d).slice(0, 10)
}

function migrate(db) {
  const current = db.pragma('user_version', { simple: true })
  for (let i = current; i < MIGRATIONS.length; i += 1) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[i])
      db.pragma(`user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
}

function openDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.pragma('temp_store = MEMORY')
  migrate(db)

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
  const fill = db.transaction(() => {
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insertSetting.run(k, v)
  })
  fill()
  return db
}

module.exports = { openDatabase, MIGRATIONS, DEFAULT_SETTINGS, ts, day }
