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

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('administrator', 'cashier')),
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
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    unit TEXT NOT NULL DEFAULT 'pcs',
    cost_price REAL NOT NULL DEFAULT 0,
    sale_price REAL NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL DEFAULT 0,
    min_stock INTEGER NOT NULL DEFAULT 5,
    supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
    customer_phone TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    subtotal REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL DEFAULT 'System',
    created_at TEXT NOT NULL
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
    reference_number TEXT NOT NULL UNIQUE,
    supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    supplier_name TEXT NOT NULL DEFAULT 'Unassigned',
    total_cost REAL NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL DEFAULT 'System',
    created_at TEXT NOT NULL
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

interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: 'administrator' | 'cashier';
  active: boolean;
  createdAt: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  sessionToken?: string;
}

function logActivity(
  user: { id: number | null; fullName: string; role: string },
  action: string,
  entityType: string,
  entityId: string | number,
  details: string,
  createdAt?: string
): void {
  db.prepare(
    `INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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

function seedInitialData(): void {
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
    const insertUser = db.prepare(
      `INSERT INTO users (username, full_name, email, password_hash, role, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );
    const adminRes = insertUser.run(
      'admin',
      'Elena Vance',
      'elena@stockledger.local',
      hashPassword('admin123'),
      'administrator',
      daysAgo(14)
    );
    const cashierRes = insertUser.run(
      'cashier',
      'Marcus Chen',
      'marcus@stockledger.local',
      hashPassword('cashier123'),
      'cashier',
      daysAgo(12)
    );
    const adminId = Number(adminRes.lastInsertRowid);
    const cashierId = Number(cashierRes.lastInsertRowid);

    const insertSupplier = db.prepare(
      `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const sup1 = Number(
      insertSupplier.run(
        'Pacific Hardware Supply',
        'David Park',
        '+1 (415) 555-0142',
        'orders@pacifichardware.com',
        '480 Industrial Way, Oakland, CA',
        'Primary fastener & tool distributor. Net-30 terms.',
        daysAgo(14)
      ).lastInsertRowid
    );
    const sup2 = Number(
      insertSupplier.run(
        'Apex Packaging Co.',
        'Sonia Alvarez',
        '+1 (312) 555-0198',
        'sales@apexpackaging.io',
        '920 Commerce Blvd, Chicago, IL',
        'Corrugated boxes, labels, and thermal rolls.',
        daysAgo(14)
      ).lastInsertRowid
    );
    const sup3 = Number(
      insertSupplier.run(
        'Northern Tech Components',
        'Liam O’Connor',
        '+1 (206) 555-0175',
        'supply@northerntech.co',
        '112 Harbor Ave, Seattle, WA',
        'Barcode scanners, scales, and USB peripherals.',
        daysAgo(13)
      ).lastInsertRowid
    );
    const sup4 = Number(
      insertSupplier.run(
        'Metro Office & Retail',
        'Hannah Kim',
        '+1 (646) 555-0119',
        'accounts@metroretail.com',
        '77 Mercer St, New York, NY',
        'Point-of-sale accessories and stationery.',
        daysAgo(13)
      ).lastInsertRowid
    );

    const seedProducts = [
      { sku: 'ELC-1042', name: 'Wireless 2D Barcode Scanner', category: 'Electronics', unit: 'unit', cost: 42.0, sale: 79.0, qty: 18, min: 6, sup: sup3 },
      { sku: 'ELC-1088', name: 'Thermal Receipt Printer 80mm', category: 'Electronics', unit: 'unit', cost: 88.0, sale: 149.0, qty: 4, min: 5, sup: sup3 },
      { sku: 'PKG-2010', name: 'Thermal Label Roll (1000ct)', category: 'Packaging', unit: 'roll', cost: 6.5, sale: 14.0, qty: 64, min: 15, sup: sup2 },
      { sku: 'PKG-2045', name: 'Kraft Shipping Box 12x10x6', category: 'Packaging', unit: 'pack', cost: 18.0, sale: 34.0, qty: 28, min: 10, sup: sup2 },
      { sku: 'HDW-3012', name: 'Stainless Steel Shelving Bracket', category: 'Hardware', unit: 'pair', cost: 9.2, sale: 19.5, qty: 42, min: 12, sup: sup1 },
      { sku: 'HDW-3077', name: 'Heavy-Duty Utility Knife Set', category: 'Hardware', unit: 'set', cost: 7.5, sale: 16.0, qty: 3, min: 8, sup: sup1 },
      { sku: 'OFF-4015', name: 'Cash Drawer Insert Tray (5-Bill)', category: 'Office', unit: 'unit', cost: 22.0, sale: 45.0, qty: 11, min: 4, sup: sup4 },
      { sku: 'OFF-4090', name: 'Carbonless Invoice Book (3-Part)', category: 'Office', unit: 'book', cost: 4.8, sale: 11.5, qty: 0, min: 10, sup: sup4 },
      { sku: 'ELC-1120', name: 'Digital Bench Scale 30kg', category: 'Electronics', unit: 'unit', cost: 54.0, sale: 98.0, qty: 9, min: 4, sup: sup3 },
      { sku: 'PKG-2110', name: 'Tamper-Evident Security Tape', category: 'Packaging', unit: 'roll', cost: 5.0, sale: 12.0, qty: 35, min: 12, sup: sup2 },
    ];

    const insertProduct = db.prepare(
      `INSERT INTO products (sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertMovement = db.prepare(
      `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const productIds: number[] = [];
    for (const p of seedProducts) {
      const res = insertProduct.run(
        p.sku,
        p.name,
        p.category,
        p.unit,
        p.cost,
        p.sale,
        p.qty,
        p.min,
        p.sup,
        daysAgo(10),
        daysAgo(10)
      );
      const pid = Number(res.lastInsertRowid);
      productIds.push(pid);
      insertMovement.run(
        pid,
        p.name,
        p.sku,
        'initial',
        p.qty,
        0,
        p.qty,
        'INIT-SEED',
        'Opening inventory balance',
        adminId,
        'Elena Vance',
        daysAgo(10)
      );
    }

    // Seed 2 purchase orders
    const insertPurchase = db.prepare(
      `INSERT INTO purchases (reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertPurchaseItem = db.prepare(
      `INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const po1 = Number(
      insertPurchase.run(
        'PO-2026-0101',
        sup2,
        'Apex Packaging Co.',
        356.0,
        'Monthly packaging restock',
        adminId,
        'Elena Vance',
        daysAgo(4, 9)
      ).lastInsertRowid
    );
    insertPurchaseItem.run(po1, productIds[2], seedProducts[2].name, seedProducts[2].sku, 20, 6.5, 130.0);
    insertPurchaseItem.run(po1, productIds[3], seedProducts[3].name, seedProducts[3].sku, 10, 18.0, 180.0);
    insertPurchaseItem.run(po1, productIds[9], seedProducts[9].name, seedProducts[9].sku, 9, 5.11, 46.0);
    insertMovement.run(productIds[2], seedProducts[2].name, seedProducts[2].sku, 'purchase', 20, 44, 64, 'PO-2026-0101', 'Restock from Apex Packaging Co.', adminId, 'Elena Vance', daysAgo(4, 9));

    const po2 = Number(
      insertPurchase.run(
        'PO-2026-0102',
        sup3,
        'Northern Tech Components',
        420.0,
        'Scanner replenishment',
        adminId,
        'Elena Vance',
        daysAgo(2, 11)
      ).lastInsertRowid
    );
    insertPurchaseItem.run(po2, productIds[0], seedProducts[0].name, seedProducts[0].sku, 10, 42.0, 420.0);
    insertMovement.run(productIds[0], seedProducts[0].name, seedProducts[0].sku, 'purchase', 10, 8, 18, 'PO-2026-0102', 'Restock from Northern Tech Components', adminId, 'Elena Vance', daysAgo(2, 11));

    // Seed 3 sales invoices
    const insertSale = db.prepare(
      `INSERT INTO sales (invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertSaleItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const s1 = Number(
      insertSale.run(
        'INV-2026-0041',
        'Bayfront Roasters',
        '+1 (415) 555-0821',
        'Card',
        377.0,
        0,
        377.0,
        'Counter pickup',
        cashierId,
        'Marcus Chen',
        daysAgo(3, 14)
      ).lastInsertRowid
    );
    insertSaleItem.run(s1, productIds[1], seedProducts[1].name, seedProducts[1].sku, 2, 149.0, 298.0);
    insertSaleItem.run(s1, productIds[0], seedProducts[0].name, seedProducts[0].sku, 1, 79.0, 79.0);
    insertMovement.run(productIds[1], seedProducts[1].name, seedProducts[1].sku, 'sale', -2, 6, 4, 'INV-2026-0041', 'Sold to Bayfront Roasters', cashierId, 'Marcus Chen', daysAgo(3, 14));

    const s2 = Number(
      insertSale.run(
        'INV-2026-0042',
        'Solstice Goods',
        '+1 (510) 555-0344',
        'Transfer',
        210.0,
        10.0,
        200.0,
        'Wholesale bundle discount applied',
        adminId,
        'Elena Vance',
        daysAgo(1, 16)
      ).lastInsertRowid
    );
    insertSaleItem.run(s2, productIds[3], seedProducts[3].name, seedProducts[3].sku, 5, 34.0, 170.0);
    insertSaleItem.run(s2, productIds[5], seedProducts[5].name, seedProducts[5].sku, 2, 16.0, 32.0);
    insertSaleItem.run(s2, productIds[2], seedProducts[2].name, seedProducts[2].sku, 1, 8.0, 8.0);
    insertMovement.run(productIds[5], seedProducts[5].name, seedProducts[5].sku, 'sale', -2, 5, 3, 'INV-2026-0042', 'Sold to Solstice Goods', adminId, 'Elena Vance', daysAgo(1, 16));

    const s3 = Number(
      insertSale.run(
        'INV-2026-0043',
        'Walk-in Customer',
        '',
        'Cash',
        143.0,
        0,
        143.0,
        '',
        cashierId,
        'Marcus Chen',
        daysAgo(0, 9)
      ).lastInsertRowid
    );
    insertSaleItem.run(s3, productIds[8], seedProducts[8].name, seedProducts[8].sku, 1, 98.0, 98.0);
    insertSaleItem.run(s3, productIds[6], seedProducts[6].name, seedProducts[6].sku, 1, 45.0, 45.0);
    insertMovement.run(productIds[8], seedProducts[8].name, seedProducts[8].sku, 'sale', -1, 10, 9, 'INV-2026-0043', 'Walk-in retail sale', cashierId, 'Marcus Chen', daysAgo(0, 9));

    logActivity({ id: adminId, fullName: 'Elena Vance', role: 'administrator' }, 'Create Purchase', 'purchase', 'PO-2026-0102', 'Received 10x Wireless 2D Barcode Scanner ($420.00)', daysAgo(2, 11));
    logActivity({ id: cashierId, fullName: 'Marcus Chen', role: 'cashier' }, 'Create Sale', 'sale', 'INV-2026-0043', 'Invoiced Walk-in Customer for $143.00', daysAgo(0, 9));

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

seedInitialData();

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: Number(row.id),
    username: String(row.username),
    fullName: String(row.full_name),
    email: String(row.email || ''),
    role: row.role as 'administrator' | 'cashier',
    active: Boolean(row.active),
    createdAt: String(row.created_at),
  };
}

function mapProductRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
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
    name: String(row.name),
    contactPerson: String(row.contact_person || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    address: String(row.address || ''),
    notes: String(row.notes || ''),
    productCount: row.product_count !== undefined ? Number(row.product_count) : undefined,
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
      `SELECT u.*, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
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
    res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
    return;
  }

  req.authUser = mapUserRow(row);
  req.sessionToken = token;
  next();
};

const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.authUser.role !== 'administrator') {
    res.status(403).json({ error: 'Administrator permission required for this action.' });
    return;
  }
  next();
};

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Auth routes
app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?')
    .get(username, username) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }
  if (!row.active) {
    res.status(403).json({ error: 'This user account is inactive.' });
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
  logActivity(user, 'Sign In', 'auth', user.id, `Signed in as ${user.role}`);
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

// Dashboard
app.get('/api/dashboard', requireAuth, (_req, res) => {
  const summary = db
    .prepare(
      `SELECT
         COUNT(*) AS total_products,
         COALESCE(SUM(quantity), 0) AS total_units,
         COALESCE(SUM(quantity * sale_price), 0) AS retail_value,
         COALESCE(SUM(quantity * cost_price), 0) AS cost_value,
         COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count,
         COALESCE(SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count
       FROM products`
    )
    .get() as Record<string, unknown>;

  const salesSummary = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total), 0) AS revenue FROM sales`
    )
    .get() as Record<string, unknown>;

  const purchasesSummary = db
    .prepare(`SELECT COUNT(*) AS count FROM purchases`)
    .get() as Record<string, unknown>;

  const alertRows = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name
       FROM products p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.quantity <= p.min_stock
       ORDER BY p.quantity ASC, p.name ASC
       LIMIT 12`
    )
    .all() as Array<Record<string, unknown>>;

  const recentSaleRows = db
    .prepare(`SELECT * FROM sales ORDER BY created_at DESC, id DESC LIMIT 5`)
    .all() as Array<Record<string, unknown>>;

  const getSaleItems = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`);
  const recentSales = recentSaleRows.map((s) => ({
    id: Number(s.id),
    invoiceNumber: String(s.invoice_number),
    customerName: String(s.customer_name),
    customerPhone: String(s.customer_phone || ''),
    paymentMethod: String(s.payment_method) as 'Cash' | 'Card' | 'Transfer',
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
    .prepare(`SELECT * FROM stock_movements ORDER BY created_at DESC, id DESC LIMIT 6`)
    .all() as Array<Record<string, unknown>>;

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

  // 7-day daily sales vs purchases series
  const dailySeries: Array<{ date: string; salesTotal: number; purchasesTotal: number }> = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dayPrefix = d.toISOString().slice(0, 10);
    const sDay = db
      .prepare(`SELECT COALESCE(SUM(total), 0) AS total FROM sales WHERE substr(created_at, 1, 10) = ?`)
      .get(dayPrefix) as { total: number };
    const pDay = db
      .prepare(`SELECT COALESCE(SUM(total_cost), 0) AS total FROM purchases WHERE substr(created_at, 1, 10) = ?`)
      .get(dayPrefix) as { total: number };
    dailySeries.push({
      date: dayPrefix,
      salesTotal: Number(sDay.total || 0),
      purchasesTotal: Number(pDay.total || 0),
    });
  }

  res.json({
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

// Products (Inventory)
app.get('/api/products', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const stock = String(req.query.stock || '').trim();

  let sql = `
    SELECT p.*, s.name AS supplier_name
    FROM products p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    WHERE 1 = 1
  `;
  const params: Array<string | number> = [];

  if (q) {
    sql += ` AND (LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(p.category) LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (category && category !== 'all') {
    sql += ` AND p.category = ?`;
    params.push(category);
  }
  if (stock === 'low') {
    sql += ` AND p.quantity > 0 AND p.quantity <= p.min_stock`;
  } else if (stock === 'out') {
    sql += ` AND p.quantity <= 0`;
  } else if (stock === 'in') {
    sql += ` AND p.quantity > p.min_stock`;
  }

  sql += ` ORDER BY p.name ASC`;
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ products: rows.map(mapProductRow) });
});

app.post('/api/products', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const sku = String(req.body?.sku || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || 'General').trim() || 'General';
  const unit = String(req.body?.unit || 'pcs').trim() || 'pcs';
  const costPrice = Number(req.body?.costPrice ?? 0);
  const salePrice = Number(req.body?.salePrice ?? 0);
  const quantity = Math.max(0, Math.floor(Number(req.body?.quantity ?? 0)));
  const minStock = Math.max(0, Math.floor(Number(req.body?.minStock ?? 5)));
  const supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;

  if (!sku || !name) {
    res.status(400).json({ error: 'SKU and product name are required.' });
    return;
  }
  if (costPrice < 0 || salePrice < 0) {
    res.status(400).json({ error: 'Prices cannot be negative.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM products WHERE UPPER(sku) = ?').get(sku);
  if (existing) {
    res.status(409).json({ error: `A product with SKU "${sku}" already exists.` });
    return;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = db
      .prepare(
        `INSERT INTO products (sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(sku, name, category, unit, costPrice, salePrice, quantity, minStock, supplierId, now, now);

    const newId = Number(result.lastInsertRowid);
    if (quantity > 0) {
      db.prepare(
        `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
         VALUES (?, ?, ?, 'initial', ?, 0, ?, ?, ?, ?, ?, ?)`
      ).run(newId, name, sku, quantity, quantity, 'NEW-SKU', 'Initial product stock', user.id, user.fullName, now);
    }

    logActivity(user, 'Create Product', 'product', newId, `Added ${name} (${sku}) at $${salePrice.toFixed(2)}, qty ${quantity}`, now);
    db.exec('COMMIT;');

    const created = db
      .prepare(`SELECT p.*, s.name AS supplier_name FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`)
      .get(newId) as Record<string, unknown>;
    res.status(201).json({ product: mapProductRow(created) });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message || 'Failed to create product' });
  }
});

app.put('/api/products/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const sku = String(req.body?.sku ?? existing.sku).trim().toUpperCase();
  const name = String(req.body?.name ?? existing.name).trim();
  const category = String(req.body?.category ?? existing.category).trim() || 'General';
  const unit = String(req.body?.unit ?? existing.unit).trim() || 'pcs';
  const costPrice = Number(req.body?.costPrice ?? existing.cost_price);
  const salePrice = Number(req.body?.salePrice ?? existing.sale_price);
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

  if (!sku || !name) {
    res.status(400).json({ error: 'SKU and product name are required.' });
    return;
  }
  if (costPrice < 0 || salePrice < 0) {
    res.status(400).json({ error: 'Prices cannot be negative.' });
    return;
  }

  const skuDup = db.prepare('SELECT id FROM products WHERE UPPER(sku) = ? AND id != ?').get(sku, id);
  if (skuDup) {
    res.status(409).json({ error: `Another product already uses SKU "${sku}".` });
    return;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;
  const prevQty = Number(existing.quantity);
  const prevPrice = Number(existing.sale_price);

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(
      `UPDATE products
       SET sku = ?, name = ?, category = ?, unit = ?, cost_price = ?, sale_price = ?, quantity = ?, min_stock = ?, supplier_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(sku, name, category, unit, costPrice, salePrice, quantity, minStock, supplierId, now, id);

    if (quantity !== prevQty) {
      db.prepare(
        `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
         VALUES (?, ?, ?, 'adjustment', ?, ?, ?, 'MANUAL-ADJ', ?, ?, ?, ?)`
      ).run(
        id,
        name,
        sku,
        quantity - prevQty,
        prevQty,
        quantity,
        String(req.body?.adjustmentNote || 'Manual stock adjustment from inventory editor'),
        user.id,
        user.fullName,
        now
      );
    }

    const notes: string[] = [];
    if (prevPrice !== salePrice) {
      notes.push(`price $${prevPrice.toFixed(2)} -> $${salePrice.toFixed(2)}`);
    }
    if (prevQty !== quantity) {
      notes.push(`qty ${prevQty} -> ${quantity}`);
    }
    logActivity(
      user,
      'Update Product',
      'product',
      id,
      `Updated ${name} (${sku})${notes.length ? `: ${notes.join(', ')}` : ''}`,
      now
    );

    db.exec('COMMIT;');
    const updated = db
      .prepare(`SELECT p.*, s.name AS supplier_name FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`)
      .get(id) as Record<string, unknown>;
    res.json({ product: mapProductRow(updated) });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message || 'Failed to update product' });
  }
});

app.delete('/api/products/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const user = req.authUser!;
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    logActivity(
      user,
      'Delete Product',
      'product',
      id,
      `Deleted ${String(existing.name)} (${String(existing.sku)})`
    );
    db.exec('COMMIT;');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: (err as Error).message || 'Failed to delete product' });
  }
});

// Suppliers (Admin only)
app.get('/api/suppliers', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, COUNT(p.id) AS product_count
       FROM suppliers s
       LEFT JOIN products p ON p.supplier_id = s.id
       GROUP BY s.id
       ORDER BY s.name ASC`
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ suppliers: rows.map(mapSupplierRow) });
});

app.post('/api/suppliers', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const contactPerson = String(req.body?.contactPerson || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();
  const notes = String(req.body?.notes || '').trim();

  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(name, contactPerson, phone, email, address, notes, now);

  const newId = Number(result.lastInsertRowid);
  logActivity(req.authUser!, 'Create Supplier', 'supplier', newId, `Added supplier ${name}`, now);
  const created = db.prepare('SELECT *, 0 AS product_count FROM suppliers WHERE id = ?').get(newId) as Record<string, unknown>;
  res.status(201).json({ supplier: mapSupplierRow(created) });
});

app.put('/api/suppliers/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }

  const name = String(req.body?.name ?? existing.name).trim();
  if (!name) {
    res.status(400).json({ error: 'Supplier name is required.' });
    return;
  }

  const contactPerson = String(req.body?.contactPerson ?? existing.contact_person).trim();
  const phone = String(req.body?.phone ?? existing.phone).trim();
  const email = String(req.body?.email ?? existing.email).trim();
  const address = String(req.body?.address ?? existing.address).trim();
  const notes = String(req.body?.notes ?? existing.notes).trim();

  db.prepare(
    `UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, notes = ? WHERE id = ?`
  ).run(name, contactPerson, phone, email, address, notes, id);

  logActivity(req.authUser!, 'Update Supplier', 'supplier', id, `Updated supplier ${name}`);
  const updated = db
    .prepare(
      `SELECT s.*, COUNT(p.id) AS product_count FROM suppliers s LEFT JOIN products p ON p.supplier_id = s.id WHERE s.id = ? GROUP BY s.id`
    )
    .get(id) as Record<string, unknown>;
  res.json({ supplier: mapSupplierRow(updated) });
});

app.delete('/api/suppliers/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }

  db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
  logActivity(req.authUser!, 'Delete Supplier', 'supplier', id, `Deleted supplier ${String(existing.name)}`);
  res.json({ ok: true });
});

// Sales (Admin & Cashier)
app.get('/api/sales', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`SELECT * FROM sales ORDER BY created_at DESC, id DESC LIMIT 100`)
    .all() as Array<Record<string, unknown>>;
  const getItems = db.prepare(`SELECT * FROM sale_items WHERE sale_id = ?`);
  const sales = rows.map((s) => ({
    id: Number(s.id),
    invoiceNumber: String(s.invoice_number),
    customerName: String(s.customer_name),
    customerPhone: String(s.customer_phone || ''),
    paymentMethod: String(s.payment_method) as 'Cash' | 'Card' | 'Transfer',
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

  // Merge duplicate productIds
  const consolidated = new Map<number, number>();
  for (const item of rawItems) {
    const pid = Number(item.productId);
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(pid) || qty <= 0) {
      res.status(400).json({ error: 'Each line item must have a valid product and positive quantity.' });
      return;
    }
    consolidated.set(pid, (consolidated.get(pid) || 0) + qty);
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const countRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM sales').get() as { max_id: number };
    const nextNum = Number(countRow.max_id) + 1;
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(nextNum).padStart(4, '0')}`;

    let subtotal = 0;
    const preparedLines: Array<{
      productId: number;
      name: string;
      sku: string;
      qty: number;
      prevQty: number;
      unitPrice: number;
      lineTotal: number;
    }> = [];

    for (const [pid, qty] of consolidated.entries()) {
      const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(pid) as Record<string, unknown> | undefined;
      if (!prod) {
        throw new Error(`Product #${pid} no longer exists.`);
      }
      const available = Number(prod.quantity);
      if (available < qty) {
        throw new Error(`Insufficient stock for "${String(prod.name)}": requested ${qty}, available ${available}.`);
      }
      const unitPrice = Number(prod.sale_price);
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal += lineTotal;
      preparedLines.push({
        productId: pid,
        name: String(prod.name),
        sku: String(prod.sku),
        qty,
        prevQty: available,
        unitPrice,
        lineTotal,
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    const appliedDiscount = Math.min(discount, subtotal);
    const total = Number((subtotal - appliedDiscount).toFixed(2));

    const saleRes = db
      .prepare(
        `INSERT INTO sales (invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        invoiceNumber,
        customerName,
        customerPhone,
        paymentMethod,
        subtotal,
        appliedDiscount,
        total,
        notes,
        user.id,
        user.fullName,
        now
      );

    const saleId = Number(saleRes.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const updateStock = db.prepare(`UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?`);
    const insertMovement = db.prepare(
      `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const line of preparedLines) {
      insertItem.run(saleId, line.productId, line.name, line.sku, line.qty, line.unitPrice, line.lineTotal);
      const newQty = line.prevQty - line.qty;
      updateStock.run(newQty, now, line.productId);
      insertMovement.run(
        line.productId,
        line.name,
        line.sku,
        -line.qty,
        line.prevQty,
        newQty,
        invoiceNumber,
        `Sold to ${customerName}`,
        user.id,
        user.fullName,
        now
      );
    }

    logActivity(
      user,
      'Create Sale',
      'sale',
      invoiceNumber,
      `Invoiced ${customerName} (${preparedLines.length} item${preparedLines.length === 1 ? '' : 's'}) for $${total.toFixed(2)} via ${paymentMethod}`,
      now
    );

    db.exec('COMMIT;');

    const createdSale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId) as Record<string, unknown>;
    const createdItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId) as Array<Record<string, unknown>>;
    res.status(201).json({
      sale: {
        id: Number(createdSale.id),
        invoiceNumber: String(createdSale.invoice_number),
        customerName: String(createdSale.customer_name),
        customerPhone: String(createdSale.customer_phone || ''),
        paymentMethod: String(createdSale.payment_method) as 'Cash' | 'Card' | 'Transfer',
        subtotal: Number(createdSale.subtotal),
        discount: Number(createdSale.discount),
        total: Number(createdSale.total),
        notes: String(createdSale.notes || ''),
        createdBy: createdSale.created_by !== null ? Number(createdSale.created_by) : null,
        createdByName: String(createdSale.created_by_name),
        createdAt: String(createdSale.created_at),
        items: createdItems.map((it) => ({
          id: Number(it.id),
          saleId: Number(it.sale_id),
          productId: it.product_id !== null ? Number(it.product_id) : null,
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
    const msg = (err as Error).message || 'Failed to record sale';
    res.status(msg.includes('Insufficient stock') || msg.includes('longer exists') ? 400 : 500).json({ error: msg });
  }
});

// Purchases (Admin only)
app.get('/api/purchases', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(`SELECT * FROM purchases ORDER BY created_at DESC, id DESC LIMIT 100`)
    .all() as Array<Record<string, unknown>>;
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

app.post('/api/purchases', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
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
    const sup = db.prepare('SELECT name FROM suppliers WHERE id = ?').get(supplierId) as { name: string } | undefined;
    if (!sup) {
      res.status(400).json({ error: 'Selected supplier was not found.' });
      return;
    }
    supplierName = sup.name;
  }

  const now = new Date().toISOString();
  const user = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM purchases').get() as { max_id: number };
    const referenceNumber = customRef || `PO-${new Date().getFullYear()}-${String(Number(maxRow.max_id) + 1).padStart(4, '0')}`;

    const dupRef = db.prepare('SELECT id FROM purchases WHERE reference_number = ?').get(referenceNumber);
    if (dupRef) {
      throw new Error(`Reference number "${referenceNumber}" already exists.`);
    }

    let totalCost = 0;
    const preparedLines: Array<{
      productId: number;
      name: string;
      sku: string;
      qty: number;
      prevQty: number;
      unitCost: number;
      lineTotal: number;
    }> = [];

    for (const item of rawItems) {
      const pid = Number(item.productId);
      const qty = Math.floor(Number(item.quantity));
      const unitCost = Number(item.unitCost);
      if (!Number.isFinite(pid) || qty <= 0 || !Number.isFinite(unitCost) || unitCost < 0) {
        throw new Error('Each item must have a valid product, positive quantity, and non-negative unit cost.');
      }
      const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(pid) as Record<string, unknown> | undefined;
      if (!prod) {
        throw new Error(`Product #${pid} was not found.`);
      }
      const lineTotal = Number((qty * unitCost).toFixed(2));
      totalCost += lineTotal;
      preparedLines.push({
        productId: pid,
        name: String(prod.name),
        sku: String(prod.sku),
        qty,
        prevQty: Number(prod.quantity),
        unitCost,
        lineTotal,
      });
    }

    totalCost = Number(totalCost.toFixed(2));
    const purchaseRes = db
      .prepare(
        `INSERT INTO purchases (reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(referenceNumber, supplierId, supplierName, totalCost, notes, user.id, user.fullName, now);

    const purchaseId = Number(purchaseRes.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const updateProd = db.prepare(
      `UPDATE products SET quantity = quantity + ?, cost_price = ?, updated_at = ? WHERE id = ?`
    );
    const insertMovement = db.prepare(
      `INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Track cumulative qty if same product appears twice in one PO
    const runningQty = new Map<number, number>();
    for (const line of preparedLines) {
      insertItem.run(purchaseId, line.productId, line.name, line.sku, line.qty, line.unitCost, line.lineTotal);
      const currentPrev = runningQty.get(line.productId) ?? line.prevQty;
      const newQty = currentPrev + line.qty;
      runningQty.set(line.productId, newQty);
      updateProd.run(line.qty, line.unitCost, now, line.productId);
      insertMovement.run(
        line.productId,
        line.name,
        line.sku,
        line.qty,
        currentPrev,
        newQty,
        referenceNumber,
        `Received from ${supplierName}`,
        user.id,
        user.fullName,
        now
      );
    }

    logActivity(
      user,
      'Record Purchase',
      'purchase',
      referenceNumber,
      `Received ${preparedLines.length} line item${preparedLines.length === 1 ? '' : 's'} from ${supplierName} ($${totalCost.toFixed(2)})`,
      now
    );

    db.exec('COMMIT;');

    const created = db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId) as Record<string, unknown>;
    const createdItems = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ?').all(purchaseId) as Array<Record<string, unknown>>;
    res.status(201).json({
      purchase: {
        id: Number(created.id),
        referenceNumber: String(created.reference_number),
        supplierId: created.supplier_id !== null ? Number(created.supplier_id) : null,
        supplierName: String(created.supplier_name),
        totalCost: Number(created.total_cost),
        notes: String(created.notes || ''),
        createdBy: created.created_by !== null ? Number(created.created_by) : null,
        createdByName: String(created.created_by_name),
        createdAt: String(created.created_at),
        items: createdItems.map((it) => ({
          id: Number(it.id),
          purchaseId: Number(it.purchase_id),
          productId: it.product_id !== null ? Number(it.product_id) : null,
          productName: String(it.product_name),
          sku: String(it.sku),
          quantity: Number(it.quantity),
          unitCost: Number(it.unit_cost),
          lineTotal: Number(it.line_total),
        })),
      },
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    const msg = (err as Error).message || 'Failed to record purchase';
    res.status(400).json({ error: msg });
  }
});

// Users (Admin only)
app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY role ASC, full_name ASC').all() as Array<Record<string, unknown>>;
  res.json({ users: rows.map(mapUserRow) });
});

app.post('/api/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'administrator' ? 'administrator' : 'cashier';

  if (!username || !fullName || password.length < 4) {
    res.status(400).json({ error: 'Username, full name, and a password (min 4 characters) are required.' });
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
      `INSERT INTO users (username, full_name, email, password_hash, role, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    )
    .run(username, fullName, email, hashPassword(password), role, now);

  const newId = Number(result.lastInsertRowid);
  logActivity(req.authUser!, 'Create User', 'user', newId, `Created ${role} account "${username}" (${fullName})`, now);
  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(newId) as Record<string, unknown>;
  res.status(201).json({ user: mapUserRow(created) });
});

app.put('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const fullName = String(req.body?.fullName ?? existing.full_name).trim();
  const email = String(req.body?.email ?? existing.email).trim();
  const role =
    req.body?.role === 'administrator' || req.body?.role === 'cashier'
      ? req.body.role
      : (existing.role as 'administrator' | 'cashier');
  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(existing.active);
  const newPassword = typeof req.body?.password === 'string' && req.body.password.length > 0 ? req.body.password : null;

  if (id === req.authUser!.id && (!active || role !== 'administrator')) {
    res.status(400).json({ error: 'You cannot deactivate or demote your own active administrator account.' });
    return;
  }
  if (!fullName) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (newPassword && newPassword.length < 4) {
    res.status(400).json({ error: 'Password must be at least 4 characters.' });
    return;
  }

  const passwordHash = newPassword ? hashPassword(newPassword) : String(existing.password_hash);
  db.prepare(
    `UPDATE users SET full_name = ?, email = ?, role = ?, active = ?, password_hash = ? WHERE id = ?`
  ).run(fullName, email, role, active, passwordHash, id);

  if (!active) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }

  logActivity(req.authUser!, 'Update User', 'user', id, `Updated ${String(existing.username)} (role: ${role}, active: ${Boolean(active)})`);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ user: mapUserRow(updated) });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (id === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot delete your own account while signed in.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logActivity(req.authUser!, 'Delete User', 'user', id, `Deleted account "${String(existing.username)}"`);
  res.json({ ok: true });
});

// History (Stock movements & Activity logs)
app.get('/api/history', requireAuth, (req, res) => {
  const movementType = String(req.query.movementType || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  let movSql = `SELECT * FROM stock_movements WHERE 1 = 1`;
  const movParams: string[] = [];
  if (movementType && movementType !== 'all') {
    movSql += ` AND movement_type = ?`;
    movParams.push(movementType);
  }
  if (q) {
    movSql += ` AND (LOWER(product_name) LIKE ? OR LOWER(sku) LIKE ? OR LOWER(reference) LIKE ? OR LOWER(user_name) LIKE ?)`;
    const like = `%${q}%`;
    movParams.push(like, like, like, like);
  }
  movSql += ` ORDER BY created_at DESC, id DESC LIMIT 200`;

  const movementRows = db.prepare(movSql).all(...movParams) as Array<Record<string, unknown>>;

  let actSql = `SELECT * FROM activity_logs WHERE 1 = 1`;
  const actParams: string[] = [];
  if (q) {
    actSql += ` AND (LOWER(user_name) LIKE ? OR LOWER(action) LIKE ? OR LOWER(details) LIKE ? OR LOWER(entity_id) LIKE ?)`;
    const like = `%${q}%`;
    actParams.push(like, like, like, like);
  }
  actSql += ` ORDER BY created_at DESC, id DESC LIMIT 200`;
  const activityRows = db.prepare(actSql).all(...actParams) as Array<Record<string, unknown>>;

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

// Backup & Restore (Admin only)
function sqlEscape(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

app.get('/api/backup/export', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const format = String(req.query.format || 'json').toLowerCase();
  const suppliers = db.prepare('SELECT * FROM suppliers ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const products = db.prepare('SELECT * FROM products ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const sales = db.prepare('SELECT * FROM sales ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const saleItems = db.prepare('SELECT * FROM sale_items ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const purchases = db.prepare('SELECT * FROM purchases ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const purchaseItems = db.prepare('SELECT * FROM purchase_items ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const stockMovements = db.prepare('SELECT * FROM stock_movements ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const activityLogs = db.prepare('SELECT * FROM activity_logs ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const users = db
    .prepare('SELECT id, username, full_name, email, password_hash, role, active, created_at FROM users ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;

  const now = new Date().toISOString();
  logActivity(req.authUser!, 'Export Backup', 'backup', format.toUpperCase(), `Exported ${format.toUpperCase()} backup snapshot`, now);

  if (format === 'sql') {
    const lines: string[] = [
      `-- StockLedger SQL Backup`,
      `-- Exported at: ${now}`,
      `-- Exported by: ${req.authUser!.fullName}`,
      ``,
    ];
    const dumpTable = (table: string, rows: Array<Record<string, unknown>>) => {
      if (rows.length === 0) return;
      lines.push(`-- Table: ${table}`);
      const cols = Object.keys(rows[0]);
      for (const r of rows) {
        const vals = cols.map((c) => sqlEscape(r[c])).join(', ');
        lines.push(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${vals});`);
      }
      lines.push('');
    };
    dumpTable('suppliers', suppliers);
    dumpTable('products', products);
    dumpTable('sales', sales);
    dumpTable('sale_items', saleItems);
    dumpTable('purchases', purchases);
    dumpTable('purchase_items', purchaseItems);
    dumpTable('stock_movements', stockMovements);
    dumpTable('activity_logs', activityLogs);

    res.setHeader('Content-Type', 'application/sql');
    res.setHeader('Content-Disposition', `attachment; filename="stockledger-backup-${now.slice(0, 10)}.sql"`);
    res.send(lines.join('\n'));
    return;
  }

  res.json({
    version: 1,
    exportedAt: now,
    exportedBy: req.authUser!.fullName,
    data: {
      suppliers,
      products,
      sales,
      saleItems,
      purchases,
      purchaseItems,
      stockMovements,
      activityLogs,
      users,
    },
  });
});

app.post('/api/backup/restore', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object' || !payload.data) {
    res.status(400).json({ error: 'Invalid backup file format.' });
    return;
  }

  const data = payload.data as Record<string, Array<Record<string, unknown>>>;
  if (!Array.isArray(data.products) || !Array.isArray(data.suppliers)) {
    res.status(400).json({ error: 'Backup file is missing required inventory or supplier tables.' });
    return;
  }

  const now = new Date().toISOString();
  const currentUser = req.authUser!;

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      DELETE FROM sale_items;
      DELETE FROM sales;
      DELETE FROM purchase_items;
      DELETE FROM purchases;
      DELETE FROM stock_movements;
      DELETE FROM activity_logs;
      DELETE FROM products;
      DELETE FROM suppliers;
    `);

    if (Array.isArray(data.users) && data.users.length > 0) {
      db.exec(`DELETE FROM sessions; DELETE FROM users;`);
      const insUser = db.prepare(
        `INSERT INTO users (id, username, full_name, email, password_hash, role, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const u of data.users) {
        insUser.run(
          Number(u.id),
          String(u.username),
          String(u.full_name),
          String(u.email || ''),
          String(u.password_hash),
          u.role === 'administrator' ? 'administrator' : 'cashier',
          u.active ? 1 : 0,
          String(u.created_at || now)
        );
      }
      // Re-create current session so the admin stays signed in if user exists
      const stillExists = db.prepare('SELECT id FROM users WHERE id = ?').get(currentUser.id) as { id: number } | undefined;
      if (stillExists && req.sessionToken) {
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        db.prepare('INSERT OR REPLACE INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
          req.sessionToken,
          currentUser.id,
          expiresAt,
          now
        );
      }
    }

    const insSupplier = db.prepare(
      `INSERT INTO suppliers (id, name, contact_person, phone, email, address, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of data.suppliers || []) {
      insSupplier.run(
        Number(s.id),
        String(s.name),
        String(s.contact_person || ''),
        String(s.phone || ''),
        String(s.email || ''),
        String(s.address || ''),
        String(s.notes || ''),
        String(s.created_at || now)
      );
    }

    const insProduct = db.prepare(
      `INSERT INTO products (id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of data.products || []) {
      insProduct.run(
        Number(p.id),
        String(p.sku),
        String(p.name),
        String(p.category || 'General'),
        String(p.unit || 'pcs'),
        Number(p.cost_price ?? 0),
        Number(p.sale_price ?? 0),
        Number(p.quantity ?? 0),
        Number(p.min_stock ?? 5),
        p.supplier_id !== null && p.supplier_id !== undefined ? Number(p.supplier_id) : null,
        String(p.updated_at || now),
        String(p.created_at || now)
      );
    }

    const insSale = db.prepare(
      `INSERT INTO sales (id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of data.sales || []) {
      insSale.run(
        Number(s.id),
        String(s.invoice_number),
        String(s.customer_name || 'Walk-in Customer'),
        String(s.customer_phone || ''),
        String(s.payment_method || 'Cash'),
        Number(s.subtotal ?? 0),
        Number(s.discount ?? 0),
        Number(s.total ?? 0),
        String(s.notes || ''),
        s.created_by !== null && s.created_by !== undefined ? Number(s.created_by) : null,
        String(s.created_by_name || 'System'),
        String(s.created_at || now)
      );
    }

    const insSaleItem = db.prepare(
      `INSERT INTO sale_items (id, sale_id, product_id, product_name, sku, quantity, unit_price, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const it of data.saleItems || []) {
      insSaleItem.run(
        Number(it.id),
        Number(it.sale_id),
        it.product_id !== null && it.product_id !== undefined ? Number(it.product_id) : null,
        String(it.product_name),
        String(it.sku),
        Number(it.quantity),
        Number(it.unit_price),
        Number(it.line_total)
      );
    }

    const insPurchase = db.prepare(
      `INSERT INTO purchases (id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of data.purchases || []) {
      insPurchase.run(
        Number(p.id),
        String(p.reference_number),
        p.supplier_id !== null && p.supplier_id !== undefined ? Number(p.supplier_id) : null,
        String(p.supplier_name || 'Direct Stock Receipt'),
        Number(p.total_cost ?? 0),
        String(p.notes || ''),
        p.created_by !== null && p.created_by !== undefined ? Number(p.created_by) : null,
        String(p.created_by_name || 'System'),
        String(p.created_at || now)
      );
    }

    const insPurchaseItem = db.prepare(
      `INSERT INTO purchase_items (id, purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const it of data.purchaseItems || []) {
      insPurchaseItem.run(
        Number(it.id),
        Number(it.purchase_id),
        it.product_id !== null && it.product_id !== undefined ? Number(it.product_id) : null,
        String(it.product_name),
        String(it.sku),
        Number(it.quantity),
        Number(it.unit_cost),
        Number(it.line_total)
      );
    }

    const insMov = db.prepare(
      `INSERT INTO stock_movements (id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of data.stockMovements || []) {
      insMov.run(
        Number(m.id),
        m.product_id !== null && m.product_id !== undefined ? Number(m.product_id) : null,
        String(m.product_name),
        String(m.sku),
        String(m.movement_type),
        Number(m.quantity_change),
        Number(m.previous_qty),
        Number(m.new_qty),
        String(m.reference || ''),
        String(m.note || ''),
        m.user_id !== null && m.user_id !== undefined ? Number(m.user_id) : null,
        String(m.user_name || 'System'),
        String(m.created_at || now)
      );
    }

    const insAct = db.prepare(
      `INSERT INTO activity_logs (id, user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const a of data.activityLogs || []) {
      insAct.run(
        Number(a.id),
        a.user_id !== null && a.user_id !== undefined ? Number(a.user_id) : null,
        String(a.user_name || 'System'),
        String(a.user_role || 'administrator'),
        String(a.action),
        String(a.entity_type),
        String(a.entity_id || ''),
        String(a.details || ''),
        String(a.created_at || now)
      );
    }

    logActivity(
      currentUser,
      'Restore Backup',
      'backup',
      'JSON',
      `Restored ${(data.products || []).length} products, ${(data.suppliers || []).length} suppliers, ${(data.sales || []).length} sales`,
      now
    );

    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('COMMIT;');
    res.json({
      ok: true,
      restored: {
        products: (data.products || []).length,
        suppliers: (data.suppliers || []).length,
        sales: (data.sales || []).length,
        purchases: (data.purchases || []).length,
      },
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    db.exec('PRAGMA foreign_keys = ON;');
    res.status(400).json({ error: (err as Error).message || 'Failed to restore backup' });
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
