'use strict'
// Demo data for Sayr Factory. Everything goes through the same API the UI uses,
// so a seeded database is consistent with real use (stock moves, costs, BOM).

function lcg(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const iso = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:00`
}
const dayStr = (d) => iso(d).slice(0, 10)
const daysAgo = (n, hour = 9) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(hour, 15, 0, 0)
  return d
}

const SUPPLIERS = [
  { name: 'الشركة المصرية للبتروكيماويات', phone: '0100 442 8811', address: 'المنطقة الصناعية - العاشر من رمضان' },
  { name: 'مصنع الصبغات الحديثة', phone: '0112 907 3320', address: 'شبرا الخيمة - القليوبية' },
  { name: 'مؤسسة الحديد والصلب', phone: '0155 220 7714', address: 'المحلة الكبرى - الغربية' },
  { name: 'شركة التغليف الوطنية', phone: '0106 118 4466', address: 'برج العرب - الإسكندرية' },
]

const MATERIALS = [
  { code: 'MAT-HDPE', name_ar: 'حبيبات بولي إيثيلين HDPE', name_en: 'HDPE granules', unit: 'كجم', unit_cost: 42.5, reorder_level: 1200, opening: 62000, supplier: 1 },
  { code: 'MAT-PP', name_ar: 'حبيبات بولي بروبيلين PP', name_en: 'PP granules', unit: 'كجم', unit_cost: 38.9, reorder_level: 900, opening: 48000, supplier: 1 },
  { code: 'MAT-PVC', name_ar: 'حبيبات PVC', name_en: 'PVC compound', unit: 'كجم', unit_cost: 31.2, reorder_level: 800, opening: 26000, supplier: 1 },
  { code: 'MAT-MB-B', name_ar: 'ماستر باتش أزرق', name_en: 'Blue masterbatch', unit: 'كجم', unit_cost: 96, reorder_level: 120, opening: 1400, supplier: 2 },
  { code: 'MAT-MB-R', name_ar: 'ماستر باتش أحمر', name_en: 'Red masterbatch', unit: 'كجم', unit_cost: 98.5, reorder_level: 100, opening: 1100, supplier: 2 },
  { code: 'MAT-CACO3', name_ar: 'كربونات كالسيوم', name_en: 'Calcium carbonate', unit: 'كجم', unit_cost: 6.4, reorder_level: 600, opening: 14000, supplier: 2 },
  { code: 'MAT-DYE-K', name_ar: 'صبغة سوداء', name_en: 'Black dye', unit: 'كجم', unit_cost: 74, reorder_level: 60, opening: 420, supplier: 2 },
  { code: 'MAT-SCR8', name_ar: 'مسامير ستانلس 8 مم', name_en: 'Stainless screws 8mm', unit: 'قطعة', unit_cost: 1.75, reorder_level: 4000, opening: 190000, supplier: 3 },
  { code: 'MAT-STL2', name_ar: 'ألواح معدنية 2 مم', name_en: 'Steel sheet 2mm', unit: 'لوح', unit_cost: 310, reorder_level: 60, opening: 900, supplier: 3 },
  { code: 'MAT-CRT-L', name_ar: 'كرتون تغليف كبير', name_en: 'Large carton', unit: 'قطعة', unit_cost: 12.5, reorder_level: 500, opening: 6500, supplier: 4 },
  { code: 'MAT-CRT-S', name_ar: 'كرتون تغليف صغير', name_en: 'Small carton', unit: 'قطعة', unit_cost: 7.8, reorder_level: 500, opening: 8500, supplier: 4 },
  { code: 'MAT-TAPE', name_ar: 'شرائط لاصقة', name_en: 'Packing tape', unit: 'لفة', unit_cost: 9.5, reorder_level: 200, opening: 2400, supplier: 4 },
  { code: 'MAT-OIL', name_ar: 'زيت هيدروليك', name_en: 'Hydraulic oil', unit: 'لتر', unit_cost: 58, reorder_level: 120, opening: 700, supplier: 3 },
  { code: 'MAT-SIL', name_ar: 'قوالب سيليكون', name_en: 'Silicone moulds', unit: 'قطعة', unit_cost: 640, reorder_level: 8, opening: 40, supplier: 3 },
]

const PRODUCTS = [
  { code: 'PRD-CHR-A', name_ar: 'كرسي بلاستيك موديل A', name_en: 'Plastic chair model A', category: 'أثاث بلاستيك', unit: 'قطعة', sale_price: 165, reorder_level: 120, bom: [['MAT-HDPE', 3.2, 2], ['MAT-MB-B', 0.06, 1], ['MAT-SCR8', 8, 0], ['MAT-CRT-L', 0.12, 0]] },
  { code: 'PRD-CHR-B', name_ar: 'كرسي بلاستيك موديل B', name_en: 'Plastic chair model B', category: 'أثاث بلاستيك', unit: 'قطعة', sale_price: 210, reorder_level: 80, bom: [['MAT-PP', 3.8, 2], ['MAT-MB-R', 0.05, 1], ['MAT-SCR8', 10, 0], ['MAT-CRT-L', 0.12, 0]] },
  { code: 'PRD-TBL-80', name_ar: 'طاولة بلاستيك 80 سم', name_en: 'Plastic table 80cm', category: 'أثاث بلاستيك', unit: 'قطعة', sale_price: 285, reorder_level: 40, bom: [['MAT-PP', 4.6, 2], ['MAT-STL2', 0.25, 0], ['MAT-SCR8', 16, 0], ['MAT-CRT-L', 0.15, 0]] },
  { code: 'PRD-BKT-10', name_ar: 'سطل 10 لتر', name_en: 'Bucket 10L', category: 'مستلزمات منزلية', unit: 'قطعة', sale_price: 48, reorder_level: 300, bom: [['MAT-PP', 0.85, 3], ['MAT-MB-B', 0.02, 1], ['MAT-CRT-S', 0.1, 0]] },
  { code: 'PRD-BOX-20', name_ar: 'صندوق تخزين 20 لتر', name_en: 'Storage box 20L', category: 'مستلزمات منزلية', unit: 'قطعة', sale_price: 96, reorder_level: 200, bom: [['MAT-PP', 1.6, 3], ['MAT-MB-R', 0.03, 1], ['MAT-CRT-S', 0.1, 0]] },
  { code: 'PRD-BOX-40', name_ar: 'صندوق تخزين 40 لتر', name_en: 'Storage box 40L', category: 'مستلزمات منزلية', unit: 'قطعة', sale_price: 158, reorder_level: 150, bom: [['MAT-PP', 2.9, 3], ['MAT-MB-B', 0.04, 1], ['MAT-CRT-L', 0.12, 0]] },
  { code: 'PRD-PVC-2', name_ar: 'أنبوب PVC 2 بوصة', name_en: 'PVC pipe 2"', category: 'مواسير', unit: 'متر', sale_price: 34, reorder_level: 600, bom: [['MAT-PVC', 0.92, 4], ['MAT-CACO3', 0.18, 2], ['MAT-DYE-K', 0.012, 1]] },
  { code: 'PRD-HOSE-12', name_ar: 'خرطوم ري 1/2 بوصة', name_en: 'Irrigation hose 1/2"', category: 'مواسير', unit: 'متر', sale_price: 12.5, reorder_level: 800, bom: [['MAT-PVC', 0.31, 4], ['MAT-DYE-K', 0.006, 1], ['MAT-TAPE', 0.01, 0]] },
  { code: 'PRD-CRT-01', name_ar: 'عربة يدوية', name_en: 'Hand trolley', category: 'معدات', unit: 'قطعة', sale_price: 640, reorder_level: 30, bom: [['MAT-STL2', 1.4, 2], ['MAT-SCR8', 24, 0], ['MAT-MB-B', 0.08, 1], ['MAT-CRT-L', 0.2, 0]] },
  { code: 'PRD-HNG-12', name_ar: 'علاقة ملابس (دستة)', name_en: 'Clothes hangers (dozen)', category: 'مستلزمات منزلية', unit: 'دستة', sale_price: 27, reorder_level: 250, bom: [['MAT-PP', 0.42, 3], ['MAT-CRT-S', 0.05, 0]] },
]

const MACHINES = [
  { code: 'INJ-01', name_ar: 'ماكينة حقن 1', name_en: 'Injection press 1', line_name: 'خط الحقن', status: 'running', capacity_per_hour: 120, purchased_at: '2021-03-14' },
  { code: 'INJ-02', name_ar: 'ماكينة حقن 2', name_en: 'Injection press 2', line_name: 'خط الحقن', status: 'running', capacity_per_hour: 95, purchased_at: '2022-07-02' },
  { code: 'EXT-01', name_ar: 'خط بثق الأنابيب', name_en: 'Pipe extrusion line', line_name: 'خط البثق', status: 'running', capacity_per_hour: 220, purchased_at: '2020-11-20' },
  { code: 'CRS-01', name_ar: 'ماكينة تكسير وإعادة تدوير', name_en: 'Crusher / recycler', line_name: 'المعالجة', status: 'idle', capacity_per_hour: 400, purchased_at: '2019-05-08' },
  { code: 'PKG-01', name_ar: 'خط التغليف', name_en: 'Packaging line', line_name: 'خط التغليف', status: 'running', capacity_per_hour: 600, purchased_at: '2023-01-19' },
  { code: 'LAM-01', name_ar: 'ماكينة لحام أكياس', name_en: 'Bag sealer', line_name: 'خط التغليف', status: 'maintenance', capacity_per_hour: 300, purchased_at: '2022-09-11' },
]

const WORKERS = [
  { code: 'EMP-01', name: 'محمد سعيد', role: 'مشرف إنتاج', department: 'الإنتاج', phone: '0100 771 2244', daily_wage: 420, hired_at: '2019-02-11' },
  { code: 'EMP-02', name: 'أحمد فتحي', role: 'عامل حقن', department: 'الإنتاج', phone: '0111 908 5521', daily_wage: 260, hired_at: '2021-06-01' },
  { code: 'EMP-03', name: 'حسام الدين عمر', role: 'عامل حقن', department: 'الإنتاج', phone: '0122 445 8890', daily_wage: 250, hired_at: '2021-09-14' },
  { code: 'EMP-04', name: 'عمرو خالد', role: 'فني بثق', department: 'الإنتاج', phone: '0106 334 7712', daily_wage: 300, hired_at: '2020-04-22' },
  { code: 'EMP-05', name: 'سيد إبراهيم', role: 'فني صيانة', department: 'الصيانة', phone: '0114 220 9931', daily_wage: 340, hired_at: '2018-08-05' },
  { code: 'EMP-06', name: 'كريم منصور', role: 'فني صيانة', department: 'الصيانة', phone: '0128 771 6650', daily_wage: 320, hired_at: '2022-02-17' },
  { code: 'EMP-07', name: 'ياسر عبد الله', role: 'مسؤول جودة', department: 'الجودة', phone: '0101 559 3324', daily_wage: 380, hired_at: '2020-01-09' },
  { code: 'EMP-08', name: 'نادية حسن', role: 'مسؤول جودة', department: 'الجودة', phone: '0115 660 4412', daily_wage: 360, hired_at: '2023-03-27' },
  { code: 'EMP-09', name: 'رامي صلاح', role: 'عامل تغليف', department: 'التغليف', phone: '0109 220 7743', daily_wage: 230, hired_at: '2022-10-03' },
  { code: 'EMP-10', name: 'طارق سمير', role: 'عامل تغليف', department: 'التغليف', phone: '0127 881 4430', daily_wage: 230, hired_at: '2023-06-12' },
  { code: 'EMP-11', name: 'إسلام رفعت', role: 'أمين مخزن', department: 'المخازن', phone: '0100 118 9987', daily_wage: 280, hired_at: '2021-11-30' },
  { code: 'EMP-12', name: 'وليد جابر', role: 'عامل مخزن', department: 'المخازن', phone: '0112 663 2278', daily_wage: 220, hired_at: '2023-09-05' },
  { code: 'EMP-13', name: 'سامح رمضان', role: 'عامل حقن', department: 'الإنتاج', phone: '0120 447 6612', daily_wage: 245, hired_at: '2024-01-15' },
  { code: 'EMP-14', name: 'هاني شوقي', role: 'مشرف وردية', department: 'الإنتاج', phone: '0108 992 3356', daily_wage: 400, hired_at: '2019-07-21' },
]

const SHIFTS = [
  { name_ar: 'الوردية الصباحية', name_en: 'Morning shift', start_time: '08:00', end_time: '16:00' },
  { name_ar: 'الوردية المسائية', name_en: 'Evening shift', start_time: '16:00', end_time: '00:00' },
  { name_ar: 'الوردية الليلية', name_en: 'Night shift', start_time: '00:00', end_time: '08:00' },
]

function seedDemo(db, api) {
  const rand = lcg(20261212)
  const pick = (arr) => arr[Math.floor(rand() * arr.length)]

  const supplierIds = SUPPLIERS.map((s) => api.handle('suppliers.save', s).id)

  const materialIds = {}
  for (const m of MATERIALS) {
    const { supplier, opening, ...rest } = m
    const res = api.handle('materials.save', {
      ...rest,
      supplier_id: supplierIds[supplier - 1],
      opening_stock: opening,
    })
    materialIds[m.code] = res.id
  }

  const productIds = {}
  for (const p of PRODUCTS) {
    const { bom, ...rest } = p
    const res = api.handle('products.save', { ...rest, opening_stock: 0 })
    productIds[p.code] = res.id
    api.handle('products.bom', {
      productId: res.id,
      rows: bom.map(([code, qty, waste]) => ({ materialId: materialIds[code], qtyPerUnit: qty, wastePct: waste })),
    })
  }

  const machineIds = MACHINES.map((m) => api.handle('machines.save', m).id)
  const workerIds = WORKERS.map((w) => api.handle('workers.save', w).id)
  const shiftIds = SHIFTS.map((s) => api.handle('shifts.save', s).id)

  // Raw material receipts over the last 30 days
  for (let i = 5; i >= 0; i -= 1) {
    const d = daysAgo(i * 5, 10)
    const lines = []
    const n = 2 + Math.floor(rand() * 3)
    const used = new Set()
    for (let k = 0; k < n; k += 1) {
      const m = pick(MATERIALS)
      if (used.has(m.code)) continue
      used.add(m.code)
      lines.push({
        materialId: materialIds[m.code],
        qty: Math.round(300 + rand() * 1400),
        unitCost: Math.round(m.unit_cost * (0.94 + rand() * 0.12) * 100) / 100,
      })
    }
    if (lines.length)
      api.handle('materials.receive', {
        supplierId: supplierIds[Math.floor(rand() * supplierIds.length)],
        receivedAt: dayStr(d),
        notes: 'توريد دوري',
        items: lines,
      })
  }

  // Receipts moved raw material costs, so reprice every recipe against them.
  api.handle('products.recalcCosts')



  // Production orders: 46 finished over 45 days + open ones
  const productCodes = Object.keys(productIds)
  for (let i = 45; i >= 1; i -= 1) {
    const perDay = 1 + (rand() < 0.55 ? 1 : 0)
    for (let k = 0; k < perDay; k += 1) {
      const code = pick(productCodes)
      const planned = Math.round(60 + rand() * 340)
      const created = daysAgo(i, 8)
      const createdIso = iso(created)
      const machineIdx = Math.floor(rand() * machineIds.length)
      const supIdx = Math.floor(rand() * workerIds.length)
      const created0 = api.handle('orders.create', {
        productId: productIds[code],
        qtyPlanned: planned,
        machineId: machineIds[machineIdx],
        supervisorId: workerIds[supIdx],
        priority: rand() < 0.2 ? 'high' : 'normal',
        dueAt: dayStr(daysAgo(i - 2, 17)),
        notes: rand() < 0.15 ? 'دفعة تصدير' : null,
      })
      db.prepare('UPDATE production_orders SET created_at = ?, started_at = ? WHERE id = ?').run(
        createdIso,
        iso(new Date(created.getTime() + 40 * 60000)),
        created0.id
      )
      const produced = Math.round(planned * (0.9 + rand() * 0.12))
      const scrapped = Math.round(planned * (rand() * 0.03))
      api.handle('orders.complete', {
        id: created0.id,
        produced,
        scrapped,
        finishedAt: iso(new Date(created.getTime() + (5 + rand() * 6) * 3600000)),
        force: true,
      })
    }
  }

  // A short shift that finished today, so "output today" is not zero.
  const todayPlan = [
    { code: 'PRD-BKT-10', qty: 240, produced: 236, hoursAgo: 5 },
    { code: 'PRD-PVC-2', qty: 600, produced: 585, hoursAgo: 2 },
  ]
  for (const o of todayPlan) {
    const res = api.handle('orders.create', {
      productId: productIds[o.code],
      qtyPlanned: o.qty,
      machineId: machineIds[2],
      supervisorId: workerIds[13],
      priority: 'normal',
      dueAt: dayStr(daysAgo(0, 17)),
      startNow: true,
    })
    const started = new Date(Date.now() - (o.hoursAgo + 4) * 3600000)
    const finished = new Date(Date.now() - o.hoursAgo * 3600000)
    db.prepare('UPDATE production_orders SET created_at = ?, started_at = ? WHERE id = ?').run(iso(started), iso(started), res.id)
    api.handle('orders.complete', {
      id: res.id,
      produced: o.produced,
      scrapped: o.qty - o.produced,
      finishedAt: iso(finished),
      force: true,
    })
  }

  // Open orders: running + draft
  const openPlan = [
    { code: 'PRD-CHR-A', qty: 420, status: 'running', due: 0, machine: 0, prio: 'high' },
    { code: 'PRD-BOX-20', qty: 300, status: 'running', due: 1, machine: 1, prio: 'normal' },
    { code: 'PRD-PVC-2', qty: 1800, status: 'running', due: 2, machine: 2, prio: 'normal' },
    { code: 'PRD-BKT-10', qty: 900, status: 'running', due: 3, machine: 0, prio: 'low' },
    { code: 'PRD-CRT-01', qty: 60, status: 'draft', due: 4, machine: 1, prio: 'high' },
    { code: 'PRD-HNG-12', qty: 240, status: 'draft', due: 6, machine: 3, prio: 'normal' },
    { code: 'PRD-TBL-80', qty: 40, status: 'draft', due: -1, machine: 2, prio: 'high' },
  ]
  for (const o of openPlan) {
    const res = api.handle('orders.create', {
      productId: productIds[o.code],
      qtyPlanned: o.qty,
      machineId: machineIds[o.machine],
      supervisorId: workerIds[0],
      priority: o.prio,
      dueAt: dayStr(daysAgo(-o.due, 17)),
      startNow: o.status === 'running',
      notes: o.status === 'running' ? 'شغّال على الماكينة' : null,
    })
    if (o.status === 'running') {
      db.prepare('UPDATE production_orders SET created_at = ?, started_at = ? WHERE id = ?').run(
        iso(daysAgo(1, 9)),
        iso(daysAgo(1, 10)),
        res.id
      )
    }
  }

  // Maintenance history + schedules
  const maintPlan = [
    [0, 'preventive', 38, 0, 'صيانة دورية كل 500 ساعة', 45],
    [0, 'corrective', 12, 210, 'تغيير سير النقل', 60],
    [1, 'preventive', 26, 0, 'تشحيم وفحص هيدروليك', 30],
    [2, 'corrective', 20, 340, 'تسريب في رأس البثق', 25],
    [2, 'preventive', 5, 0, 'تنظيف خط البثق', 20],
    [3, 'preventive', 30, 0, 'فحص السكاكين', 50],
    [4, 'preventive', 15, 0, 'ضبط ماكينة اللحام', 15],
    [5, 'corrective', 2, 480, 'عطل في وحدة التسخين', 3],
  ]
  for (const [mi, kind, ago, downtime, notes, nextIn] of maintPlan) {
    api.handle('maintenance.save', {
      machineId: machineIds[mi],
      kind,
      performedAt: iso(daysAgo(ago, 11)),
      technician: kind === 'corrective' ? 'سيد إبراهيم' : 'كريم منصور',
      cost: kind === 'corrective' ? Math.round(1200 + rand() * 3400) : Math.round(400 + rand() * 900),
      downtimeMinutes: downtime,
      nextDueAt: dayStr(daysAgo(-nextIn, 9)),
      notes,
    })
  }

  // Attendance for the last 14 days
  const stmt = db.prepare(
    'INSERT INTO attendance (worker_id, day, shift_id, machine_id, status, hours, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  const attTx = db.transaction(() => {
    for (let d = 13; d >= 0; d -= 1) {
      const theDay = dayStr(daysAgo(d))
      for (let i = 0; i < workerIds.length; i += 1) {
        const roll = rand()
        let status = 'present'
        let hours = 8
        let note = null
        if (roll > 0.94) {
          status = 'absent'
          hours = 0
          note = 'إذن بدون أجر'
        } else if (roll > 0.88) {
          status = 'late'
          hours = 7
          note = 'تأخير 45 دقيقة'
        } else if (roll > 0.85) {
          status = 'leave'
          hours = 0
          note = 'إجازة سنوية'
        }
        const shift = i % 3
        const machine = i % 4
        stmt.run(workerIds[i], theDay, shiftIds[shift], machineIds[machine], status, hours, note)
      }
    }
  })
  attTx()

  // A few dispatches of finished goods so product stock is not only production output
  const dispatchTx = db.transaction(() => {
    for (let d = 20; d >= 0; d -= 3) {
      for (const code of productCodes) {
        const pid = productIds[code]
        const stock = api.stockOf('product', pid)
        if (stock < 20) continue
        const qty = Math.round(stock * (0.18 + rand() * 0.22))
        if (qty <= 0) continue
        db.prepare(
          `INSERT INTO stock_moves (item_type, item_id, qty_change, unit_cost, reason, ref_type, ref_code, note, at)
           VALUES ('product', ?, ?, 0, 'dispatch', 'dispatch', ?, 'صرف مبيعات', ?)`
        ).run(pid, -qty, `SO-${1000 + Math.floor(rand() * 900)}`, iso(daysAgo(d, 13)))
      }
    }
  })
  dispatchTx()

  // Top any material that ran down during the demo history back above its
  // reorder point with an opening balance, so no material ends up negative.
  for (const m of MATERIALS) {
    const id = materialIds[m.code]
    const stock = api.stockOf('material', id)
    if (stock < m.reorder_level) {
      const add = Math.ceil(m.reorder_level * 2 - stock)
      db.prepare(
        `INSERT INTO stock_moves (item_type, item_id, qty_change, unit_cost, reason, ref_type, note, at)
         VALUES ('material', ?, ?, ?, 'opening', 'opening', 'رصيد افتتاحي', ?)`
      ).run(id, add, m.unit_cost, iso(daysAgo(58, 9)))
    }
  }

  // Leave three raw materials below their reorder point so the dashboard has
  // something real to warn about.
  for (const code of ['MAT-DYE-K', 'MAT-SIL', 'MAT-STL2']) {
    const id = materialIds[code]
    const stock = api.stockOf('material', id)
    db.prepare('UPDATE materials SET reorder_level = ? WHERE id = ?').run(Math.round(stock * 1.35), id)
  }

  return { products: productIds, materials: materialIds, machines: machineIds, workers: workerIds }
}

// Large dataset for the performance run: written with plain SQL for speed.
function seedBench(db, api, opts = {}) {
  const orders = opts.orders || 20000
  const rand = lcg(7)
  seedDemo(db, api)
  const products = db.prepare('SELECT id FROM products').all().map((r) => r.id)
  const machines = db.prepare('SELECT id FROM machines').all().map((r) => r.id)
  const workers = db.prepare('SELECT id FROM workers').all().map((r) => r.id)
  const materials = db.prepare('SELECT id, unit_cost FROM materials').all()

  const insOrder = db.prepare(
    `INSERT INTO production_orders (code, product_id, qty_planned, qty_produced, qty_scrapped, status, machine_id,
      supervisor_id, priority, started_at, due_at, finished_at, created_at)
     VALUES (?, ?, ?, ?, ?, 'done', ?, ?, 'normal', ?, ?, ?, ?)`
  )
  const insMove = db.prepare(
    `INSERT INTO stock_moves (item_type, item_id, qty_change, unit_cost, reason, ref_type, ref_id, ref_code, at)
     VALUES (?, ?, ?, ?, ?, 'order', ?, ?, ?)`
  )
  const tx = db.transaction(() => {
    for (let i = 0; i < orders; i += 1) {
      const back = Math.floor(rand() * 700)
      const d = daysAgo(back, 8 + Math.floor(rand() * 8))
      const qty = 40 + Math.floor(rand() * 400)
      const produced = Math.round(qty * (0.92 + rand() * 0.08))
      const code = `PO-B${String(i + 1).padStart(6, '0')}`
      const info = insOrder.run(
        code,
        products[Math.floor(rand() * products.length)],
        qty,
        produced,
        Math.round(qty * rand() * 0.02),
        machines[Math.floor(rand() * machines.length)],
        workers[Math.floor(rand() * workers.length)],
        iso(d),
        dayStr(new Date(d.getTime() + 2 * 86400000)),
        iso(new Date(d.getTime() + 6 * 3600000)),
        iso(d)
      )
      const orderId = info.lastInsertRowid
      for (let k = 0; k < 3; k += 1) {
        const m = materials[Math.floor(rand() * materials.length)]
        insMove.run('material', m.id, -(Math.round(20 + rand() * 300)), m.unit_cost, 'issue', orderId, code, iso(d))
      }
      insMove.run('product', products[Math.floor(rand() * products.length)], produced, 60, 'output', orderId, code, iso(d))
    }
  })
  tx()
  return { orders }
}

module.exports = { seedDemo, seedBench }
