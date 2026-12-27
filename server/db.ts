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
}
