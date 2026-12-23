# دليل ربط Vercel (`tazkoraio.com`) مع Hostinger Shared Hosting (PHP + MySQL)

**المعمارية:**
- **الواجهة والتحديثات التلقائية:** تظل على **Vercel** (`https://tazkoraio.com`) مرتبطة بـ GitHub.
- **قاعدة البيانات والـ API:** تعمل على **Hostinger Shared Hosting** عبر دومين فرعي مثل **`https://api.tazkoraio.com`** (مجاناً وبدون استهلاك Firestore).

## 1) تجهيز الدومين الفرعي على Hostinger
1. من **hPanel → Domains → Subdomains** أنشئ **`api.tazkoraio.com`** (مع شهادة SSL مجانية HTTPS).
2. تأكد من توجيه سجل DNS الخاص بـ `api.tazkoraio.com` إلى استضافة Hostinger (مع إبقاء `tazkoraio.com` موجّهاً إلى Vercel كما هو).

## 2) إنشاء قاعدة بيانات MySQL وتجهيز الجدول
1. من **hPanel → Databases → Management** أنشئ قاعدة بيانات MySQL جديدة (سجّل: `db_name` و `db_user` و `db_pass`).
2. افتح **phpMyAdmin** → اضغط **Import** → استورد ملف `hostinger-php/api/schema.sql`.

## 3) رفع ملفات PHP API إلى `api.tazkoraio.com`
1. داخل مجلد جذر الدومين الفرعي (مثلاً `public_html/api/` أو المجلد الذي أنشأه Hostinger لـ `api.tazkoraio.com`):
   - ارفع `hostinger-php/api/index.php`
   - ارفع `hostinger-php/api/.htaccess`
   - ارفع `hostinger-php/.htaccess` داخل مجلد الجذر الخاص بالدومين الفرعي.
2. انسخ `hostinger-php/config.example.php` إلى **`config.php`** وضعه **خارج `public_html/`** (في مجلد الحساب الرئيسي) مع بيانات MySQL الحقيقية و `setup_token` عشوائي طويل (16 حرفاً على الأقل).
3. تأكد أن `allowed_origins` داخل `config.php` يحتوي على:
   - `'https://tazkoraio.com'`
   - `'https://www.tazkoraio.com'`

## 4) نقل الـ 383 مهمة والبيانات مرة واحدة
1. ارفع `backup/data-store.json` إلى مجلد خاص **خارج `public_html/`** باسم: `storage/data-store.json`.
2. ارفع مؤقتاً `hostinger-php/import_from_backup.php` إلى مجلد الدومين الفرعي.
3. افتح الرابط (مع استبدال الرمز):
   `https://api.tazkoraio.com/import_from_backup.php?token=YOUR_SETUP_TOKEN`
4. بعد ظهور `"success": true` و `"tasksCount": 383`، **احذف ملف `import_from_backup.php` وملف `storage/data-store.json` فوراً**.

## 5) التحقق وربط Vercel
1. افتح `https://api.tazkoraio.com/api/health` — تأكد من ظهور:
   `{"status":"ok","engine":"hostinger-php-mysql"}`
2. في **Vercel → Project Settings → Environment Variables** أضف:
   `VITE_API_BASE_URL=https://api.tazkoraio.com`
3. بعد موافقتك على مراجعة الكود، سنربط الواجهة بمتغير `VITE_API_BASE_URL` ونرفع التحديث إلى GitHub ليُحدّث `tazkoraio.com` تلقائياً، ونختبر كل الوظائف قبل إيقاف Firebase.

> **ملاحظات أمان ومراجعة:**
> - جميع استعلامات MySQL تستخدم Prepared Statements (`PDO`).
> - لا ترفع `config.php` أو `data-store.json` إلى GitHub أبداً.
> - يُوصى بإضافة طبقة تحقق بالجلسة (Auth Token) على مسارات الـ API الحساسة قبل إيقاف Firebase نهائياً في بيئة الإنتاج.
