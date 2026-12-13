'use strict'
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { openDatabase } = require('./db')
const { createApi } = require('./api')
const { seedDemo, seedBench } = require('./seed')
const { readBackup, restoreInto } = require('./backup')

const arg = (name) => process.argv.includes(`--${name}`)
const isShots = arg('shots')
const isTest = arg('test')
const isBench = arg('bench')

if (process.env.SAYR_USER_DATA) app.setPath('userData', process.env.SAYR_USER_DATA)
else if (isShots) app.setPath('userData', path.join(app.getPath('temp'), 'sayr-shots'))
else if (isTest) app.setPath('userData', path.join(app.getPath('temp'), 'sayr-test'))
else if (isBench) app.setPath('userData', path.join(app.getPath('temp'), 'sayr-bench'))

app.disableHardwareAcceleration()
app.commandLine.appendSwitch('lang', 'ar')
app.setAppUserModelId('com.instinct.sayr')

const DB_FILE = () => path.join(app.getPath('userData'), 'sayr.db')

let mainWindow = null
let db = null
let api = null

function openDb() {
  db = openDatabase(DB_FILE())
  api = createApi(db)
  return db
}

function reopenDb() {
  try {
    db.close()
  } catch {
    /* ignore */
  }
  openDb()
}

function countProducts() {
  try {
    return db.prepare('SELECT COUNT(*) AS n FROM products').get().n
  } catch {
    return 0
  }
}

function ok(data) {
  return { ok: true, data }
}
function fail(err) {
  return {
    ok: false,
    error: { message: err && err.message ? err.message : String(err), code: err && err.code, shortages: err && err.shortages },
  }
}

function registerIpc() {
  ipcMain.handle('rpc', (_event, method, payload) => {
    try {
      return ok(api.handle(method, payload))
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('app:info', () => {
    const s = api.getSettings()
    return {
      version: app.getVersion(),
      dbPath: DB_FILE(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      settings: s,
      counts: {
        products: db.prepare('SELECT COUNT(*) AS n FROM products').get().n,
        materials: db.prepare('SELECT COUNT(*) AS n FROM materials').get().n,
        orders: db.prepare('SELECT COUNT(*) AS n FROM production_orders').get().n,
        workers: db.prepare('SELECT COUNT(*) AS n FROM workers').get().n,
        moves: db.prepare('SELECT COUNT(*) AS n FROM stock_moves').get().n,
      },
      dbBytes: fs.existsSync(DB_FILE()) ? fs.statSync(DB_FILE()).size : 0,
    }
  })

  ipcMain.handle('backup:export', async () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      const res = await dialog.showSaveDialog(mainWindow, {
        title: 'تصدير نسخة احتياطية',
        defaultPath: `sayr-backup-${stamp}.json`,
        filters: [{ name: 'Sayr backup', extensions: ['json'] }],
      })
      if (res.canceled || !res.filePath) return { ok: false, canceled: true }
      const dump = api.handle('backup.dump')
      fs.writeFileSync(res.filePath, JSON.stringify(dump, null, 1), 'utf8')
      return ok({ path: res.filePath, bytes: fs.statSync(res.filePath).size })
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('backup:import', async () => {
    try {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'استيراد نسخة احتياطية',
        properties: ['openFile'],
        filters: [{ name: 'Sayr backup', extensions: ['json'] }],
      })
      if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true }
      const data = readBackup(res.filePaths[0])
      db.close()
      const result = restoreInto(DB_FILE(), data)
      reopenDb()
      return ok({ ...result, file: res.filePaths[0] })
    } catch (err) {
      try {
        reopenDb()
      } catch {
        /* ignore */
      }
      return fail(err)
    }
  })

  ipcMain.handle('csv:export', async (_event, kind, rows) => {
    try {
      if (!Array.isArray(rows) || !rows.length) throw new Error('مفيش بيانات للتصدير')
      const stamp = new Date().toISOString().slice(0, 10)
      const res = await dialog.showSaveDialog(mainWindow, {
        title: 'تصدير CSV',
        defaultPath: `${kind}-${stamp}.csv`,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      })
      if (res.canceled || !res.filePath) return { ok: false, canceled: true }
      const esc = (v) => {
        const s = v == null ? '' : String(v)
        return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
      }
      const body = rows.map((r) => r.map(esc).join(',')).join('\r\n')
      fs.writeFileSync(res.filePath, `\ufeff${body}`, 'utf8')
      return ok({ path: res.filePath, rows: rows.length })
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('report:pdf', async (_event, name) => {
    try {
      const res = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ التقرير PDF',
        defaultPath: `${name || 'sayr-report'}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      })
      if (res.canceled || !res.filePath) return { ok: false, canceled: true }
      const pdf = await mainWindow.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } })
      fs.writeFileSync(res.filePath, pdf)
      return ok({ path: res.filePath, bytes: pdf.length })
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('demo:load', () => {
    try {
      if (countProducts() > 0) return ok({ seeded: false })
      seedDemo(db, api)
      return ok({ seeded: true })
    } catch (err) {
      return fail(err)
    }
  })

  ipcMain.handle('demo:reset', () => {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      db.close()
      if (fs.existsSync(DB_FILE())) fs.renameSync(DB_FILE(), `${DB_FILE()}.before-reset-${stamp}`)
      for (const suf of ['-wal', '-shm']) {
        const p = `${DB_FILE()}${suf}`
        if (fs.existsSync(p)) fs.unlinkSync(p)
      }
      openDb()
      seedDemo(db, api)
      return ok({ seeded: true })
    } catch (err) {
      try {
        reopenDb()
      } catch {
        /* ignore */
      }
      return fail(err)
    }
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#eef1f4',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    title: 'Sayr Factory',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isShots || arg('verbose')) {
    mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
      process.stdout.write(`[renderer:${level}] ${message} (${sourceId}:${line})\n`)
    })
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      process.stdout.write(`renderer gone: ${JSON.stringify(details)}\n`)
    })
  }

  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  return mainWindow
}

// ------------------------------------------------------------------ shots
async function runShots() {
  const dir = process.env.SAYR_SHOTS_DIR || path.join(app.getAppPath(), 'docs', 'screenshots')
  fs.mkdirSync(dir, { recursive: true })
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const js = (code) => mainWindow.webContents.executeJavaScript(code, true)
  const shot = async (name) => {
    const img = await mainWindow.webContents.capturePage()
    fs.writeFileSync(path.join(dir, `${name}.png`), img.toPNG())
    process.stdout.write(`shot ${name}\n`)
  }

  if (!countProducts() && !process.env.SAYR_NO_SEED) seedDemo(db, api)
  mainWindow.setSize(1680, 1050)
  await wait(1500)

  const steps = [
    ['01-dashboard', "window.__sayr.goto('#/dashboard')"],
    ['02-orders', "window.__sayr.goto('#/orders')"],
    ['03-order-detail', 'window.__sayr.openRunningOrder()'],
    ['04-complete-order', 'window.__sayr.completeRunningOrder()'],
    ['05-new-order', 'window.__sayr.openNewOrder()'],
    ['06-products', "window.__sayr.goto('#/products')"],
    ['07-bom', 'window.__sayr.openProductBom()'],
    ['08-materials', "window.__sayr.goto('#/materials')"],
    ['09-receive-materials', 'window.__sayr.openReceiveDialog()'],
    ['10-machines', "window.__sayr.goto('#/machines')"],
    ['11-maintenance', 'window.__sayr.openMaintenanceDialog()'],
    ['12-attendance', "window.__sayr.goto('#/people')"],
    ['13-reports', "window.__sayr.goto('#/reports')"],
    ['14-settings', "window.__sayr.goto('#/settings')"],
    ['15-dashboard-en', "window.__sayr.setLang('en'); window.__sayr.goto('#/dashboard')"],
  ]
  for (const [name, code] of steps) {
    try {
      await js(code)
    } catch (err) {
      process.stdout.write(`step failed ${name}: ${err.message}\n`)
    }
    await wait(900)
    await shot(name)
  }

  // The report page is what gets printed, so render it to PDF once to prove the
  // print stylesheet produces a real document.
  try {
    await js("window.__sayr.setLang('ar'); window.__sayr.goto('#/reports')")
    await wait(1200)
    const pdf = await mainWindow.webContents.printToPDF({ printBackground: true, pageSize: 'A4' })
    fs.writeFileSync(path.join(app.getPath('temp'), 'sayr-report.pdf'), pdf)
    process.stdout.write(`report pdf bytes ${pdf.length}\n`)
  } catch (err) {
    process.stdout.write(`pdf failed: ${err.message}\n`)
  }
  app.quit()
}

// ------------------------------------------------------------------- tests
async function runTests() {
  const { runTests: suite } = require('./test/smoke')
  if (!countProducts()) seedDemo(db, api)
  const results = suite(db, api, { dbFile: DB_FILE(), restoreInto, readBackup })
  let failed = 0
  for (const r of results) {
    if (!r.ok) failed += 1
    process.stdout.write(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  — ${r.detail}` : ''}\n`)
  }
  process.stdout.write(`\n${results.length - failed}/${results.length} passed\n`)
  app.exit(failed ? 1 : 0)
}

// ------------------------------------------------------------------- bench
async function runBench() {
  const t0 = Date.now()
  const { orders } = seedBench(db, api, { orders: 20000 })
  const seedMs = Date.now() - t0
  const time = (fn) => {
    const s = process.hrtime.bigint()
    const out = fn()
    const ms = Number(process.hrtime.bigint() - s) / 1e6
    return { ms: Math.round(ms * 10) / 10, out }
  }
  const counts = {
    orders: db.prepare('SELECT COUNT(*) AS n FROM production_orders').get().n,
    moves: db.prepare('SELECT COUNT(*) AS n FROM stock_moves').get().n,
    products: db.prepare('SELECT COUNT(*) AS n FROM products').get().n,
  }
  const dashboard = time(() => api.handle('dashboard.summary'))
  const firstPage = time(() => api.handle('orders.list', { page: 1, perPage: 20 }))
  const deepPage = time(() => api.handle('orders.list', { page: Math.ceil(counts.orders / 2 / 20), perPage: 20 }))
  const search = time(() => api.handle('orders.list', { q: 'PO-B', page: 1, perPage: 20 }))
  const production = time(() => api.handle('reports.production', {}))
  const materials = time(() => api.handle('reports.materials', {}))
  const moves = time(() => api.handle('moves.list', { itemType: 'material', page: 1, perPage: 40 }))
  const dump = time(() => api.handle('backup.dump'))
  const dumpBytes = JSON.stringify(dump.out).length
  const out = {
    seededOrders: orders,
    seedMs,
    counts,
    timings: {
      dashboard: dashboard.ms,
      ordersFirstPage: firstPage.ms,
      ordersDeepPage: deepPage.ms,
      ordersSearch: search.ms,
      reportProduction: production.ms,
      reportMaterials: materials.ms,
      movesPage: moves.ms,
      backupDump: dump.ms,
    },
    backupMB: Math.round((dumpBytes / 1048576) * 10) / 10,
    dbMB: Math.round((fs.statSync(DB_FILE()).size / 1048576) * 10) / 10,
  }
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
  app.exit(0)
}

// -------------------------------------------------------------------- boot
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(async () => {
  // Test, bench and screenshot runs always start from a clean database.
  if (isTest || isBench || isShots) {
    // Delete only the app's own database files. Wiping the whole userData
    // directory fails on Windows with EBUSY, because Chromium's own lockfile in
    // there is held open by this very process.
    const dir = app.getPath('userData')
    for (const name of ['sayr.db', 'sayr.db-wal', 'sayr.db-shm', 'sayr.db-journal']) {
      try {
        fs.rmSync(path.join(dir, name), { force: true })
      } catch {
        /* a missing or already-gone file is fine */
      }
    }
  }
  openDb()
  registerIpc()

  if (isTest) return runTests()
  if (isBench) return runBench()

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'ملف',
        submenu: [
          { label: 'نسخة احتياطية', click: () => mainWindow.webContents.send('menu:backup') },
          { type: 'separator' },
          { role: 'quit', label: 'خروج' },
        ],
      },
      {
        label: 'عرض',
        submenu: [
          { role: 'reload', label: 'إعادة تحميل' },
          { role: 'toggleDevTools', label: 'أدوات المطور' },
          { type: 'separator' },
          { role: 'resetZoom', label: 'حجم طبيعي' },
          { role: 'zoomIn', label: 'تكبير' },
          { role: 'zoomOut', label: 'تصغير' },
          { role: 'togglefullscreen', label: 'شاشة كاملة' },
        ],
      },
    ])
  )

  createWindow()
  if (isShots) {
    mainWindow.webContents.once('did-finish-load', () => {
      runShots().catch((err) => {
        process.stderr.write(`shots failed: ${err.stack}\n`)
        app.exit(1)
      })
    })
  }
}).catch((err) => {
  // Without this, a throw during boot (a native module that will not load, a
  // locked database, a bad temp path) leaves the process alive with no output,
  // which looks exactly like a hang. Print it and exit non-zero instead.
  process.stderr.write(`startup failed: ${err && err.stack ? err.stack : err}\n`)
  app.exit(1)
})

app.on('window-all-closed', () => {
  if (db) {
    try {
      db.close()
    } catch {
      /* ignore */
    }
  }
  app.quit()
})
