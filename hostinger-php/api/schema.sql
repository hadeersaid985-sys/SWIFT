-- قاعدة بيانات MySQL لتطبيق SWIFTMYND / tazkoraio على Hostinger Shared Hosting
-- استورد هذا الملف مرة واحدة من phpMyAdmin داخل قاعدة البيانات الجديدة.

CREATE TABLE IF NOT EXISTS `crm_store` (
  `store_key` VARCHAR(64) NOT NULL,
  `json_value` LONGTEXT NOT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`store_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
