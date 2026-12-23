<?php
// انسخ هذا الملف إلى config.php وضع بيانات قاعدة بيانات MySQL من لوحة Hostinger hPanel.
// يفضّل وضع config.php خارج مجلد public_html (أو داخل مجلد api المحمي بـ .htaccess).
// لا ترفع config.php الحقيقي إلى GitHub أبداً.

return [
    'db_host' => 'localhost',
    'db_name' => 'YOUR_HOSTINGER_DB_NAME',
    'db_user' => 'YOUR_HOSTINGER_DB_USER',
    'db_pass' => 'YOUR_HOSTINGER_DB_PASSWORD',
    'db_charset' => 'utf8mb4',

    // الدومين المسموح له بالوصول إلى الـ API
    'allowed_origins' => [
        'https://tazkoraio.com',
        'https://www.tazkoraio.com',
    ],

    // رمز عشوائي طويل يُستخدم مرة واحدة فقط لتشغيل import_from_backup.php عبر المتصفح (ثم احذف الملف)
    'setup_token' => 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET',

    // مجلد حفظ ملفات الشات (يفضّل أن يكون خارج public_html بجانب config.php)
    'uploads_dir' => __DIR__ . '/storage/chat-uploads',
];
