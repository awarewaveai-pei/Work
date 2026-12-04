# Backup health report

- Generated: 2026-12-04 14:21:13
- Overall: **WARN**

## lobster (ex-SG) (145.239.195.47)
- Cron file: /etc/cron.d/lobster-backup => **present**
- Cron schedule (non-comment lines): SHELL=/bin/bash|PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin|0 2 * * * root /root/lobster-phase1/scripts/cron-run.sh lobster_backup '/root/lobster-phase1/scripts/backup-phase1.sh >> /var/log/lobster-backup.log 2>&1'|30 2 * * * root /root/lobster-phase1/scripts/cron-run.sh lobster_backup_verify '/root/lobster-phase1/scripts/verify-backup.sh >> /var/log/lobster-backup.log 2>&1'
- Retention days (RETENTION_DAYS): 7 (source: static)
- Backup dir size: 11G
- Latest backup file time: 2026-12-04 02:00:33
- Oldest backup file time: 2026-11-26 02:00:29
- Backup age: 0d
- Verify result: PASSED (2026-12-04T02:30:05Z)

## stack (ex-EU) (145.239.195.47)
- Cron file: /etc/cron.d/ks-stack-backup => **present**
- Cron schedule (non-comment lines): SHELL=/bin/bash|PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin|30 2 * * * root /root/lobster-phase1/scripts/cron-run.sh stack_backup 'BACKUP_DIR=/root/backups-stack /root/scripts/backup-eu-stack.sh >> /var/log/eu-backup.log 2>&1'|0 3 * * * root /root/lobster-phase1/scripts/cron-run.sh stack_backup_verify 'BACKUP_DIR=/root/backups-stack /root/scripts/verify-backup-eu.sh >> /var/log/eu-backup.log 2>&1'|17 2 * * * root /root/lobster-phase1/scripts/cron-run.sh cognitive_db_backup 'COGNITIVE_DB_PASSWORD_FILE=/root/cognitive-db-password COGNITIVE_DB_BACKUP_DIR=/root/backups/cognitive-db COGNITIVE_DB_BACKUP_KEEP_DAYS=7 /opt/cognitive-os/Projects/internal/cognitive-engineering-os/ops/cognitive-db/backup-cognitive-db.sh >>/var/log/cognitive-db-backup.log 2>&1'
- Retention days (RETENTION_DAYS): 7 (source: static)
- Backup dir size: 14G
- Latest backup file time: 2026-12-04 02:34:57
- Oldest backup file time: 2026-11-27 02:34:55
- Backup age: 0d
- Verify result: PASSED (2026-12-04T03:00:44Z)

## ks-aw-01 (145.239.195.47)
- Cron file: /etc/cron.d/ks-aw-01-backup => **present**
- Cron schedule (non-comment lines): SHELL=/bin/bash|PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin|15 2 * * * root /root/lobster-phase1/scripts/cron-run.sh ks_aw_01_backup '/root/scripts/backup-ks-aw-01.sh >> /var/log/ks-aw-01-backup.log 2>&1'|45 2 * * * root /root/lobster-phase1/scripts/cron-run.sh ks_aw_01_backup_verify '/root/scripts/verify-backup-ks-aw-01.sh >> /var/log/ks-aw-01-backup.log 2>&1'
- Retention days (RETENTION_DAYS): 7 (source: static)
- Backup dir size: 10G
- Latest backup file time: 2026-12-04 02:19:30
- Oldest backup file time: 2026-11-26 02:18:45
- Backup age: 0d
- Verify result: PASSED (2026-12-04T02:45:29Z)

## Coverage (backup-inventory.json)
- **WARN**: overall FAIL
  - FAIL inventory: not in backup-inventory.json: aw-image-probe:/data/inbox; not in backup-inventory.json: lobster-remotion-service:/app/data; not in backup-inventory.json: lobster-video-whisper:/models
  - FAIL lobster-wordpress-db: not in R2: sg-stack/2026-12-04/wordpress-db.sql.gz
  - FAIL lobster-wordpress: not in R2: sg-stack/2026-12-04/wp-html.tgz
  - FAIL video-workbench: not in R2: sg-stack/2026-12-04/video-workbench-data.tgz.parts.json
  - FAIL restore-drill: trigger-db: expected table trigger public."TaskSchedule" missing or empty in the dump; lobster-wordpress-db: newest R2 snapshot sg-stack/2026-11-29 is 28h old

