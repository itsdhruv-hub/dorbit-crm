import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const DB_CONFIG = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
};

const DB_NAME = process.env.DB_NAME || 'techno_dorbit_crm';

let pool;

export function getPool() {
  if (!pool) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return pool;
}

export async function initDatabase() {
  const bootstrapConn = await mysql.createConnection(DB_CONFIG);
  try {
    await bootstrapConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await bootstrapConn.end();
  }

  pool = mysql.createPool({
    ...DB_CONFIG,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
  });

  await createTables();
  await ensureMigrations();
  await seedDefaults();
}

async function createTables() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS customer_categories (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      color VARCHAR(20) NOT NULL DEFAULT '#0EA5E9',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS leads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      email VARCHAR(150) DEFAULT '',
      note VARCHAR(255) DEFAULT '',
      status ENUM('New', 'Follow-up', 'Deal Done', 'Closed') NOT NULL DEFAULT 'New',
      follow_up_at DATETIME NULL,
      follow_up_note VARCHAR(255) DEFAULT '',
      converted_customer_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS customers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      email VARCHAR(150) DEFAULT '',
      category_id INT NULL,
      services TEXT NULL,
      lead_id INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_customer_category
        FOREIGN KEY (category_id) REFERENCES customer_categories(id)
        ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS projects (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      customer_id INT NOT NULL,
      stage ENUM('Planning', 'Design', 'Development', 'Review', 'Completed') NOT NULL DEFAULT 'Planning',
      services TEXT NULL,
      total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      advance_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      advance_date DATE NULL,
      advance_note VARCHAR(255) DEFAULT '',
      start_date DATE NULL,
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_project_customer
        FOREIGN KEY (customer_id) REFERENCES customers(id)
        ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS invoices (
      id INT AUTO_INCREMENT PRIMARY KEY,
      invoice_number VARCHAR(50) NOT NULL UNIQUE,
      project_id INT NULL,
      customer_id INT NULL,
      customer_name VARCHAR(150) NOT NULL,
      customer_email VARCHAR(150) DEFAULT '',
      customer_phone VARCHAR(40) DEFAULT '',
      issue_date DATE NOT NULL,
      subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      tax_percent DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
      discount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      advance_paid DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      status ENUM('Paid', 'Pending') NOT NULL DEFAULT 'Paid',
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_invoice_project
        FOREIGN KEY (project_id) REFERENCES projects(id)
        ON DELETE SET NULL,
      CONSTRAINT fk_invoice_customer
        FOREIGN KEY (customer_id) REFERENCES customers(id)
        ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS invoice_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      invoice_id INT NOT NULL,
      description VARCHAR(255) NOT NULL,
      quantity DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
      rate DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      CONSTRAINT fk_item_invoice
        FOREIGN KEY (invoice_id) REFERENCES invoices(id)
        ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS partners (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS wallet_entries (
      id INT AUTO_INCREMENT PRIMARY KEY,
      partner_id INT NOT NULL,
      amount DECIMAL(12, 2) NOT NULL,
      entry_month CHAR(7) NOT NULL,
      entry_date DATE NOT NULL,
      note VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_wallet_partner
        FOREIGN KEY (partner_id) REFERENCES partners(id)
        ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS expenses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      category VARCHAR(100) NOT NULL DEFAULT 'General',
      amount DECIMAL(12, 2) NOT NULL,
      expense_date DATE NOT NULL,
      note VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
  ];

  for (const sql of statements) {
    await pool.query(sql);
  }
}

async function ensureMigrations() {
  const columnAdditions = [
    ['customers', 'services', 'TEXT NULL AFTER category_id'],
    ['projects', 'services', 'TEXT NULL AFTER stage'],
    ['projects', 'total_amount', 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER services'],
    ['projects', 'advance_amount', 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER total_amount'],
    ['projects', 'advance_date', 'DATE NULL AFTER advance_amount'],
    ['projects', 'advance_note', "VARCHAR(255) DEFAULT '' AFTER advance_date"],
    ['invoices', 'advance_paid', 'DECIMAL(12, 2) NOT NULL DEFAULT 0.00 AFTER discount'],
  ];

  for (const [table, column, definition] of columnAdditions) {
    const [[exists]] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [DB_NAME, table, column]
    );
    if (!exists.cnt) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }
}

async function seedDefaults() {
  const [[{ count: catCount }]] = await pool.query(
    'SELECT COUNT(*) AS count FROM customer_categories'
  );
  if (catCount === 0) {
    const defaultCategories = [
      ['Website', '#0EA5E9'],
      ['Software', '#2563EB'],
      ['CRM / ERP System', '#10B981'],
      ['Graphic Design', '#06B6D4'],
      ['Logo & Branding', '#14B8A6'],
      ['Brochure & Print', '#6366F1'],
    ];
    await pool.query(
      'INSERT INTO customer_categories (name, color) VALUES ?',
      [defaultCategories]
    );
  }

  const [[{ count: partnerCount }]] = await pool.query(
    'SELECT COUNT(*) AS count FROM partners'
  );
  if (partnerCount === 0) {
    await pool.query('INSERT INTO partners (name) VALUES ?', [
      [['Dhruv'], ['Dhariya'], ['Bhavesh']],
    ]);
  } else {
    // Update default placeholder partner names to Dhruv, Dhariya, Bhavesh if unchanged
    const [existingPartners] = await pool.query('SELECT id, name FROM partners ORDER BY id ASC');
    const desired = ['Dhruv', 'Dhariya', 'Bhavesh'];
    for (let i = 0; i < Math.min(3, existingPartners.length); i++) {
      if (existingPartners[i].name === `Partner ${i + 1}`) {
        await pool.query('UPDATE partners SET name = ? WHERE id = ?', [
          desired[i],
          existingPartners[i].id,
        ]);
      }
    }
  }
}
