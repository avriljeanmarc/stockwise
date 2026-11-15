<?php
declare(strict_types=1);

// Database configuration (override via environment variables or edit directly for XAMPP/cPanel)
define('DB_HOST', getenv('DB_HOST') ?: '127.0.0.1');
define('DB_PORT', getenv('DB_PORT') ?: '3306');
define('DB_NAME', getenv('DB_NAME') ?: 'stockledger');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') ?: '');

function get_pdo(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        DB_HOST,
        DB_PORT,
        DB_NAME
    );

    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}

function now_mysql(): string
{
    return gmdate('Y-m-d H:i:s');
}

function seed_if_empty(PDO $pdo): void
{
    $count = (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    if ($count > 0) {
        return;
    }

    $pdo->beginTransaction();
    try {
        $now = now_mysql();

        $insUser = $pdo->prepare(
            'INSERT INTO users (username, full_name, email, password_hash, role, active, created_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)'
        );
        $insUser->execute(['admin', 'Elena Vance', 'elena@stockledger.local', password_hash('admin123', PASSWORD_DEFAULT), 'administrator', $now]);
        $adminId = (int) $pdo->lastInsertId();

        $insUser->execute(['cashier', 'Marcus Chen', 'marcus@stockledger.local', password_hash('cashier123', PASSWORD_DEFAULT), 'cashier', $now]);
        $cashierId = (int) $pdo->lastInsertId();

        $insSup = $pdo->prepare(
            'INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $insSup->execute(['Pacific Hardware Supply', 'David Park', '+1 (415) 555-0142', 'orders@pacifichardware.com', '480 Industrial Way, Oakland, CA', 'Primary fastener & tool distributor. Net-30 terms.', $now]);
        $sup1 = (int) $pdo->lastInsertId();

        $insSup->execute(['Apex Packaging Co.', 'Sonia Alvarez', '+1 (312) 555-0198', 'sales@apexpackaging.io', '920 Commerce Blvd, Chicago, IL', 'Corrugated boxes, labels, and thermal rolls.', $now]);
        $sup2 = (int) $pdo->lastInsertId();

        $insSup->execute(['Northern Tech Components', 'Liam O\'Connor', '+1 (206) 555-0175', 'supply@northerntech.co', '112 Harbor Ave, Seattle, WA', 'Barcode scanners, scales, and USB peripherals.', $now]);
        $sup3 = (int) $pdo->lastInsertId();

        $insSup->execute(['Metro Office & Retail', 'Hannah Kim', '+1 (646) 555-0119', 'accounts@metroretail.com', '77 Mercer St, New York, NY', 'Point-of-sale accessories and stationery.', $now]);
        $sup4 = (int) $pdo->lastInsertId();

        $products = [
            ['ELC-1042', 'Wireless 2D Barcode Scanner', 'Electronics', 'unit', 42.00, 79.00, 18, 6, $sup3],
            ['ELC-1088', 'Thermal Receipt Printer 80mm', 'Electronics', 'unit', 88.00, 149.00, 4, 5, $sup3],
            ['PKG-2010', 'Thermal Label Roll (1000ct)', 'Packaging', 'roll', 6.50, 14.00, 64, 15, $sup2],
            ['PKG-2045', 'Kraft Shipping Box 12x10x6', 'Packaging', 'pack', 18.00, 34.00, 28, 10, $sup2],
            ['HDW-3012', 'Stainless Steel Shelving Bracket', 'Hardware', 'pair', 9.20, 19.50, 42, 12, $sup1],
            ['HDW-3077', 'Heavy-Duty Utility Knife Set', 'Hardware', 'set', 7.50, 16.00, 3, 8, $sup1],
            ['OFF-4015', 'Cash Drawer Insert Tray (5-Bill)', 'Office', 'unit', 22.00, 45.00, 11, 4, $sup4],
            ['OFF-4090', 'Carbonless Invoice Book (3-Part)', 'Office', 'book', 4.80, 11.50, 0, 10, $sup4],
            ['ELC-1120', 'Digital Bench Scale 30kg', 'Electronics', 'unit', 54.00, 98.00, 9, 4, $sup3],
            ['PKG-2110', 'Tamper-Evident Security Tape', 'Packaging', 'roll', 5.00, 12.00, 35, 12, $sup2],
        ];

        $insProd = $pdo->prepare(
            'INSERT INTO products (sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $insMov = $pdo->prepare(
            'INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );

        foreach ($products as $p) {
            $insProd->execute([$p[0], $p[1], $p[2], $p[3], $p[4], $p[5], $p[6], $p[7], $p[8], $now, $now]);
            $pid = (int) $pdo->lastInsertId();
            $insMov->execute([$pid, $p[1], $p[0], 'initial', $p[6], 0, $p[6], 'INIT-SEED', 'Opening inventory balance', $adminId, 'Elena Vance', $now]);
        }

        $pdo->prepare(
            'INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$adminId, 'Elena Vance', 'administrator', 'System Seed', 'system', 'INIT', 'Initialized starter catalog and accounts', $now]);

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}
