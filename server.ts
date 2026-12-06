import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { createServer as createViteServer } from 'vite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'stockledger.db');

let db = new DatabaseSync(DB_PATH);

function initSchemaAndUpgrade(): void {
  const hasCompanies = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='companies'")
    .get() as { name: string } | undefined;

  if (!hasCompanies) {
    // Upgrade legacy v1 database cleanly if it existed
    const hasLegacyUsers = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
      .get() as { name: string } | undefined;

    if (hasLegacyUsers) {
      db.close();
      fs.rmSync(DB_PATH, { force: true });
      db = new DatabaseSync(DB_PATH);
    }
  }

  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('master_admin', 'administrator', 'cashier')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      unit TEXT NOT NULL DEFAULT 'unit',
      cost_price REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 5,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(company_id, sku)
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      invoice_number TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      customer_phone TEXT NOT NULL DEFAULT '',
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL,
      UNIQUE(company_id, invoice_number)
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      reference_number TEXT NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      supplier_name TEXT NOT NULL DEFAULT 'Direct Stock Receipt',
      total_cost REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_by_name TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL,
      UNIQUE(company_id, reference_number)
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_cost REAL NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      movement_type TEXT NOT NULL CHECK(movement_type IN ('sale', 'purchase', 'adjustment', 'initial')),
      quantity_change INTEGER NOT NULL,
      previous_qty INTEGER NOT NULL,
      new_qty INTEGER NOT NULL,
      reference TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);
}

initSchemaAndUpgrade();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

type UserRole = 'master_admin' | 'administrator' | 'cashier';

interface AuthUser {
  id: number;
  companyId: number | null;
  companyName: string | null;
  companyCode: string | null;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  sessionToken?: string;
}

function logActivity(
  companyId: number | null,
  user: { id: number | null; fullName: string; role: string },
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
  createdAt?: string
): void {
  db.prepare(
    `INSERT INTO activity_logs (company_id, user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    companyId,
    user.id,
    user.fullName,
    user.role,
    action,
    entityType,
    String(entityId),
    details,
    createdAt ?? new Date().toISOString()
  );
}

function seedMultiCompanyData(): void {
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (countRow.count > 0) return;

  const now = new Date();
  const daysAgo = (days: number, hour = 10) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };

  db.exec('BEGIN IMMEDIATE;');
  try {
    const insComp = db.prepare(
      `INSERT INTO companies (name, code, email, phone, address, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    const comp1 = Number(
      insComp.run('Apex Retail & Hardware', 'APEX', 'ops@apexretail.local', '+1 (415) 555-0100', '480 Market St, San Francisco, CA', daysAgo(14)).lastInsertRowid
    );
    const comp2 = Number(
      insComp.run('BlueWave Pharmacy & Care', 'BLUEWAVE', 'hello@bluewavecare.local', '+1 (206) 555-0240', '210 Pine St, Seattle, WA', daysAgo(14)).lastInsertRowid
    );

    const insUser = db.prepare(
      `INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const masterId = Number(
      insUser.run(null, 'master', 'Elena Vance', 'master@stockledger.local', hashPassword('master123'), 'master_admin', daysAgo(14)).lastInsertRowid
    );
    const apexAdminId = Number(
      insUser.run(comp1, 'admin', 'Daniel Brooks', 'daniel@apexretail.local', hashPassword('admin123'), 'administrator', daysAgo(14)).lastInsertRowid
    );
    const apexCashierId = Number(
      insUser.run(comp1, 'cashier', 'Marcus Chen', 'marcus@apexretail.local', hashPassword('cashier123'), 'cashier', daysAgo(12)).lastInsertRowid
    );
    const blueAdminId = Number(
      insUser.run(comp2, 'blueadmin', 'Sophia Patel', 'sophia@bluewavecare.local', hashPassword('blue123'), 'administrator', daysAgo(13)).lastInsertRowid
    );
    const blueCashierId = Number(
      insUser.run(comp2, 'bluecashier', 'Noah Alvarez', 'noah@bluewavecare.local', hashPassword('blue123'), 'cashier', daysAgo(11)).lastInsertRowid
    );

    const insSup = db.prepare(
      `INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const s1 = Number(insSup.run(comp1, 'Pacific Hardware Supply', 'David Park', '+1 (415) 555-0142', 'orders@pacifichardware.com', '480 Industrial Way, Oakland, CA', 'Net-30 terms', daysAgo(14)).lastInsertRowid);
    const s2 = Number(insSup.run(comp1, 'Apex Packaging Co.', 'Sonia Alvarez', '+1 (312) 555-0198', 'sales@apexpackaging.io', '920 Commerce Blvd, Chicago, IL', 'Boxes & thermal rolls', daysAgo(14)).lastInsertRowid);
    const s3 = Number(insSup.run(comp2, 'MedCore Wholesale', 'Claire Lin', '+1 (503) 555-0188', 'orders@medcore.co', '88 Cedar Ave, Portland, OR', 'Medical & clinic consumables', daysAgo(13)).lastInsertRowid);
    const s4 = Number(insSup.run(comp2, 'Cascade Pharma Logistics', 'Owen Reid', '+1 (206) 555-0162', 'supply@cascadepharma.io', '14 Harbor Blvd, Tacoma, WA', 'OTC packaging', daysAgo(13)).lastInsertRowid);

    const insProd = db.prepare(
      `INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insMov = db.prepare(
      `INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const apexProds = [
      { sku: 'ELC-1042', name: 'Wireless 2D Barcode Scanner', cat: 'Electronics', unit: 'unit', cost: 42, sale: 79, qty: 18, min: 6, sup: s1 },
      { sku: 'ELC-1088', name: 'Thermal Receipt Printer 80mm', cat: 'Electronics', unit: 'unit', cost: 88, sale: 149, qty: 4, min: 5, sup: s1 },
      { sku: 'PKG-2010', name: 'Thermal Label Roll (1000ct)', cat: 'Packaging', unit: 'roll', cost: 6.5, sale: 14, qty: 64, min: 15, sup: s2 },
      { sku: 'HDW-3077', name: 'Heavy-Duty Utility Knife Set', cat: 'Hardware', unit: 'set', cost: 7.5, sale: 16, qty: 3, min: 8, sup: s1 },
      { sku: 'OFF-4090', name: 'Carbonless Invoice Book (3-Part)', cat: 'Office', unit: 'book', cost: 4.8, sale: 11.5, qty: 0, min: 10, sup: s2 },
      { sku: 'ELC-1120', name: 'Digital Bench Scale 30kg', cat: 'Electronics', unit: 'unit', cost: 54, sale: 98, qty: 9, min: 4, sup: s1 },
    ];
    const apexIds: number[] = [];
    for (const p of apexProds) {
      const pid = Number(insProd.run(comp1, p.sku, p.name, p.cat, p.unit, p.cost, p.sale, p.qty, p.min, p.sup, daysAgo(10), daysAgo(10)).lastInsertRowid);
      apexIds.push(pid);
      insMov.run(comp1, pid, p.name, p.sku, 'initial', p.qty, 0, p.qty, 'INIT-SEED', 'Opening inventory balance', apexAdminId, 'Daniel Brooks', daysAgo(10));
    }

    const blueProds = [
      { sku: 'MED-5001', name: 'Digital Infrared Thermometer', cat: 'Diagnostics', unit: 'unit', cost: 16, sale: 34, qty: 22, min: 6, sup: s3 },
      { sku: 'MED-5014', name: 'Nitrile Exam Gloves (Box 100)', cat: 'Supplies', unit: 'box', cost: 5.5, sale: 13, qty: 4, min: 10, sup: s3 },
      { sku: 'OTC-6020', name: 'Sterile First Aid Kit Pro', cat: 'First Aid', unit: 'kit', cost: 19, sale: 42, qty: 15, min: 5, sup: s4 },
      { sku: 'OTC-6055', name: 'Antiseptic Hand Gel 500ml', cat: 'Hygiene', unit: 'bottle', cost: 3.2, sale: 8.5, qty: 0, min: 12, sup: s4 },
    ];
    const blueIds: number[] = [];
    for (const p of blueProds) {
      const pid = Number(insProd.run(comp2, p.sku, p.name, p.cat, p.unit, p.cost, p.sale, p.qty, p.min, p.sup, daysAgo(9), daysAgo(9)).lastInsertRowid);
      blueIds.push(pid);
      insMov.run(comp2, pid, p.name, p.sku, 'initial', p.qty, 0, p.qty, 'INIT-SEED', 'Opening inventory balance', blueAdminId, 'Sophia Patel', daysAgo(9));
    }

    const insSale = db.prepare(
      `INSERT INTO sales (company_id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insSaleItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const sApex1 = Number(insSale.run(comp1, 'INV-2026-0001', 'Bayfront Roasters', '+1 (415) 555-0821', 'Card', 377, 0, 377, 'Counter pickup', apexCashierId, 'Marcus Chen', daysAgo(2, 14)).lastInsertRowid);
    insSaleItem.run(sApex1, apexIds[1], apexProds[1].name, apexProds[1].sku, 2, 149, 298);
    insSaleItem.run(sApex1, apexIds[0], apexProds[0].name, apexProds[0].sku, 1, 79, 79);
    insMov.run(comp1, apexIds[1], apexProds[1].name, apexProds[1].sku, 'sale', -2, 6, 4, 'INV-2026-0001', 'Sold to Bayfront Roasters', apexCashierId, 'Marcus Chen', daysAgo(2, 14));

    const sBlue1 = Number(insSale.run(comp2, 'INV-2026-0001', 'Northside Clinic', '+1 (206) 555-0911', 'Transfer', 152, 0, 152, 'Same-day courier', blueCashierId, 'Noah Alvarez', daysAgo(1, 11)).lastInsertRowid);
    insSaleItem.run(sBlue1, blueIds[0], blueProds[0].name, blueProds[0].sku, 2, 34, 68);
    insSaleItem.run(sBlue1, blueIds[2], blueProds[2].name, blueProds[2].sku, 2, 42, 84);
    insMov.run(comp2, blueIds[0], blueProds[0].name, blueProds[0].sku, 'sale', -2, 24, 22, 'INV-2026-0001', 'Sold to Northside Clinic', blueCashierId, 'Noah Alvarez', daysAgo(1, 11));

    const insPur = db.prepare(
      `INSERT INTO purchases (company_id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insPurItem = db.prepare(
      `INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const poApex = Number(insPur.run(comp1, 'PO-2026-0001', s1, 'Pacific Hardware Supply', 420, 'Scanner replenishment', apexAdminId, 'Daniel Brooks', daysAgo(3, 10)).lastInsertRowid);
    insPurItem.run(poApex, apexIds[0], apexProds[0].name, apexProds[0].sku, 10, 42, 420);
    insMov.run(comp1, apexIds[0], apexProds[0].name, apexProds[0].sku, 'purchase', 10, 8, 18, 'PO-2026-0001', 'Received from Pacific Hardware Supply', apexAdminId, 'Daniel Brooks', daysAgo(3, 10));

    logActivity(null, { id: masterId, fullName: 'Elena Vance', role: 'master_admin' }, 'Platform Seed', 'system', 'INIT', 'Initialized multi-company platform', daysAgo(14));
    logActivity(comp1, { id: apexCashierId, fullName: 'Marcus Chen', role: 'cashier' }, 'Create Sale', 'sale', 'INV-2026-0001', 'Invoiced Bayfront Roasters for $377.00', daysAgo(2, 14));
    logActivity(comp2, { id: blueCashierId, fullName: 'Noah Alvarez', role: 'cashier' }, 'Create Sale', 'sale', 'INV-2026-0001', 'Invoiced Northside Clinic for $152.00', daysAgo(1, 11));

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

seedMultiCompanyData();

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: Number(row.id),
    companyId: row.company_id !== null && row.company_id !== undefined ? Number(row.company_id) : null,
    companyName: row.company_name ? String(row.company_name) : null,
    companyCode: row.company_code ? String(row.company_code) : null,
    username: String(row.username),
    fullName: String(row.full_name),
    email: String(row.email || ''),
    role: row.role as UserRole,
    active: Boolean(row.active),
    createdAt: String(row.created_at),
  };
}

function mapCompanyRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name),
    code: String(row.code),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    address: String(row.address || ''),
    active: Boolean(row.active),
    userCount: Number(row.user_count || 0),
    productCount: Number(row.product_count || 0),
    inventoryValue: Number(row.inventory_value || 0),
    salesRevenue: Number(row.sales_revenue || 0),
    createdAt: String(row.created_at),
  };
}

function mapProductRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    sku: String(row.sku),
    name: String(row.name),
    category: String(row.category),
    unit: String(row.unit),
    costPrice: Number(row.cost_price),
    salePrice: Number(row.sale_price),
    quantity: Number(row.quantity),
    minStock: Number(row.min_stock),
    supplierId: row.supplier_id !== null && row.supplier_id !== undefined ? Number(row.supplier_id) : null,
    supplierName: row.supplier_name ? String(row.supplier_name) : null,
    updatedAt: String(row.updated_at),
    createdAt: String(row.created_at),
  };
}

function mapSupplierRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    companyId: Number(row.company_id),
    name: String(row.name),
    contactPerson: String(row.contact_person || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    address: String(row.address || ''),
    notes: String(row.notes || ''),
    productCount: row.product_count !== undefined ? Number(row.product_count) : 0,
    createdAt: String(row.created_at),
  };
}

const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const row = db
    .prepare(
      `SELECT u.*, c.name AS company_name, c.code AS company_code, c.active AS company_active, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE s.token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  if (!row.active) {
    res.status(403).json({ error: 'Account is deactivated.' });
    return;
  }
  if (row.role !== 'master_admin' && row.company_id !== null && !row.company_active) {
    res.status(403).json({ error: 'Your company workspace is deactivated. Contact the Master Administrator.' });
    return;
  }

  req.authUser = mapUserRow(row);
  req.sessionToken = token;
  next();
};

const requireAdminOrMaster = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.authUser || !['administrator', 'master_admin'].includes(req.authUser.role)) {
    res.status(403).json({ error: 'Administrator permission required for this action.' });
    return;
  }
  next();
};

const requireMaster = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.authUser || req.authUser.role !== 'master_admin') {
    res.status(403).json({ error: 'Master Administrator permission required.' });
    return;
  }
  next();
};

function resolveCompanyScope(req: AuthenticatedRequest, res: Response): number | null {
  const user = req.authUser!;
  if (user.role !== 'master_admin') {
    if (!user.companyId) {
      res.status(403).json({ error: 'User is not assigned to any company.' });
      return null;
    }
    return user.companyId;
  }

  const rawRequested = req.query.companyId ?? req.headers['x-company-id'];
  if (rawRequested !== undefined && rawRequested !== '' && !Number.isNaN(Number(rawRequested))) {
    const cid = Number(rawRequested);
    const exists = db.prepare('SELECT id FROM companies WHERE id = ?').get(cid) as { id: number } | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Selected company not found.' });
      return null;
    }
    return cid;
  }

  const first = db.prepare('SELECT id FROM companies ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
  if (!first) {
    res.status(400).json({ error: 'No companies exist yet. Create a company first.' });
    return null;
  }
  return first.id;
}

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, engine: 'node-sqlite' });
});

// Auth
app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT u.*, c.name AS company_name, c.code AS company_code, c.active AS company_active
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE LOWER(u.username) = ? OR LOWER(u.email) = ?`
    )
    .get(username, username) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }
  if (!row.active) {
    res.status(403).json({ error: 'This user account is inactive.' });
    return;
  }
  if (row.role !== 'master_admin' && row.company_id !== null && !row.company_active) {
    res.status(403).json({ error: 'This company workspace is currently suspended.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    Number(row.id),
    expiresAt,
    now.toISOString()
  );

  const user = mapUserRow(row);
  logActivity(user.companyId, user, 'Sign In', 'auth', user.id, `Signed in as ${user.role}`);
  res.json({ token, user });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

// Companies (Master Admin only)
app.get('/api/companies', requireAuth, requireMaster, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
         (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS user_count,
         (SELECT COUNT(*) FROM products p WHERE p.company_id = c.id) AS product_count,
         (SELECT COALESCE(SUM(p.quantity * p.sale_price), 0) FROM products p WHERE p.company_id = c.id) AS inventory_value,
         (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.company_id = c.id) AS sales_revenue
       FROM companies c
       ORDER BY c.name ASC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ companies: rows.map(mapCompanyRow) });
});

app.post('/api/companies', requireAuth, requireMaster, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!name || !code) {
    res.status(400).json({ error: 'Company name and code are required.' });
    return;
  }
  const dup = db.prepare('SELECT id FROM companies WHERE UPPER(code) = ?').get(code);
  if (dup) {
    res.status(409).json({ error: `Company code "${code}" already exists.` });
    return;
  }

  const adminUsername = String(req.body?.adminUsername || '').trim().toLowerCase();
  const adminFullName = String(req.body?.adminFullName || '').trim();
  const adminPassword = String(req.body?.adminPassword || '');
  const createAdmin = adminUsername !== '' || adminFullName !== '' || adminPassword !== '';

  if (createAdmin && (!adminUsername || !adminFullName || adminPassword.length < 4)) {
    res.status(400).json({ error: 'Initial administrator requires username, full name, and password (min 4 chars).' });
    return;
  }
  if (createAdmin) {
    const uDup = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(adminUsername);
    if (uDup) {
      res.status(409).json({ error: `Username "${adminUsername}" is already taken.` });
      return;
    }
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const compRes = db
      .prepare('INSERT INTO companies (name, code, email, phone, address, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(name, code, email, phone, address, now);
    const cid = Number(compRes.lastInsertRowid);

    if (createAdmin) {
      db.prepare(
        `INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at)
         VALUES (?, ?, ?, ?, ?, 'administrator', 1, ?)`
      ).run(cid, adminUsername, adminFullName, email, hashPassword(adminPassword), now);
    }

    logActivity(cid, user, 'Create Company', 'company', cid, `Created company ${name} (${code})`, now);
    db.exec('COMMIT;');
    res.status(201).json({ ok: true, id: cid });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

app.put('/api/companies/:id', requireAuth, requireMaster, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Company not found.' });
    return;
  }
  const name = String(req.body?.name ?? existing.name).trim();
  const code = String(req.body?.code ?? existing.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const email = String(req.body?.email ?? existing.email).trim();
  const phone = String(req.body?.phone ?? existing.phone).trim();
  const address = String(req.body?.address ?? existing.address).trim();
  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(existing.active);

  if (!name || !code) {
    res.status(400).json({ error: 'Company name and code are required.' });
    return;
  }

  db.prepare('UPDATE companies SET name=?, code=?, email=?, phone=?, address=?, active=? WHERE id=?').run(
    name,
    code,
    email,
    phone,
    address,
    active,
    cid
  );
  logActivity(cid, req.authUser!, 'Update Company', 'company', cid, `Updated company ${name} (active: ${Boolean(active)})`);
  res.json({ ok: true });
});

app.delete('/api/companies/:id', requireAuth, requireMaster, (req: AuthenticatedRequest, res) => {
  const cid = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM companies WHERE id = ?').get(cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Company not found.' });
    return;
  }
  db.prepare('DELETE FROM companies WHERE id = ?').run(cid);
  logActivity(null, req.authUser!, 'Delete Company', 'company', cid, `Deleted company ${String(existing.name)}`);
  res.json({ ok: true });
});

// Dashboard (Company-scoped)
app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const summary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_products,
         COALESCE(SUM(quantity), 0) AS total_units,
         COALESCE(SUM(quantity * sale_price), 0) AS retail_value,
         COALESCE(SUM(quantity * cost_price), 0) AS cost_value,
         COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count,
         COALESCE(SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count
       FROM products WHERE company_id = ?`
    )
    .get(cid) as Record<string, unknown>;

  const salesSummary = db
    .prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue FROM sales WHERE company_id = ?`)
    .get(cid) as Record<string, unknown>;

  const purchasesSummary = db
    .prepare(`SELECT COUNT(*) AS count FROM purchases WHERE company_id = ?`)
    .get(cid) as Record<string, unknown>;

  const alertRows = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name
       FROM products p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.company_id = ? AND p.quantity <= p.min_stock
       ORDER BY p.quantity ASC, p.name ASC
       LIMIT 12`
    )
    .all(cid) as Array<Record<string, unknown>>;

  const recentSaleRows = db
    .prepare(`SELECT * FROM sales WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 5`)
    .all(cid) as Array<Record<string, unknown>>;

  const getSaleItems = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`);
  const recentSales = recentSaleRows.map((s) => ({
    id: Number(s.id),
    invoiceNumber: String(s.invoice_number),
    customerName: String(s.customer_name),
    customerPhone: String(s.customer_phone || ''),
    paymentMethod: String(s.payment_method),
    subtotal: Number(s.subtotal),
    discount: Number(s.discount),
    total: Number(s.total),
    notes: String(s.notes || ''),
    createdBy: s.created_by !== null ? Number(s.created_by) : null,
    createdByName: String(s.created_by_name),
    createdAt: String(s.created_at),
    items: (getSaleItems.all(Number(s.id)) as Array<Record<string, unknown>>).map((it) => ({
      id: Number(it.id),
      saleId: Number(it.sale_id),
      productId: it.product_id !== null ? Number(it.product_id) : null,
      productName: String(it.product_name),
      sku: String(it.sku),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      lineTotal: Number(it.line_total),
    })),
  }));

  const movementRows = db
    .prepare(`SELECT * FROM stock_movements WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 6`)
    .all(cid) as Array<Record<string, unknown>>;

  const recentMovements = movementRows.map((m) => ({
    id: Number(m.id),
    productId: m.product_id !== null ? Number(m.product_id) : null,
    productName: String(m.product_name),
    sku: String(m.sku),
    movementType: String(m.movement_type),
    quantityChange: Number(m.quantity_change),
    previousQty: Number(m.previous_qty),
    newQty: Number(m.new_qty),
    reference: String(m.reference || ''),
    note: String(m.note || ''),
    userId: m.user_id !== null ? Number(m.user_id) : null,
    userName: String(m.user_name),
    createdAt: String(m.created_at),
  }));

  const dailySeries: Array<{ date: string; salesTotal: number; purchasesTotal: number }> = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dayPrefix = d.toISOString().slice(0, 10);
    const sDay = db
      .prepare(`SELECT COALESCE(SUM(total), 0) AS total FROM sales WHERE company_id = ? AND substr(created_at, 1, 10) = ?`)
      .get(cid, dayPrefix) as { total: number };
    const pDay = db
      .prepare(`SELECT COALESCE(SUM(total_cost), 0) AS total FROM purchases WHERE company_id = ? AND substr(created_at, 1, 10) = ?`)
      .get(cid, dayPrefix) as { total: number };
    dailySeries.push({
      date: dayPrefix,
      salesTotal: Number(sDay.total || 0),
      purchasesTotal: Number(pDay.total || 0),
    });
  }

  res.json({
    companyId: cid,
    metrics: {
      totalProducts: Number(summary.total_products),
      totalStockUnits: Number(summary.total_units),
      inventoryRetailValue: Number(summary.retail_value),
      inventoryCostValue: Number(summary.cost_value),
      lowStockCount: Number(summary.low_stock_count),
      outOfStockCount: Number(summary.out_of_stock_count),
      totalSalesCount: Number(salesSummary.count),
      totalSalesRevenue: Number(salesSummary.revenue),
      recentPurchasesCount: Number(purchasesSummary.count),
    },
    alerts: alertRows.map(mapProductRow),
    recentSales,
    recentMovements,
    dailySeries,
  });
});

// Products (Company-scoped)
app.get('/api/products', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const rows = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name
       FROM products p
       LEFT JOIN suppliers s ON s.id = p.supplier_id AND s.company_id = p.company_id
       WHERE p.company_id = ?
       ORDER BY p.name ASC`
    )
    .all(cid) as Array<Record<string, unknown>>;
  res.json({ products: rows.map(mapProductRow) });
});

app.post('/api/products', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const sku = String(req.body?.sku || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || 'General').trim() || 'General';
  const unit = String(req.body?.unit || 'unit').trim() || 'unit';
  const costPrice = Math.max(0, Number(req.body?.costPrice ?? 0));
  const salePrice = Math.max(0, Number(req.body?.salePrice ?? 0));
  const quantity = Math.max(0, Math.floor(Number(req.body?.quantity ?? 0)));
  const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? 5)));
  const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;

  if (!sku || !name) {
    res.status(400).json({ error: 'SKU and product name are required.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM products WHERE company_id = ? AND UPPER(sku) = ?').get(cid, sku);
  if (existing) {
    res.status(409).json({ error: `SKU "${sku}" already exists in this company.` });
    return;
  }
  if (supplierId !== null) {
    const sChk = db.prepare('SELECT id FROM suppliers WHERE id = ? AND company_id = ?').get(supplierId, cid);
    if (!sChk) {
      res.status(400).json({ error: 'Supplier does not belong to this company.' });
      return;
    }
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = db
      .prepare(
        `INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cid, sku, name, category, unit, costPrice, salePrice, quantity, minStock, supplierId, now, now);

    const newId = Number(result.lastInsertRowid);
    if (quantity > 0) {
      db.prepare(
        `INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
         VALUES (?, ?, ?, ?, 'initial', ?, 0, ?, 'NEW-SKU', 'Initial product stock', ?, ?, ?)`
      ).run(cid, newId, name, sku, quantity, quantity, user.id, user.fullName, now);
    }

    logActivity(cid, user, 'Create Product', 'product', newId, `Added ${name} (${sku})`, now);
    db.exec('COMMIT;');
    res.status(201).json({ ok: true, id: newId });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

app.put('/api/products/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(id, cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found in this company.' });
    return;
  }

  const sku = String(req.body?.sku ?? existing.sku).trim().toUpperCase();
  const name = String(req.body?.name ?? existing.name).trim();
  const category = String(req.body?.category ?? existing.category).trim() || 'General';
  const unit = String(req.body?.unit ?? existing.unit).trim() || 'unit';
  const costPrice = Math.max(0, Number(req.body?.costPrice ?? existing.cost_price));
  const salePrice = Math.max(0, Number(req.body?.salePrice ?? existing.sale_price));
  const quantity = Math.max(0, Math.floor(Number(req.body?.quantity ?? existing.quantity)));
  const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? existing.min_stock)));
  const supplierId =
    req.body?.supplierId === null || req.body?.supplierId === ''
      ? null
      : req.body?.supplierId !== undefined
      ? Number(req.body.supplierId)
      : existing.supplier_id !== null
      ? Number(existing.supplier_id)
      : null;

  const skuDup = db.prepare('SELECT id FROM products WHERE company_id = ? AND UPPER(sku) = ? AND id != ?').get(cid, sku, id);
  if (skuDup) {
    res.status(409).json({ error: `Another product in this company already uses SKU "${sku}".` });
    return;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;
  const prevQty = Number(existing.quantity);

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `UPDATE products SET sku=?, name=?, category=?, unit=?, cost_price=?, sale_price=?, quantity=?, min_stock=?, supplier_id=?, updated_at=?
       WHERE id = ? AND company_id = ?`
    ).run(sku, name, category, unit, costPrice, salePrice, quantity, minStock, supplierId, now, id, cid);

    if (quantity !== prevQty) {
      db.prepare(
        `INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
         VALUES (?, ?, ?, ?, 'adjustment', ?, ?, ?, 'MANUAL-ADJ', ?, ?, ?, ?)`
      ).run(cid, id, name, sku, quantity - prevQty, prevQty, quantity, String(req.body?.adjustmentNote || 'Manual stock adjustment'), user.id, user.fullName, now);
    }

    logActivity(cid, user, 'Update Product', 'product', id, `Updated ${name} (${sku})`, now);
    db.exec('COMMIT;');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/products/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(id, cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found in this company.' });
    return;
  }
  db.prepare('DELETE FROM products WHERE id = ? AND company_id = ?').run(id, cid);
  logActivity(cid, req.authUser!, 'Delete Product', 'product', id, `Deleted ${String(existing.name)}`);
  res.json({ ok: true });
});

// Suppliers (Company Admin or Master)
app.get('/api/suppliers', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const rows = db
    .prepare(
      `SELECT s.*, COUNT(p.id) AS product_count
       FROM suppliers s
       LEFT JOIN products p ON p.supplier_id = s.id AND p.company_id = s.company_id
       WHERE s.company_id = ?
       GROUP BY s.id
       ORDER BY s.name ASC`
    )
    .all(cid) as Array<Record<string, unknown>>;
  res.json({ suppliers: rows.map(mapSupplierRow) });
});

app.post('/api/suppliers', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cid,
      name,
      String(req.body?.contactPerson || '').trim(),
      String(req.body?.phone || '').trim(),
      String(req.body?.email || '').trim(),
      String(req.body?.address || '').trim(),
      String(req.body?.notes || '').trim(),
      now
    );

  const newId = Number(result.lastInsertRowid);
  logActivity(cid, req.authUser!, 'Create Supplier', 'supplier', newId, `Added supplier ${name}`, now);
  res.status(201).json({ ok: true, id: newId });
});

app.put('/api/suppliers/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND company_id = ?').get(id, cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found in this company.' });
    return;
  }
  const name = String(req.body?.name ?? existing.name).trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }
  db.prepare(
    `UPDATE suppliers SET name=?, contact_person=?, phone=?, email=?, address=?, notes=? WHERE id=? AND company_id=?`
  ).run(
    name,
    String(req.body?.contactPerson ?? existing.contact_person).trim(),
    String(req.body?.phone ?? existing.phone).trim(),
    String(req.body?.email ?? existing.email).trim(),
    String(req.body?.address ?? existing.address).trim(),
    String(req.body?.notes ?? existing.notes).trim(),
    id,
    cid
  );
  logActivity(cid, req.authUser!, 'Update Supplier', 'supplier', id, `Updated supplier ${name}`);
  res.json({ ok: true });
});

app.delete('/api/suppliers/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND company_id = ?').get(id, cid) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  db.prepare('DELETE FROM suppliers WHERE id = ? AND company_id = ?').run(id, cid);
  logActivity(cid, req.authUser!, 'Delete Supplier', 'supplier', id, `Deleted supplier ${String(existing.name)}`);
  res.json({ ok: true });
});

// Sales (Company-scoped)
app.get('/api/sales', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const rows = db
    .prepare(`SELECT * FROM sales WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`)
    .all(cid) as Array<Record<string, unknown>>;
  const getItems = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`);
  const sales = rows.map((s) => ({
    id: Number(s.id),
    invoiceNumber: String(s.invoice_number),
    customerName: String(s.customer_name),
    customerPhone: String(s.customer_phone || ''),
    paymentMethod: String(s.payment_method),
    subtotal: Number(s.subtotal),
    discount: Number(s.discount),
    total: Number(s.total),
    notes: String(s.notes || ''),
    createdBy: s.created_by !== null ? Number(s.created_by) : null,
    createdByName: String(s.created_by_name),
    createdAt: String(s.created_at),
    items: (getItems.all(Number(s.id)) as Array<Record<string, unknown>>).map((it) => ({
      id: Number(it.id),
      saleId: Number(it.sale_id),
      productId: it.product_id !== null ? Number(it.product_id) : null,
      productName: String(it.product_name),
      sku: String(it.sku),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      lineTotal: Number(it.line_total),
    })),
  }));
  res.json({ sales });
});

app.post('/api/sales', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const customerName = String(req.body?.customerName || 'Walk-in Customer').trim() || 'Walk-in Customer';
  const customerPhone = String(req.body?.customerPhone || '').trim();
  const paymentMethodRaw = String(req.body?.paymentMethod || 'Cash');
  const paymentMethod = ['Cash', 'Card', 'Transfer'].includes(paymentMethodRaw) ? paymentMethodRaw : 'Cash';
  const discount = Math.max(0, Number(req.body?.discount ?? 0));
  const notes = String(req.body?.notes || '').trim();
  const rawItems = Array.isArray(req.body?.items) ? (req.body.items as Array<{ productId: number; quantity: number }>) : [];

  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Add at least one product to the invoice.' });
    return;
  }

  const consolidated = new Map<number, number>();
  for (const item of rawItems) {
    const pid = Number(item.productId);
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(pid) || qty <= 0) {
      res.status(400).json({ error: 'Invalid product or quantity.' });
      return;
    }
    consolidated.set(pid, (consolidated.get(pid) || 0) + qty);
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM sales WHERE company_id = ?').get(cid) as { cnt: number };
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    let subtotal = 0;
    const lines: Array<{ productId: number; name: string; sku: string; qty: number; prevQty: number; unitPrice: number; lineTotal: number }> = [];

    for (const [pid, qty] of consolidated.entries()) {
      const prod = db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(pid, cid) as Record<string, unknown> | undefined;
      if (!prod) {
        throw new Error(`Product #${pid} not found in this company.`);
      }
      const available = Number(prod.quantity);
      if (available < qty) {
        throw new Error(`Insufficient stock for "${String(prod.name)}": requested ${qty}, available ${available}.`);
      }
      const unitPrice = Number(prod.sale_price);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal += lineTotal;
      lines.push({ productId: pid, name: String(prod.name), sku: String(prod.sku), qty, prevQty: available, unitPrice, lineTotal });
    }

    subtotal = Number(subtotal.toFixed(2));
    const appliedDiscount = Math.min(discount, subtotal);
    const total = Number((subtotal - appliedDiscount).toFixed(2));

    const saleRes = db
      .prepare(
        `INSERT INTO sales (company_id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cid, invoiceNumber, customerName, customerPhone, paymentMethod, subtotal, appliedDiscount, total, notes, user.id, user.fullName, now);

    const saleId = Number(saleRes.lastInsertRowid);
    const insItem = db.prepare(`INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const updStock = db.prepare(`UPDATE products SET quantity = ?, updated_at = ? WHERE id = ? AND company_id = ?`);
    const insMov = db.prepare(
      `INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, ?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const l of lines) {
      const newQty = l.prevQty - l.qty;
      insItem.run(saleId, l.productId, l.name, l.sku, l.qty, l.unitPrice, l.lineTotal);
      updStock.run(newQty, now, l.productId, cid);
      insMov.run(cid, l.productId, l.name, l.sku, -l.qty, l.prevQty, newQty, invoiceNumber, `Sold to ${customerName}`, user.id, user.fullName, now);
    }

    logActivity(cid, user, 'Create Sale', 'sale', invoiceNumber, `Invoiced ${customerName} for $${total.toFixed(2)}`, now);
    db.exec('COMMIT;');

    const createdSale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as Record<string, unknown>;
    const createdItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId) as Array<Record<string, unknown>>;
    res.status(201).json({
      sale: {
        id: Number(createdSale.id),
        invoiceNumber: String(createdSale.invoice_number),
        customerName: String(createdSale.customer_name),
        customerPhone: String(createdSale.customer_phone || ''),
        paymentMethod: String(createdSale.payment_method),
        subtotal: Number(createdSale.subtotal),
        discount: Number(createdSale.discount),
        total: Number(createdSale.total),
        notes: String(createdSale.notes || ''),
        createdBy: Number(createdSale.created_by),
        createdByName: String(createdSale.created_by_name),
        createdAt: String(createdSale.created_at),
        items: createdItems.map((it) => ({
          id: Number(it.id),
          saleId: Number(it.sale_id),
          productId: Number(it.product_id),
          productName: String(it.product_name),
          sku: String(it.sku),
          quantity: Number(it.quantity),
          unitPrice: Number(it.unit_price),
          lineTotal: Number(it.line_total),
        })),
      },
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: (err as Error).message });
  }
});

// Purchases (Company Admin or Master)
app.get('/api/purchases', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const rows = db
    .prepare(`SELECT * FROM purchases WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`)
    .all(cid) as Array<Record<string, unknown>>;
  const getItems = db.prepare(`SELECT * FROM purchase_items WHERE purchase_id = ?`);
  const purchases = rows.map((p) => ({
    id: Number(p.id),
    referenceNumber: String(p.reference_number),
    supplierId: p.supplier_id !== null ? Number(p.supplier_id) : null,
    supplierName: String(p.supplier_name),
    totalCost: Number(p.total_cost),
    notes: String(p.notes || ''),
    createdBy: p.created_by !== null ? Number(p.created_by) : null,
    createdByName: String(p.created_by_name),
    createdAt: String(p.created_at),
    items: (getItems.all(Number(p.id)) as Array<Record<string, unknown>>).map((it) => ({
      id: Number(it.id),
      purchaseId: Number(it.purchase_id),
      productId: it.product_id !== null ? Number(it.product_id) : null,
      productName: String(it.product_name),
      sku: String(it.sku),
      quantity: Number(it.quantity),
      unitCost: Number(it.unit_cost),
      lineTotal: Number(it.line_total),
    })),
  }));
  res.json({ purchases });
});

app.post('/api/purchases', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;
  const notes = String(req.body?.notes || '').trim();
  const customRef = String(req.body?.referenceNumber || '').trim().toUpperCase();
  const rawItems = Array.isArray(req.body?.items)
    ? (req.body.items as Array<{ productId: number; quantity: number; unitCost: number }>)
    : [];

  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Add at least one product to receive stock.' });
    return;
  }

  let supplierName = 'Direct Stock Receipt';
  if (supplierId) {
    const sup = db.prepare('SELECT name FROM suppliers WHERE id = ? AND company_id = ?').get(supplierId, cid) as { name: string } | undefined;
    if (!sup) {
      res.status(400).json({ error: 'Supplier not found in this company.' });
      return;
    }
    supplierName = sup.name;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const cntRow = db.prepare('SELECT COUNT(*) AS cnt FROM purchases WHERE company_id = ?').get(cid) as { cnt: number };
    const referenceNumber = customRef || `PO-${new Date().getFullYear()}-${String(Number(cntRow.cnt) + 1).padStart(4, '0')}`;

    let totalCost = 0;
    const lines: Array<{ productId: number; name: string; sku: string; qty: number; prevQty: number; unitCost: number; lineTotal: number }> = [];

    for (const item of rawItems) {
      const pid = Number(item.productId);
      const qty = Math.floor(Number(item.quantity));
      const unitCost = Math.max(0, Number(item.unitCost));
      if (!Number.isFinite(pid) || qty <= 0) {
        throw new Error('Each item must have a valid product and positive quantity.');
      }
      const prod = db.prepare('SELECT * FROM products WHERE id = ? AND company_id = ?').get(pid, cid) as Record<string, unknown> | undefined;
      if (!prod) {
        throw new Error(`Product #${pid} not found in this company.`);
      }
      const lineTotal = Number((qty * unitCost).toFixed(2));
      totalCost += lineTotal;
      lines.push({ productId: pid, name: String(prod.name), sku: String(prod.sku), qty, prevQty: Number(prod.quantity), unitCost, lineTotal });
    }

    totalCost = Number(totalCost.toFixed(2));
    const purRes = db
      .prepare(
        `INSERT INTO purchases (company_id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(cid, referenceNumber, supplierId, supplierName, totalCost, notes, user.id, user.fullName, now);

    const purId = Number(purRes.lastInsertRowid);
    const insItem = db.prepare(`INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const updProd = db.prepare(`UPDATE products SET quantity = quantity + ?, cost_price = ?, updated_at = ? WHERE id = ? AND company_id = ?`);
    const insMov = db.prepare(
      `INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const running = new Map<number, number>();
    for (const l of lines) {
      insItem.run(purId, l.productId, l.name, l.sku, l.qty, l.unitCost, l.lineTotal);
      const prev = running.get(l.productId) ?? l.prevQty;
      const next = prev + l.qty;
      running.set(l.productId, next);
      updProd.run(l.qty, l.unitCost, now, l.productId, cid);
      insMov.run(cid, l.productId, l.name, l.sku, l.qty, prev, next, referenceNumber, `Received from ${supplierName}`, user.id, user.fullName, now);
    }

    logActivity(cid, user, 'Record Purchase', 'purchase', referenceNumber, `Received stock from ${supplierName}`, now);
    db.exec('COMMIT;');
    res.status(201).json({ purchase: { id: purId, referenceNumber } });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: (err as Error).message });
  }
});

// Users (Company Admin manages own company; Master Admin manages all)
app.get('/api/users', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'master_admin') {
    const filterCid = req.query.companyId && req.query.companyId !== 'all' ? Number(req.query.companyId) : null;
    const rows = filterCid
      ? (db
          .prepare(
            `SELECT u.*, c.name AS company_name, c.code AS company_code
             FROM users u LEFT JOIN companies c ON c.id = u.company_id
             WHERE u.company_id = ? ORDER BY u.role ASC, u.full_name ASC`
          )
          .all(filterCid) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT u.*, c.name AS company_name, c.code AS company_code
             FROM users u LEFT JOIN companies c ON c.id = u.company_id
             ORDER BY u.role ASC, c.name ASC, u.full_name ASC`
          )
          .all() as Array<Record<string, unknown>>);
    res.json({ users: rows.map(mapUserRow) });
    return;
  }

  const rows = db
    .prepare(
      `SELECT u.*, c.name AS company_name, c.code AS company_code
       FROM users u LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.company_id = ? ORDER BY u.role ASC, u.full_name ASC`
    )
    .all(user.companyId!) as Array<Record<string, unknown>>;
  res.json({ users: rows.map(mapUserRow) });
});

app.post('/api/users', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const username = String(req.body?.username || '').trim().toLowerCase();
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const reqRole = String(req.body?.role || 'cashier');

  let role: UserRole = 'cashier';
  let targetCid: number | null = actor.companyId;

  if (actor.role === 'master_admin') {
    role = ['master_admin', 'administrator', 'cashier'].includes(reqRole) ? (reqRole as UserRole) : 'cashier';
    if (role === 'master_admin') {
      targetCid = null;
    } else {
      targetCid = req.body?.companyId ? Number(req.body.companyId) : resolveCompanyScope(req, res);
      if (targetCid === null) return;
    }
  } else {
    if (reqRole === 'master_admin') {
      res.status(403).json({ error: 'Only a Master Administrator can create Master accounts.' });
      return;
    }
    role = reqRole === 'administrator' ? 'administrator' : 'cashier';
    targetCid = actor.companyId!;
  }

  if (!username || !fullName || password.length < 4) {
    res.status(400).json({ error: 'Username, full name, and password (min 4 characters) are required.' });
    return;
  }
  const dup = db.prepare('SELECT id FROM users WHERE LOWER(username) = ?').get(username);
  if (dup) {
    res.status(409).json({ error: `Username "${username}" is already taken.` });
    return;
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(targetCid, username, fullName, email, hashPassword(password), role, now);

  const newId = Number(result.lastInsertRowid);
  logActivity(targetCid, actor, 'Create User', 'user', newId, `Created ${role} account "${username}"`, now);
  res.status(201).json({ ok: true, id: newId });
});

app.put('/api/users/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (actor.role !== 'master_admin' && (Number(existing.company_id) !== actor.companyId || existing.role === 'master_admin')) {
    res.status(403).json({ error: 'Access denied for this user account.' });
    return;
  }

  const fullName = String(req.body?.fullName ?? existing.full_name).trim();
  const email = String(req.body?.email ?? existing.email).trim();
  const reqRole = String(req.body?.role ?? existing.role);

  let role: UserRole = existing.role as UserRole;
  let targetCid: number | null = existing.company_id !== null ? Number(existing.company_id) : null;

  if (actor.role === 'master_admin') {
    role = ['master_admin', 'administrator', 'cashier'].includes(reqRole) ? (reqRole as UserRole) : (existing.role as UserRole);
    if (role === 'master_admin') {
      targetCid = null;
    } else if (req.body?.companyId) {
      targetCid = Number(req.body.companyId);
    } else if (!targetCid) {
      targetCid = resolveCompanyScope(req, res);
      if (targetCid === null) return;
    }
  } else {
    if (reqRole === 'master_admin') {
      res.status(403).json({ error: 'Cannot assign Master Administrator role.' });
      return;
    }
    role = reqRole === 'administrator' ? 'administrator' : 'cashier';
    targetCid = actor.companyId!;
  }

  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(existing.active);
  if (id === actor.id && (!active || role !== actor.role)) {
    res.status(400).json({ error: 'Cannot deactivate or demote your own active account.' });
    return;
  }
  const newPassword = typeof req.body?.password === 'string' && req.body.password.length > 0 ? req.body.password : null;
  if (newPassword && newPassword.length < 4) {
    res.status(400).json({ error: 'Password must be at least 4 characters.' });
    return;
  }
  const passwordHash = newPassword ? hashPassword(newPassword) : String(existing.password_hash);

  db.prepare(`UPDATE users SET company_id=?, full_name=?, email=?, role=?, active=?, password_hash=? WHERE id=?`).run(
    targetCid,
    fullName,
    email,
    role,
    active,
    passwordHash,
    id
  );
  if (!active) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  logActivity(targetCid, actor, 'Update User', 'user', id, `Updated ${String(existing.username)}`);
  res.json({ ok: true });
});

app.delete('/api/users/:id', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const id = Number(req.params.id);
  if (id === actor.id) {
    res.status(400).json({ error: 'Cannot delete your own active account.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (actor.role !== 'master_admin' && (Number(existing.company_id) !== actor.companyId || existing.role === 'master_admin')) {
    res.status(403).json({ error: 'Access denied for this user account.' });
    return;
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logActivity(existing.company_id !== null ? Number(existing.company_id) : null, actor, 'Delete User', 'user', id, `Deleted account "${String(existing.username)}"`);
  res.json({ ok: true });
});

// History (Company-scoped; activity logs restricted to Master Admin)
app.get('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const isMaster = req.authUser!.role === 'master_admin';
  const movementRows = db
    .prepare(`SELECT * FROM stock_movements WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`)
    .all(cid) as Array<Record<string, unknown>>;
  const activityRows = isMaster
    ? (db
        .prepare(`SELECT * FROM activity_logs WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`)
        .all(cid) as Array<Record<string, unknown>>)
    : [];

  res.json({
    movements: movementRows.map((m) => ({
      id: Number(m.id),
      productId: m.product_id !== null ? Number(m.product_id) : null,
      productName: String(m.product_name),
      sku: String(m.sku),
      movementType: String(m.movement_type),
      quantityChange: Number(m.quantity_change),
      previousQty: Number(m.previous_qty),
      newQty: Number(m.new_qty),
      reference: String(m.reference || ''),
      note: String(m.note || ''),
      userId: m.user_id !== null ? Number(m.user_id) : null,
      userName: String(m.user_name),
      createdAt: String(m.created_at),
    })),
    activities: activityRows.map((a) => ({
      id: Number(a.id),
      userId: a.user_id !== null ? Number(a.user_id) : null,
      userName: String(a.user_name),
      userRole: String(a.user_role),
      action: String(a.action),
      entityType: String(a.entity_type),
      entityId: String(a.entity_id || ''),
      details: String(a.details || ''),
      createdAt: String(a.created_at),
    })),
  });
});

// Backup & Restore (Company-scoped)
function sqlEscape(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

app.get('/api/backup/export', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const format = String(req.query.format || 'json').toLowerCase();
  const suppliers = db.prepare('SELECT * FROM suppliers WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>;
  const products = db.prepare('SELECT * FROM products WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>;
  const sales = db.prepare('SELECT * FROM sales WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>;
  const saleItems = db.prepare('SELECT si.* FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.company_id = ? ORDER BY si.id ASC').all(cid) as Array<Record<string, unknown>>;
  const purchases = db.prepare('SELECT * FROM purchases WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>;
  const purchaseItems = db.prepare('SELECT pi.* FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id WHERE p.company_id = ? ORDER BY pi.id ASC').all(cid) as Array<Record<string, unknown>>;
  const isMaster = req.authUser!.role === 'master_admin';
  const stockMovements = db.prepare('SELECT * FROM stock_movements WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>;
  const activityLogs = isMaster
    ? (db.prepare('SELECT * FROM activity_logs WHERE company_id = ? ORDER BY id ASC').all(cid) as Array<Record<string, unknown>>)
    : [];

  const now = new Date().toISOString();
  logActivity(cid, req.authUser!, 'Export Backup', 'backup', format.toUpperCase(), `Exported company #${cid} ${format.toUpperCase()} backup`, now);

  if (format === 'sql') {
    const lines: string[] = [`-- StockLedger Company #${cid} SQL Backup`, `-- Exported at: ${now}`, ''];
    const dump = (tbl: string, rows: Array<Record<string, unknown>>) => {
      if (!rows.length) return;
      const cols = Object.keys(rows[0]);
      for (const r of rows) {
        lines.push(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlEscape(r[c])).join(', ')});`);
      }
      lines.push('');
    };
    dump('suppliers', suppliers);
    dump('products', products);
    dump('sales', sales);
    dump('sale_items', saleItems);
    dump('purchases', purchases);
    dump('purchase_items', purchaseItems);
    dump('stock_movements', stockMovements);
    if (isMaster) {
      dump('activity_logs', activityLogs);
    }
    res.setHeader('Content-Type', 'application/sql');
    res.send(lines.join('\n'));
    return;
  }

  res.json({
    version: 2,
    companyId: cid,
    exportedAt: now,
    exportedBy: req.authUser!.fullName,
    data: isMaster
      ? { suppliers, products, sales, saleItems, purchases, purchaseItems, stockMovements, activityLogs }
      : { suppliers, products, sales, saleItems, purchases, purchaseItems, stockMovements },
  });
});

app.post('/api/backup/restore', requireAuth, requireAdminOrMaster, (req: AuthenticatedRequest, res) => {
  const cid = resolveCompanyScope(req, res);
  if (cid === null) return;

  const data = req.body?.data as Record<string, Array<Record<string, unknown>>> | undefined;
  if (!data || !Array.isArray(data.products) || !Array.isArray(data.suppliers)) {
    res.status(400).json({ error: 'Invalid backup file format.' });
    return;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('DELETE FROM sale_items WHERE sale_id IN (SELECT id FROM sales WHERE company_id = ?)').run(cid);
    db.prepare('DELETE FROM sales WHERE company_id = ?').run(cid);
    db.prepare('DELETE FROM purchase_items WHERE purchase_id IN (SELECT id FROM purchases WHERE company_id = ?)').run(cid);
    db.prepare('DELETE FROM purchases WHERE company_id = ?').run(cid);
    db.prepare('DELETE FROM stock_movements WHERE company_id = ?').run(cid);
    db.prepare('DELETE FROM activity_logs WHERE company_id = ?').run(cid);
    db.prepare('DELETE FROM products WHERE company_id = ?').run(cid);
    db.prepare('DELETE FROM suppliers WHERE company_id = ?').run(cid);

    const supMap = new Map<unknown, number>();
    const insSup = db.prepare(`INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const s of data.suppliers) {
      const r = insSup.run(cid, String(s.name), String(s.contact_person || ''), String(s.phone || ''), String(s.email || ''), String(s.address || ''), String(s.notes || ''), String(s.created_at || now));
      supMap.set(s.id, Number(r.lastInsertRowid));
    }

    const prodMap = new Map<unknown, number>();
    const insProd = db.prepare(`INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of data.products) {
      const mappedSup = p.supplier_id !== null && p.supplier_id !== undefined ? supMap.get(p.supplier_id) ?? null : null;
      const r = insProd.run(cid, String(p.sku), String(p.name), String(p.category || 'General'), String(p.unit || 'unit'), Number(p.cost_price ?? 0), Number(p.sale_price ?? 0), Number(p.quantity ?? 0), Number(p.min_stock ?? 5), mappedSup, String(p.updated_at || now), String(p.created_at || now));
      prodMap.set(p.id, Number(r.lastInsertRowid));
    }

    const saleMap = new Map<unknown, number>();
    const insSale = db.prepare(`INSERT INTO sales (company_id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const s of data.sales || []) {
      const r = insSale.run(cid, String(s.invoice_number), String(s.customer_name || 'Walk-in Customer'), String(s.customer_phone || ''), String(s.payment_method || 'Cash'), Number(s.subtotal ?? 0), Number(s.discount ?? 0), Number(s.total ?? 0), String(s.notes || ''), user.id, String(s.created_by_name || user.fullName), String(s.created_at || now));
      saleMap.set(s.id, Number(r.lastInsertRowid));
    }

    const insSaleItem = db.prepare(`INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const it of data.saleItems || []) {
      const sid = saleMap.get(it.sale_id);
      if (!sid) continue;
      const pid = it.product_id !== null && it.product_id !== undefined ? prodMap.get(it.product_id) ?? null : null;
      insSaleItem.run(sid, pid, String(it.product_name), String(it.sku), Number(it.quantity), Number(it.unit_price), Number(it.line_total));
    }

    const purMap = new Map<unknown, number>();
    const insPur = db.prepare(`INSERT INTO purchases (company_id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const p of data.purchases || []) {
      const mappedSup = p.supplier_id !== null && p.supplier_id !== undefined ? supMap.get(p.supplier_id) ?? null : null;
      const r = insPur.run(cid, String(p.reference_number), mappedSup, String(p.supplier_name || 'Direct Stock Receipt'), Number(p.total_cost ?? 0), String(p.notes || ''), user.id, String(p.created_by_name || user.fullName), String(p.created_at || now));
      purMap.set(p.id, Number(r.lastInsertRowid));
    }

    const insPurItem = db.prepare(`INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const it of data.purchaseItems || []) {
      const puid = purMap.get(it.purchase_id);
      if (!puid) continue;
      const pid = it.product_id !== null && it.product_id !== undefined ? prodMap.get(it.product_id) ?? null : null;
      insPurItem.run(puid, pid, String(it.product_name), String(it.sku), Number(it.quantity), Number(it.unit_cost), Number(it.line_total));
    }

    const insMov = db.prepare(`INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const m of data.stockMovements || []) {
      const pid = m.product_id !== null && m.product_id !== undefined ? prodMap.get(m.product_id) ?? null : null;
      insMov.run(cid, pid, String(m.product_name), String(m.sku), String(m.movement_type), Number(m.quantity_change), Number(m.previous_qty), Number(m.new_qty), String(m.reference || ''), String(m.note || ''), user.id, String(m.user_name || user.fullName), String(m.created_at || now));
    }

    logActivity(cid, user, 'Restore Backup', 'backup', 'JSON', `Restored company #${cid} backup`, now);
    db.exec('COMMIT;');
    res.json({
      ok: true,
      restored: {
        products: data.products.length,
        suppliers: data.suppliers.length,
        sales: (data.sales || []).length,
        purchases: (data.purchases || []).length,
      },
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(400).json({ error: (err as Error).message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`StockLedger server running on http://0.0.0.0:${port}`);
  });
}

startServer();
