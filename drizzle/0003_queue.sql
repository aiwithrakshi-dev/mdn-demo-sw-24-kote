-- Kote durable queue and verification hardening · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
-- Additive migration. Existing jobs, verification tokens, and customer data are preserved.

ALTER TABLE `kote_jobs` ADD COLUMN IF NOT EXISTS `job_key` varchar(255) NULL;
ALTER TABLE `kote_jobs` ADD COLUMN IF NOT EXISTS `max_attempts` int NOT NULL DEFAULT 3;
ALTER TABLE `kote_jobs` ADD COLUMN IF NOT EXISTS `locked_by` varchar(128) NULL;
ALTER TABLE `kote_jobs` ADD COLUMN IF NOT EXISTS `lease_until` timestamp NULL;
ALTER TABLE `kote_jobs` ADD COLUMN IF NOT EXISTS `heartbeat_at` timestamp NULL;

UPDATE `kote_jobs` SET `job_key`=CONCAT('legacy:',`id`) WHERE `job_key` IS NULL OR `job_key`='';
ALTER TABLE `kote_jobs` ADD UNIQUE KEY `kote_jobs_job_key_uq` (`job_key`);
ALTER TABLE `kote_jobs` ADD KEY `kote_jobs_lease_idx` (`status`,`lease_until`);
ALTER TABLE `kote_jobs` ADD KEY `kote_jobs_workspace_idx` (`workspace_id`,`status`,`run_after`);

CREATE TABLE IF NOT EXISTS `kote_job_runs` (
  `id` int AUTO_INCREMENT NOT NULL,
  `job_id` int NULL,
  `workspace_id` int NULL,
  `kind` varchar(40) NOT NULL,
  `status` varchar(20) NOT NULL,
  `attempt` int NULL,
  `worker_id` varchar(128) NULL,
  `metadata` json NULL,
  `started_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `finished_at` timestamp NULL,
  `duration_ms` int NULL,
  `error` text NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `kote_job_runs_job_idx` (`job_id`,`created_at`),
  KEY `kote_job_runs_workspace_idx` (`workspace_id`,`created_at`)
);
ALTER TABLE `kote_job_runs` ADD COLUMN IF NOT EXISTS `attempt` int NULL;
ALTER TABLE `kote_job_runs` ADD COLUMN IF NOT EXISTS `worker_id` varchar(128) NULL;
ALTER TABLE `kote_job_runs` ADD COLUMN IF NOT EXISTS `metadata` json NULL;

ALTER TABLE `kote_verifications` ADD COLUMN IF NOT EXISTS `failed_attempts` int NOT NULL DEFAULT 0;
ALTER TABLE `kote_verifications` ADD COLUMN IF NOT EXISTS `next_check_at` timestamp NULL;
