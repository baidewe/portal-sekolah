import mysql from 'mysql2/promise';

let pool: mysql.Pool | null = null;

export function getDbPool(): mysql.Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD ?? '',
      database: process.env.DB_NAME || 'portal_sekolah',
      charset: 'utf8mb4',
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
      queueLimit: 0,
    });
  }
  return pool;
}

export async function initDatabase(): Promise<void> {
  const db = getDbPool();

  await db.query(`
    CREATE TABLE IF NOT EXISTS auth_users (
      uid VARCHAR(191) NOT NULL PRIMARY KEY,
      google_sub VARCHAR(191) NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      username VARCHAR(191) NULL,
      password_hash VARCHAR(255) NULL,
      password_updated_at BIGINT NULL,
      must_change_password TINYINT(1) NOT NULL DEFAULT 0,
      display_name VARCHAR(255) NULL,
      photo_url TEXT NULL,
      created_at BIGINT NOT NULL,
      last_login_at BIGINT NOT NULL,
      INDEX idx_auth_google_sub (google_sub),
      INDEX idx_auth_username (username)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent column upgrade for existing auth_users tables (Hybrid Auth)
  const authExtraCols: [string, string][] = [
    ['username', 'VARCHAR(191) NULL'],
    ['password_hash', 'VARCHAR(255) NULL'],
    ['password_updated_at', 'BIGINT NULL'],
    ['must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ];
  for (const [colName, colDef] of authExtraCols) {
    const [existing] = await db.query<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'auth_users' AND COLUMN_NAME = ?`,
      [colName]
    );
    if (existing.length === 0) {
      await db.query(`ALTER TABLE auth_users ADD COLUMN ${colName} ${colDef}`);
    }
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS app_documents (
      collection_path VARCHAR(191) NOT NULL,
      doc_id VARCHAR(191) NOT NULL,
      tenant_id VARCHAR(191) NULL,
      data LONGTEXT NOT NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (collection_path, doc_id),
      INDEX idx_collection_tenant (collection_path, tenant_id),
      INDEX idx_collection_updated (collection_path, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS tenant_integrations (
      tenant_id VARCHAR(191) NOT NULL PRIMARY KEY,
      ai_provider VARCHAR(50) NOT NULL DEFAULT 'gemini',
      ai_model VARCHAR(100) NOT NULL DEFAULT 'auto',
      gemini_api_key_enc TEXT NULL,
      gemini_key_mask VARCHAR(64) NULL,
      gemini_key_updated_at BIGINT NULL,
      gemini_key_updated_by VARCHAR(255) NULL,
      fonnte_token_enc TEXT NULL,
      fonnte_token_mask VARCHAR(64) NULL,
      fonnte_group_id VARCHAR(191) NULL,
      fonnte_updated_at BIGINT NULL,
      fonnte_updated_by VARCHAR(255) NULL,
      monthly_parent_wa_enabled TINYINT(1) NOT NULL DEFAULT 0,
      monthly_parent_wa_last_month VARCHAR(7) NULL,
      monthly_parent_wa_last_count INT NOT NULL DEFAULT 0,
      portal_base_url VARCHAR(255) NULL,
      updated_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent column upgrade for existing tenant_integrations tables
  const extraCols: [string, string][] = [
    ['monthly_parent_wa_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['monthly_parent_wa_last_month', 'VARCHAR(7) NULL'],
    ['monthly_parent_wa_last_count', 'INT NOT NULL DEFAULT 0'],
    ['portal_base_url', 'VARCHAR(255) NULL'],
  ];
  for (const [colName, colDef] of extraCols) {
    const [existing] = await db.query<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tenant_integrations' AND COLUMN_NAME = ?`,
      [colName]
    );
    if (existing.length === 0) {
      await db.query(`ALTER TABLE tenant_integrations ADD COLUMN ${colName} ${colDef}`);
    }
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS tenant_ai_usage (
      id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      user_uid VARCHAR(191) NOT NULL,
      user_email VARCHAR(255) NULL,
      feature VARCHAR(80) NOT NULL,
      model_used VARCHAR(100) NULL,
      key_source VARCHAR(24) NOT NULL DEFAULT 'school',
      status VARCHAR(20) NOT NULL DEFAULT 'success',
      month_key VARCHAR(7) NOT NULL,
      created_at BIGINT NOT NULL,
      INDEX idx_ai_usage_tenant_month (tenant_id, month_key),
      INDEX idx_ai_usage_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent column upgrade for existing tenant_ai_usage tables (BYOK Tier-2 source tracking)
  const [usageKeySourceCol] = await db.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tenant_ai_usage' AND COLUMN_NAME = 'key_source'`
  );
  if (usageKeySourceCol.length === 0) {
    await db.query(`ALTER TABLE tenant_ai_usage ADD COLUMN key_source VARCHAR(24) NOT NULL DEFAULT 'school'`);
  }

  // BYOK Tier-2: Per-User (Teacher / Staff) Personal Encrypted Gemini API Key Vault
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_ai_integrations (
      tenant_id VARCHAR(191) NOT NULL,
      user_uid VARCHAR(191) NOT NULL,
      user_email VARCHAR(255) NULL,
      ai_provider VARCHAR(50) NOT NULL DEFAULT 'gemini',
      ai_model VARCHAR(100) NOT NULL DEFAULT 'auto',
      gemini_api_key_enc TEXT NULL,
      gemini_key_mask VARCHAR(64) NULL,
      updated_at BIGINT NOT NULL,
      PRIMARY KEY (tenant_id(100), user_uid(100)),
      INDEX idx_user_ai_tenant (tenant_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Phase 1 LMS Core Tables (Additive, Multi-Tenant Isolated, Zero impact on existing tables)
  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_rooms (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      teacher_id VARCHAR(191) NOT NULL,
      teacher_name VARCHAR(255) NULL,
      class_name VARCHAR(120) NOT NULL,
      subject VARCHAR(191) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'active',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_lms_room_scope (tenant_id(100), teacher_id(100), class_name(80), subject(120)),
      INDEX idx_lms_rooms_tenant_class (tenant_id, class_name),
      INDEX idx_lms_rooms_tenant_teacher (tenant_id, teacher_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_materials (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      teacher_id VARCHAR(191) NOT NULL,
      source_type VARCHAR(40) NOT NULL DEFAULT 'link',
      source_ref_id VARCHAR(191) NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      file_url TEXT NULL,
      pertemuan VARCHAR(40) NULL,
      is_published TINYINT(1) NOT NULL DEFAULT 1,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_lms_materials_room (tenant_id, room_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_assignments (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      teacher_id VARCHAR(191) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      assignment_type VARCHAR(32) NOT NULL DEFAULT 'task',
      due_date BIGINT NULL,
      max_score INT NOT NULL DEFAULT 100,
      is_published TINYINT(1) NOT NULL DEFAULT 1,
      synced_assessment_id VARCHAR(191) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_lms_assignments_room (tenant_id, room_id, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_assignment_questions (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      assignment_id VARCHAR(120) NOT NULL,
      order_index INT NOT NULL DEFAULT 0,
      question_type VARCHAR(32) NOT NULL DEFAULT 'multiple_choice',
      prompt TEXT NOT NULL,
      options_json LONGTEXT NULL,
      correct_answer TEXT NULL,
      points INT NOT NULL DEFAULT 10,
      INDEX idx_lms_questions_assignment (tenant_id, assignment_id, order_index)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_submissions (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      assignment_id VARCHAR(120) NOT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      student_id VARCHAR(191) NOT NULL,
      student_name VARCHAR(255) NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'submitted',
      text_response LONGTEXT NULL,
      attachment_url TEXT NULL,
      auto_score DECIMAL(6,2) NOT NULL DEFAULT 0,
      manual_score DECIMAL(6,2) NULL,
      final_score DECIMAL(6,2) NULL,
      max_score DECIMAL(6,2) NOT NULL DEFAULT 100,
      teacher_feedback TEXT NULL,
      submitted_at BIGINT NOT NULL,
      graded_at BIGINT NULL,
      graded_by VARCHAR(191) NULL,
      UNIQUE KEY uq_lms_submission (assignment_id, student_id),
      INDEX idx_lms_submissions_room_student (tenant_id, room_id, student_id),
      INDEX idx_lms_submissions_tenant_student (tenant_id, student_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_submission_answers (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      submission_id VARCHAR(120) NOT NULL,
      question_id VARCHAR(120) NOT NULL,
      answer_text LONGTEXT NULL,
      is_correct TINYINT(1) NULL,
      earned_points DECIMAL(6,2) NOT NULL DEFAULT 0,
      INDEX idx_lms_answers_submission (tenant_id, submission_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_student_progress (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      material_id VARCHAR(120) NOT NULL,
      student_id VARCHAR(191) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'completed',
      progress_percent INT NOT NULL DEFAULT 100,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_lms_progress (material_id, student_id),
      INDEX idx_lms_progress_room_student (tenant_id, room_id, student_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent additive columns for rich LMS tasks (LKS/Screenshot, PjBL Rubric, TP link, Drive submission metadata)
  try {
    await db.query(`ALTER TABLE lms_assignments ADD COLUMN metadata_json LONGTEXT NULL`);
  } catch (err: any) {
    if (err?.code !== 'ER_DUP_FIELDNAME') {
      console.warn('[db] lms_assignments metadata_json check:', err?.message || err);
    }
  }
  try {
    await db.query(`ALTER TABLE lms_submissions ADD COLUMN metadata_json LONGTEXT NULL`);
  } catch (err: any) {
    if (err?.code !== 'ER_DUP_FIELDNAME') {
      console.warn('[db] lms_submissions metadata_json check:', err?.message || err);
    }
  }

  // Phase 2 Interactive Book Engine Tables (Additive, Multi-Tenant Isolated)
  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_books (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      teacher_id VARCHAR(191) NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT NULL,
      pdf_url TEXT NULL,
      page_count INT NOT NULL DEFAULT 1,
      status VARCHAR(32) NOT NULL DEFAULT 'draft',
      version INT NOT NULL DEFAULT 1,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_lms_books_room (tenant_id, room_id, status),
      INDEX idx_lms_books_teacher (tenant_id, teacher_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_book_pages (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      book_id VARCHAR(120) NOT NULL,
      page_number INT NOT NULL,
      width INT NOT NULL DEFAULT 800,
      height INT NOT NULL DEFAULT 1131,
      objects_json LONGTEXT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_lms_book_page (book_id, page_number),
      INDEX idx_lms_book_pages_book (tenant_id, book_id, page_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_book_assets (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      book_id VARCHAR(120) NOT NULL,
      owner_id VARCHAR(191) NOT NULL,
      asset_type VARCHAR(32) NOT NULL,
      file_name VARCHAR(255) NOT NULL,
      file_url TEXT NOT NULL,
      mime_type VARCHAR(120) NOT NULL,
      file_size BIGINT NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      INDEX idx_lms_book_assets_book (tenant_id, book_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent upgrade on lms_books for Alumni & Future Paid Marketplace
  const bookExtraCols: [string, string][] = [
    ['visibility', "VARCHAR(32) NOT NULL DEFAULT 'room_only'"],
    ['price_idr', 'INT NOT NULL DEFAULT 0'],
    ['grant_alumni_access', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ];
  for (const [colName, colDef] of bookExtraCols) {
    const [existing] = await db.query<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lms_books' AND COLUMN_NAME = ?`,
      [colName]
    );
    if (existing.length === 0) {
      await db.query(`ALTER TABLE lms_books ADD COLUMN ${colName} ${colDef}`);
    }
  }

  // Per-User Interactive Book Entitlements (Foundation for Alumni permanent access & future paid marketplace)
  await db.query(`
    CREATE TABLE IF NOT EXISTS lms_book_entitlements (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL,
      book_id VARCHAR(120) NOT NULL,
      user_id VARCHAR(191) NOT NULL,
      grant_type VARCHAR(32) NOT NULL DEFAULT 'class_grant',
      granted_by VARCHAR(191) NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'active',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_lms_book_entitlement (book_id, user_id),
      INDEX idx_lms_entitlements_user (tenant_id, user_id, status),
      INDEX idx_lms_entitlements_book (tenant_id, book_id, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Android Push + In-App Notification Center Tables (FCM HTTP v1 + Quiet Hours + Badge Counter)
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_device_tokens (
      id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_uid VARCHAR(191) NOT NULL,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      fcm_token VARCHAR(512) NOT NULL,
      platform VARCHAR(32) NOT NULL DEFAULT 'android',
      app_version VARCHAR(40) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_device_fcm_token (fcm_token(191)),
      INDEX idx_device_user (user_uid),
      INDEX idx_device_tenant_user (tenant_id, user_uid)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_notifications (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      user_uid VARCHAR(191) NOT NULL,
      category VARCHAR(48) NOT NULL DEFAULT 'system',
      channel_tier VARCHAR(24) NOT NULL DEFAULT 'soft',
      title VARCHAR(255) NOT NULL,
      body TEXT NOT NULL,
      deep_link VARCHAR(255) NULL,
      data_json LONGTEXT NULL,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      read_at BIGINT NULL,
      created_at BIGINT NOT NULL,
      INDEX idx_user_notif_inbox (user_uid, is_read, created_at),
      INDEX idx_user_notif_tenant (tenant_id, user_uid, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_notification_prefs (
      user_uid VARCHAR(191) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      quiet_enabled TINYINT(1) NOT NULL DEFAULT 1,
      quiet_start VARCHAR(5) NOT NULL DEFAULT '21:00',
      quiet_end VARCHAR(5) NOT NULL DEFAULT '06:00',
      sound_enabled TINYINT(1) NOT NULL DEFAULT 1,
      tz_offset_minutes INT NOT NULL DEFAULT 420,
      updated_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Student Discipline Points Ledger (Deterministic Idempotent Logs per Academic Year & Semester)
  await db.query(`
    CREATE TABLE IF NOT EXISTS student_point_logs (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      student_uid VARCHAR(191) NOT NULL,
      student_name VARCHAR(255) NULL,
      class_name VARCHAR(120) NOT NULL DEFAULT '',
      academic_year_id VARCHAR(120) NOT NULL DEFAULT '',
      semester_key VARCHAR(32) NOT NULL DEFAULT 'ganjil',
      month_ym VARCHAR(7) NOT NULL DEFAULT '',
      source_type VARCHAR(40) NOT NULL DEFAULT 'attendance',
      source_ref_id VARCHAR(120) NOT NULL DEFAULT '',
      sub_code VARCHAR(40) NOT NULL DEFAULT '',
      subject VARCHAR(160) NOT NULL DEFAULT '',
      label VARCHAR(255) NOT NULL DEFAULT '',
      note TEXT NULL,
      points INT NOT NULL DEFAULT 0,
      max_possible_points INT NOT NULL DEFAULT 0,
      actor_uid VARCHAR(191) NULL,
      actor_name VARCHAR(255) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_spl_tenant_student (tenant_id, student_uid, created_at),
      INDEX idx_spl_tenant_period (tenant_id, academic_year_id, semester_key),
      INDEX idx_spl_tenant_month (tenant_id, month_ym, class_name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // =========================================================================
  // Phase 1 CBT (Computer-Based Test) Relational Tables (Multi-Tenant Isolated)
  // =========================================================================

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_question_bank (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      item_code VARCHAR(64) NOT NULL,
      version INT NOT NULL DEFAULT 1,
      parent_item_id VARCHAR(120) NULL,
      subject VARCHAR(160) NOT NULL DEFAULT '',
      phase VARCHAR(16) NOT NULL DEFAULT '',
      class_level VARCHAR(32) NOT NULL DEFAULT '',
      tp_id VARCHAR(120) NULL,
      tp_text TEXT NULL,
      question_type VARCHAR(24) NOT NULL DEFAULT 'pg',
      cognitive_level VARCHAR(16) NOT NULL DEFAULT 'MOTS',
      difficulty_level VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
      stimulus_group_id VARCHAR(120) NULL,
      content_json LONGTEXT NOT NULL,
      answer_key_json LONGTEXT NOT NULL,
      default_weight DECIMAL(8,2) NOT NULL DEFAULT 1.00,
      curation_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
      usage_count INT NOT NULL DEFAULT 0,
      last_used_at BIGINT NULL,
      created_by VARCHAR(191) NOT NULL,
      created_by_name VARCHAR(255) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_cbt_qb_tenant_subj (tenant_id, subject, class_level),
      INDEX idx_cbt_qb_tenant_creator (tenant_id, created_by),
      INDEX idx_cbt_qb_code (tenant_id, item_code, version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Safe idempotent migration: add difficulty_level (EASY/MEDIUM/HARD) to existing cbt_question_bank
  const [qbDiffCol] = await db.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cbt_question_bank' AND COLUMN_NAME = 'difficulty_level'`
  );
  if (qbDiffCol.length === 0) {
    await db.query(
      `ALTER TABLE cbt_question_bank ADD COLUMN difficulty_level VARCHAR(16) NOT NULL DEFAULT 'MEDIUM' AFTER cognitive_level`
    );
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_exam_sessions (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      exam_schedule_id VARCHAR(120) NULL,
      title VARCHAR(255) NOT NULL,
      subject VARCHAR(160) NOT NULL DEFAULT '',
      subjects_mapping_json LONGTEXT NULL,
      class_scope VARCHAR(160) NOT NULL DEFAULT '',
      room_id VARCHAR(120) NULL,
      room_name VARCHAR(160) NULL,
      supervisor_uid VARCHAR(191) NULL,
      supervisor_name VARCHAR(255) NULL,
      exam_date VARCHAR(20) NOT NULL DEFAULT '',
      start_time VARCHAR(16) NOT NULL DEFAULT '',
      end_time VARCHAR(16) NOT NULL DEFAULT '',
      duration_minutes INT NOT NULL DEFAULT 90,
      auth_mode VARCHAR(24) NOT NULL DEFAULT 'EXAM_CARD',
      active_token VARCHAR(16) NOT NULL DEFAULT '',
      token_interval_minutes INT NOT NULL DEFAULT 10,
      token_updated_at BIGINT NULL,
      token_expires_at BIGINT NULL,
      package_distribution_mode VARCHAR(32) NOT NULL DEFAULT 'seat_alternate',
      shuffle_questions TINYINT(1) NOT NULL DEFAULT 1,
      shuffle_options TINYINT(1) NOT NULL DEFAULT 1,
      pin_essay_last TINYINT(1) NOT NULL DEFAULT 1,
      require_exambro TINYINT(1) NOT NULL DEFAULT 0,
      show_score_after_submit TINYINT(1) NOT NULL DEFAULT 0,
      min_minutes_before_finish INT NOT NULL DEFAULT 15,
      lock_after_violations INT NOT NULL DEFAULT 1,
      max_total_violations INT NOT NULL DEFAULT 3,
      academic_year VARCHAR(64) NOT NULL DEFAULT '',
      semester VARCHAR(32) NOT NULL DEFAULT '',
      status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
      created_by VARCHAR(191) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_cbt_sess_tenant_status (tenant_id, status, exam_date),
      INDEX idx_cbt_sess_schedule (tenant_id, exam_schedule_id),
      INDEX idx_cbt_sess_supervisor (tenant_id, supervisor_uid)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_exam_packages (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      session_id VARCHAR(120) NOT NULL,
      package_code VARCHAR(16) NOT NULL DEFAULT 'A',
      title VARCHAR(160) NOT NULL DEFAULT 'Paket A',
      subject VARCHAR(160) NOT NULL DEFAULT '',
      target_class VARCHAR(80) NOT NULL DEFAULT '',
      total_weight DECIMAL(8,2) NOT NULL DEFAULT 0.00,
      question_count INT NOT NULL DEFAULT 0,
      equivalence_status VARCHAR(24) NOT NULL DEFAULT 'VALID',
      created_by VARCHAR(191) NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_cbt_pkg_session (tenant_id, session_id, package_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_package_items (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      package_id VARCHAR(120) NOT NULL,
      question_id VARCHAR(120) NOT NULL,
      order_index INT NOT NULL DEFAULT 0,
      weight_override DECIMAL(8,2) NULL,
      created_at BIGINT NOT NULL,
      INDEX idx_cbt_pi_pkg (tenant_id, package_id, order_index),
      INDEX idx_cbt_pi_q (tenant_id, question_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_participant_credentials (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      student_uid VARCHAR(191) NOT NULL,
      student_name VARCHAR(255) NOT NULL,
      nisn VARCHAR(64) NOT NULL DEFAULT '',
      class_name VARCHAR(80) NOT NULL DEFAULT '',
      photo_url MEDIUMTEXT NULL,
      room_id VARCHAR(120) NOT NULL DEFAULT '',
      room_name VARCHAR(160) NOT NULL DEFAULT '',
      seat_number INT NOT NULL DEFAULT 0,
      participant_number VARCHAR(64) NOT NULL,
      exam_password VARCHAR(64) NOT NULL,
      academic_year VARCHAR(64) NOT NULL DEFAULT '',
      semester VARCHAR(32) NOT NULL DEFAULT '',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_cbt_cred_tenant_pnum (tenant_id(100), participant_number),
      INDEX idx_cbt_cred_tenant_student (tenant_id, student_uid),
      INDEX idx_cbt_cred_tenant_room (tenant_id, room_id, seat_number)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_attempts (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      session_id VARCHAR(120) NOT NULL,
      package_id VARCHAR(120) NULL,
      student_uid VARCHAR(191) NOT NULL,
      student_name VARCHAR(255) NOT NULL DEFAULT '',
      class_name VARCHAR(80) NOT NULL DEFAULT '',
      participant_number VARCHAR(64) NOT NULL DEFAULT '',
      auth_method_used VARCHAR(24) NOT NULL DEFAULT 'EXAM_CARD',
      room_id VARCHAR(120) NULL,
      room_name VARCHAR(160) NULL,
      seat_number INT NOT NULL DEFAULT 0,
      device_session_token VARCHAR(128) NULL,
      question_order_json LONGTEXT NULL,
      tab_violations INT NOT NULL DEFAULT 0,
      unlock_count INT NOT NULL DEFAULT 0,
      is_locked TINYINT(1) NOT NULL DEFAULT 0,
      lock_reason VARCHAR(255) NULL,
      extra_minutes INT NOT NULL DEFAULT 0,
      final_score DECIMAL(6,2) NULL,
      answered_count INT NOT NULL DEFAULT 0,
      total_questions INT NOT NULL DEFAULT 0,
      status VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
      started_at BIGINT NOT NULL,
      last_heartbeat_at BIGINT NULL,
      submitted_at BIGINT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_cbt_attempt_session_student (tenant_id(100), session_id(80), student_uid(100)),
      INDEX idx_cbt_attempt_session_status (tenant_id, session_id, status),
      INDEX idx_cbt_attempt_room (tenant_id, session_id, room_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_answers (
      id VARCHAR(160) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      attempt_id VARCHAR(120) NOT NULL,
      question_id VARCHAR(120) NOT NULL,
      answer_json LONGTEXT NULL,
      is_doubtful TINYINT(1) NOT NULL DEFAULT 0,
      is_correct TINYINT(1) NULL,
      points_earned DECIMAL(8,2) NULL,
      graded_by VARCHAR(191) NULL,
      graded_at BIGINT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_cbt_ans_attempt_q (attempt_id(100), question_id(100)),
      INDEX idx_cbt_ans_tenant_attempt (tenant_id, attempt_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_item_analytics (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      question_id VARCHAR(120) NOT NULL,
      session_id VARCHAR(120) NOT NULL,
      attempt_count INT NOT NULL DEFAULT 0,
      difficulty_p DECIMAL(6,4) NULL,
      discrimination_d DECIMAL(6,4) NULL,
      distractor_stats_json LONGTEXT NULL,
      quality_badge VARCHAR(24) NOT NULL DEFAULT 'SIAP_UJI',
      computed_at BIGINT NOT NULL,
      INDEX idx_cbt_ia_q (tenant_id, question_id),
      INDEX idx_cbt_ia_sess (tenant_id, session_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS cbt_delegations (
      id VARCHAR(120) NOT NULL PRIMARY KEY,
      tenant_id VARCHAR(191) NOT NULL DEFAULT 'default',
      user_uid VARCHAR(191) NOT NULL,
      user_name VARCHAR(255) NOT NULL DEFAULT '',
      user_email VARCHAR(255) NOT NULL DEFAULT '',
      base_role VARCHAR(40) NOT NULL DEFAULT '',
      delegation_level VARCHAR(24) NOT NULL DEFAULT 'OPERATOR',
      note VARCHAR(255) NULL,
      expires_at BIGINT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      granted_by_uid VARCHAR(191) NOT NULL,
      granted_by_name VARCHAR(255) NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      UNIQUE KEY uq_cbt_del_tenant_user (tenant_id(100), user_uid(100)),
      INDEX idx_cbt_del_tenant_active (tenant_id, is_active, expires_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
