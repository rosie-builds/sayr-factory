# سَير — نظام إدارة مصنع

برنامج سطح مكتب لإدارة مصنع: أوامر إنتاج، مواد خام، مخزون منتج نهائي، ماكينات وصيانة، عمال وورديات، وتقارير — كل حاجة على جهازك بدون إنترنت.

![لوحة التشغيل](docs/screenshots/01-dashboard.png)

## ليه مختلف

معظم برامج المصانع بتبدأ من فاتورة وبتسيبهالك تحسب. سَير مبني على **قائمة المكونات (BOM)**:

- كل منتج ليه قائمة خامات بكمياتها ونسبة الهالك.
- أمر الإنتاج بيتحسب منه احتياج الخامات قبل ما يبدأ، وبيظهر العجز فورًا.
- عند الإنهاء، الخامات بتتخصم من المخزون والمنتج التام بيتضاف، وتكلفة الوحدة الفعلية بتتسجل في حركة المخزون.
- تكلفة المنتج القياسية بتتحسب من قائمة المكونات وآخر تكلفة شراء للخامات.

## الشاشات

| | |
|---|---|
| **لوحة التشغيل** — إنتاج اليوم، أوامر شغالة، الالتزام بالمواعيد، نسبة الهالك، حالة الماكينات، خامات تحت الحد، صيانة مستحقة، حضور اليوم | ![dashboard](docs/screenshots/01-dashboard.png) |
| **أوامر الإنتاج** — بحث وفلترة بالحالة، تقدّم كل أمر، تاريخ التسليم والتأخير | ![orders](docs/screenshots/02-orders.png) |
| **تفاصيل الأمر** — الخامات المطلوبة والمتاحة والعجز، التكلفة، وحركة المخزون | ![order detail](docs/screenshots/03-order-detail.png) |
| **إنهاء الأمر** — الكمية المنتجة والهالك، وتعديل الخامات المستهلكة فعليًا مع تحذير العجز | ![complete](docs/screenshots/04-complete-order.png) |
| **أمر جديد** — احتياج الخامات بيتحسب لحظيًا قبل الحفظ | ![new order](docs/screenshots/05-new-order.png) |
| **المنتجات** — تكلفة قياسية، سعر بيع، مخزون، حد الطلب | ![products](docs/screenshots/06-products.png) |
| **قائمة المكونات** — كمية كل خامة للوحدة ونسبة الهالك، والتكلفة والهامش بيتحدّثوا وأنت بتعدّل | ![bom](docs/screenshots/07-bom.png) |
| **المواد الخام** — رصيد وتكلفة وقيمة كل خامة وآخر حركة | ![materials](docs/screenshots/08-materials.png) |
| **استلام مواد** — توريد متعدد الأصناف من مورد، بيزوّد الرصيد ويحدّث التكلفة | ![receive](docs/screenshots/09-receive-materials.png) |
| **الآلات** — حالة كل ماكينة، إنتاجها آخر ٧ أيام، توقف آخر ٣٠ يوم، والصيانة القادمة | ![machines](docs/screenshots/10-machines.png) |
| **تسجيل صيانة** — نوع الصيانة، الفني، التكلفة، مدة التوقف، والموعد القادم | ![maintenance](docs/screenshots/11-maintenance.png) |
| **الحضور والورديات** — تسجيل وردية كاملة في دقيقة، ساعات وتأخير وإجازات | ![attendance](docs/screenshots/12-attendance.png) |
| **التقارير** — إنتاج، استهلاك خامات والفرق عن المخطط، توقف وصيانة، حضور — مع تصدير CSV و PDF وطباعة | ![reports](docs/screenshots/13-reports.png) |
| **الإعدادات** — بيانات المصنع، النسخ الاحتياطي، وإعادة حساب تكاليف المنتجات | ![settings](docs/screenshots/14-settings.png) |
| **إنجليزي** — الواجهة كلها بتقلب LTR بالإنجليزي وأسماء المنتجات والخامات بتفضل زي ما هي | ![english](docs/screenshots/15-dashboard-en.png) |

## اللي جوه

- **أوامر إنتاج**: مسودة → شغّال → منتهي/ملغي، أولوية، ماكينة، مشرف، تاريخ تسليم، وتقدّم لحظي.
- **صرف الخامات** حسب قائمة المكونات مع نسبة هالك لكل خامة، وتعديل الاستهلاك الفعلي عند الإنهاء.
- **مخزون مزدوج**: خامات ومنتجات تامة، كل حركة لها سبب (استلام، صرف، إنتاج، هالك، تسوية، رصيد افتتاحي) ومرجع لرقم الأمر.
- **ماكينات وصيانة**: وقائية/إصلاح/فحص، تكلفة، دقائق توقف، موعد الصيانة القادمة، وإنتاج كل ماكينة من حركات الإنتاج.
- **عمال وورديات**: ورديات بأوقاتها، حضور يومي لكل وردية (حاضر/متأخر/غائب/إجازة) بساعات وتوزيع على الماكينات.
- **تقارير**: إنتاج حسب المنتج واليوم، استهلاك الخامات والفرق عن المخطط، توقف وصيانة، حضور — وتصدير CSV/PDF.
- **نسخ احتياطي**: ملف JSON فيه كل الجداول، والاستيراد بيبني قاعدة جديدة ويتحقق منها (فحص تكامل ومفاتيح أجنبية) قبل ما يستبدل بياناتك.
- **طباعة**: صفحة التقارير ليها تنسيق طباعة A4 بترويسة المصنع والفترة والتوقيع، وملف PDF نموذج في `docs/sample-report.pdf`.
- **أول تشغيل**: لو المصنع فاضي، لوحة التشغيل بتعرض كارت بيشرح البرنامج وزرار «تحميل بيانات تجريبية» أو «أضف منتج» بدل شاشة فاضية.
- **بيانات تجريبية**: مصنع بلاستيك كامل (١٠ منتجات، ١٤ خامة، ٦ ماكينات، ١٤ عامل، تاريخ إنتاج ٤٥ يوم) من زرار واحد.

## التقنية

| | |
|---|---|
| الواجهة | React 19 + Vite 7، بدون مكتبات UI خارجية |
| التطبيق | Electron 38، `contextIsolation` مفعّل و`nodeIntegration` مقفول، وكل الاستدعاءات عبر قناة IPC واحدة |
| البيانات | SQLite عبر `better-sqlite3`، WAL، فهارس على الحركات والأوامر، وترحيلات مرقّمة بـ `user_version` |
| الخطوط | El Messiri (عربي) + IBM Plex Mono (أرقام) — مضمّنة داخل البرنامج، تعمل بدون إنترنت |
| الحجم | حزمة الواجهة ٣٤٨ كيلوبايت (٩٨ كيلوبايت مضغوطة) |

مسار قاعدة البيانات على ويندوز: `%APPDATA%\Sayr Factory\sayr.db`.

## التشغيل

```bash
npm install
npm start        # بناء الواجهة ثم تشغيل البرنامج
npm test         # اختبار قاعدة البيانات والشغل الأساسي (١٤ اختبار)
npm run bench    # قياس الأداء على ٢٠ ألف أمر إنتاج
npm run shots    # صور الشاشات في docs/screenshots (يحتاج شاشة أو xvfb)
npm run dist     # مثبّت ويندوز NSIS + نسخة محمولة (على ويندوز)
```

### بناء ويندوز

`.github/workflows/build-windows.yml` بيبني المثبّت على `windows-latest` عند عمل tag بيبدأ بـ `v` (أو يدويًا من Actions)، ويرفع `Sayr-Factory-Setup-1.0.0.exe` و`Sayr-Factory-Portable-1.0.0.exe` كـ artifacts وrelease.

## بنية المشروع

```
electron/
  main.js        نافذة، IPC، حوارات الملفات، PDF، وضع الصور والاختبارات
  preload.js     الجسر الآمن بين الواجهة والنواة
  db.js          المخطط والترحيلات والإعدادات الافتراضية
  api.js         كل منطق المصنع: أوامر، مخزون، تقارير، تكاليف
  seed.js        بيانات تجريبية + بيانات قياس الأداء
  backup.js      تصدير/استيراد مع تحقق قبل الاستبدال
  test/smoke.js  ١٤ اختبار على قاعدة البيانات
src/
  pages/         الشاشات الثمانية
  components/    عناصر الواجهة والرسوم
  i18n.js        كل النصوص عربي/إنجليزي
  styles.css     نظام التصميم (جرافيت + عنبري)
```

## English summary

**Sayr** is an offline-first factory management desktop app (Electron + React + SQLite). It is built around the bill of materials: an order's material requirement is computed and checked before the order starts, completion deducts raw materials and adds finished stock in one transaction, and the standard cost of every product is derived from its recipe and the latest material costs.

Screens: shop-floor dashboard, production orders (draft → running → done), order detail with shortage warnings, completion dialog, products and recipes, raw materials with receipts and adjustments, machines with maintenance history and downtime, workers with shifts and daily attendance, and reports (production, material variance, downtime, attendance) exportable to CSV/PDF.

Bilingual Arabic/English with full RTL/LTR switching, bundled fonts, JSON backup with verified restore, and a 14-test headless suite over the data layer.

---

MIT License.
