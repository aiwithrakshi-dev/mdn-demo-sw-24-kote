-- Kote resources · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
-- mydesignnexus
-- Additive migration. Existing Kote tables and customer data are preserved.

ALTER TABLE `kote_password_tokens` ADD COLUMN IF NOT EXISTS `invite_role` varchar(20) NULL;
ALTER TABLE `kote_password_tokens` ADD COLUMN IF NOT EXISTS `invite_client_id` int NULL;
ALTER TABLE `kote_share_links` ADD COLUMN IF NOT EXISTS `password_hash` varchar(255) NULL;

CREATE TABLE IF NOT EXISTS `kote_workspace_settings` (
  `workspace_id` int NOT NULL,
  `retention_days` int NOT NULL DEFAULT 90,
  `notifications` json NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`workspace_id`)
);

CREATE TABLE IF NOT EXISTS `kote_badges` (
  `id` int AUTO_INCREMENT NOT NULL,
  `workspace_id` int NOT NULL,
  `app_id` int NOT NULL,
  `slug` varchar(120) NOT NULL,
  `state` varchar(24) NOT NULL DEFAULT 'unknown',
  `last_rendered_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `kote_badge_app_uq` (`app_id`),
  UNIQUE KEY `kote_badge_slug_uq` (`slug`),
  KEY `kote_badges_workspace_idx` (`workspace_id`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_platform_fingerprints` (
  `id` int AUTO_INCREMENT NOT NULL,
  `platform` varchar(40) NOT NULL,
  `host_suffixes` json NOT NULL,
  `bundle_markers` json NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `kote_platform_fingerprint_uq` (`platform`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_vuln_data` (
  `id` int AUTO_INCREMENT NOT NULL,
  `library` varchar(160) NOT NULL,
  `ranges` varchar(512) NOT NULL,
  `advisory_id` varchar(160) NOT NULL,
  `severity` varchar(20) NOT NULL,
  `source` varchar(512) NOT NULL,
  `fetched_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `kote_vuln_uq` (`library`,`advisory_id`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_abuse_reports` (
  `id` int AUTO_INCREMENT NOT NULL,
  `origin` varchar(2048) NOT NULL,
  `reporter_email` varchar(320) NULL,
  `reason` varchar(120) NOT NULL,
  `details` text NULL,
  `status` varchar(30) NOT NULL DEFAULT 'open',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_outbox` (
  `id` int AUTO_INCREMENT NOT NULL,
  `workspace_id` int NULL,
  `user_id` int NULL,
  `kind` varchar(40) NOT NULL,
  `recipient` varchar(320) NOT NULL,
  `payload` json NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'queued',
  `sent_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `kote_outbox_status_idx` (`status`,`created_at`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_job_runs` (
  `id` int AUTO_INCREMENT NOT NULL,
  `job_id` int NULL,
  `workspace_id` int NULL,
  `kind` varchar(40) NOT NULL,
  `status` varchar(20) NOT NULL,
  `started_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `finished_at` timestamp NULL,
  `duration_ms` int NULL,
  `error` text NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_videos` (
  `id` int AUTO_INCREMENT NOT NULL,
  `kind` varchar(40) NOT NULL,
  `chapter` varchar(120) NULL,
  `file_path` varchar(2048) NULL,
  `captions` varchar(2048) NULL,
  `chapters` json NULL,
  `poster` varchar(2048) NULL,
  `duration_s` decimal(10,3) NOT NULL DEFAULT 0,
  `app_version` varchar(80) NULL,
  `sync_passed` boolean NOT NULL DEFAULT false,
  `metadata` json NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `kote_videos_kind_uq` (`kind`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_test_accounts` (
  `id` int AUTO_INCREMENT NOT NULL,
  `workspace_id` int NOT NULL,
  `app_id` int NOT NULL,
  `label` varchar(120) NOT NULL,
  `username` varchar(320) NOT NULL,
  `password_ciphertext` varbinary(1024) NOT NULL,
  `password_iv` varbinary(12) NOT NULL,
  `password_auth_tag` varbinary(16) NOT NULL,
  `delete_after` timestamp NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `kote_test_accounts_app_idx` (`workspace_id`,`app_id`),
  PRIMARY KEY (`id`)
);

CREATE TABLE IF NOT EXISTS `kote_policy_exports` (
  `id` int AUTO_INCREMENT NOT NULL,
  `workspace_id` int NOT NULL,
  `app_id` int NOT NULL,
  `uploaded_by` int NOT NULL,
  `policy_ciphertext` mediumblob NOT NULL,
  `policy_iv` varbinary(12) NOT NULL,
  `policy_auth_tag` varbinary(16) NOT NULL,
  `delete_after` timestamp NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `kote_policy_exports_app_idx` (`workspace_id`,`app_id`),
  PRIMARY KEY (`id`)
);
