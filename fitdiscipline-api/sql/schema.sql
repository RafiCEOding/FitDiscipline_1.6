-- FitDiscipline backup-only schema (Laragon dev + produksi)
-- MySQL 8.0 | utf8mb4 | tanpa auth/login, kunci per X-Device-Id (UUID v4 dari Android)
-- Dijalankan via: mysql -u root < schema.sql

CREATE DATABASE IF NOT EXISTS fitdiscipline
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE fitdiscipline;

-- 1 device = 1 HP (UUID v4 dibuat di Android, disimpan di DataStore)
CREATE TABLE IF NOT EXISTS devices (
  device_id  CHAR(36)     NOT NULL PRIMARY KEY,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP  NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Cermin backup dari Room workout_sessions.
-- client_uuid = id unik per sesi dari Android (anti-duplikat saat retry WorkManager).
CREATE TABLE IF NOT EXISTS workout_sessions_backup (
  client_uuid       CHAR(36)     NOT NULL PRIMARY KEY,
  device_id         CHAR(36)     NOT NULL,
  exercise_name     VARCHAR(50)  NOT NULL COMMENT 'ID olahraga dari Exercise Registry klien (mis. PUSH_UP, SIT_UP, SQUAT, PLANK)',
  date              DATE         NOT NULL,
  completed_reps    INT          NOT NULL DEFAULT 0,
  completed_sets    INT          NOT NULL DEFAULT 0,
  duration_seconds  INT          NOT NULL DEFAULT 0,
  is_completed      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_backup_device FOREIGN KEY (device_id)
    REFERENCES devices (device_id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_backup_device_updated (device_id, updated_at),
  INDEX idx_backup_date (date)
) ENGINE=InnoDB;
