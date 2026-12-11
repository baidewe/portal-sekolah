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
      display_name VARCHAR(255) NULL,
      photo_url TEXT NULL,
      created_at BIGINT NOT NULL,
      last_login_at BIGINT NOT NULL,
      INDEX idx_auth_google_sub (google_sub)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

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
      status VARCHAR(20) NOT NULL DEFAULT 'success',
      month_key VARCHAR(7) NOT NULL,
      created_at BIGINT NOT NULL,
      INDEX idx_ai_usage_tenant_month (tenant_id, month_key),
      INDEX idx_ai_usage_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
