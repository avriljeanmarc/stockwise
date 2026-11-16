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

        // Companies
        $insComp = $pdo->prepare(
            'INSERT INTO companies (name, code, email, phone, address, active, created_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)'
        );
        $insComp->execute(['Apex Retail & Hardware', 'APEX', 'ops@apexretail.local', '+1 (415) 555-0100', '480 Market St, San Francisco, CA', $now]);
        $comp1 = (int) $pdo->lastInsertId();

        $insComp->execute(['BlueWave Pharmacy & Care', 'BLUEWAVE', 'hello@bluewavecare.local', '+1 (206) 555-0240', '210 Pine St, Seattle, WA', $now]);
        $comp2 = (int) $pdo->lastInsertId();

        // Users: Master Admin + Company 1 (Admin & Cashier) + Company 2 (Admin & Cashier)
        $insUser = $pdo->prepare(
            'INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
        );
        $insUser->execute([null, 'master', 'Elena Vance', 'master@stockledger.local', password_hash('master123', PASSWORD_DEFAULT), 'master_admin', $now]);
        $masterId = (int) $pdo->lastInsertId();

        $insUser->execute([$comp1, 'admin', 'Daniel Brooks', 'daniel@apexretail.local', password_hash('admin123', PASSWORD_DEFAULT), 'administrator', $now]);
        $apexAdminId = (int) $pdo->lastInsertId();

        $insUser->execute([$comp1, 'cashier', 'Marcus Chen', 'marcus@apexretail.local', password_hash('cashier123', PASSWORD_DEFAULT), 'cashier', $now]);

        $insUser->execute([$comp2, 'blueadmin', 'Sophia Patel', 'sophia@bluewavecare.local', password_hash('blue123', PASSWORD_DEFAULT), 'administrator', $now]);
        $blueAdminId = (int) $pdo->lastInsertId();

        $insUser->execute([$comp2, 'bluecashier', 'Noah Alvarez', 'noah@bluewavecare.local', password_hash('blue123', PASSWORD_DEFAULT), 'cashier', $now]);

        // Suppliers
        $insSup = $pdo->prepare(
            'INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $insSup->execute([$comp1, 'Pacific Hardware Supply', 'David Park', '+1 (415) 555-0142', 'orders@pacifichardware.com', '480 Industrial Way, Oakland, CA', 'Net-30 terms', $now]);
        $s1 = (int) $pdo->lastInsertId();
        $insSup->execute([$comp1, 'Apex Packaging Co.', 'Sonia Alvarez', '+1 (312) 555-0198', 'sales@apexpackaging.io', '920 Commerce Blvd, Chicago, IL', 'Corrugated boxes & thermal rolls', $now]);
        $s2 = (int) $pdo->lastInsertId();

        $insSup->execute([$comp2, 'MedCore Wholesale', 'Claire Lin', '+1 (503) 555-0188', 'orders@medcore.co', '88 Cedar Ave, Portland, OR', 'Medical & clinic consumables', $now]);
        $s3 = (int) $pdo->lastInsertId();
        $insSup->execute([$comp2, 'Cascade Pharma Logistics', 'Owen Reid', '+1 (206) 555-0162', 'supply@cascadepharma.io', '14 Harbor Blvd, Tacoma, WA', 'Cold-chain & OTC packaging', $now]);
        $s4 = (int) $pdo->lastInsertId();

        // Products
        $insProd = $pdo->prepare(
            'INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $insMov = $pdo->prepare(
            'INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
             VALUES (?, ?, ?, ?, "initial", ?, 0, ?, "INIT-SEED", "Opening inventory balance", ?, ?, ?)'
        );

        $apexProducts = [
            ['ELC-1042', 'Wireless 2D Barcode Scanner', 'Electronics', 'unit', 42.00, 79.00, 18, 6, $s1],
            ['ELC-1088', 'Thermal Receipt Printer 80mm', 'Electronics', 'unit', 88.00, 149.00, 4, 5, $s1],
            ['PKG-2010', 'Thermal Label Roll (1000ct)', 'Packaging', 'roll', 6.50, 14.00, 64, 15, $s2],
            ['HDW-3077', 'Heavy-Duty Utility Knife Set', 'Hardware', 'set', 7.50, 16.00, 3, 8, $s1],
            ['OFF-4090', 'Carbonless Invoice Book (3-Part)', 'Office', 'book', 4.80, 11.50, 0, 10, $s2],
            ['ELC-1120', 'Digital Bench Scale 30kg', 'Electronics', 'unit', 54.00, 98.00, 9, 4, $s1],
        ];
        foreach ($apexProducts as $p) {
            $insProd->execute([$comp1, $p[0], $p[1], $p[2], $p[3], $p[4], $p[5], $p[6], $p[7], $p[8], $now, $now]);
            $pid = (int) $pdo->lastInsertId();
            $insMov->execute([$comp1, $pid, $p[1], $p[0], $p[6], $p[6], $apexAdminId, 'Daniel Brooks', $now]);
        }

        $blueProducts = [
            ['MED-5001', 'Digital Infrared Thermometer', 'Diagnostics', 'unit', 16.00, 34.00, 22, 6, $s3],
            ['MED-5014', 'Nitrile Exam Gloves (Box 100)', 'Supplies', 'box', 5.50, 13.00, 4, 10, $s3],
            ['OTC-6020', 'Sterile First Aid Kit Pro', 'First Aid', 'kit', 19.00, 42.00, 15, 5, $s4],
            ['OTC-6055', 'Antiseptic Hand Gel 500ml', 'Hygiene', 'bottle', 3.20, 8.50, 0, 12, $s4],
        ];
        foreach ($blueProducts as $p) {
            $insProd->execute([$comp2, $p[0], $p[1], $p[2], $p[3], $p[4], $p[5], $p[6], $p[7], $p[8], $now, $now]);
            $pid = (int) $pdo->lastInsertId();
            $insMov->execute([$comp2, $pid, $p[1], $p[0], $p[6], $p[6], $blueAdminId, 'Sophia Patel', $now]);
        }

        $pdo->prepare(
            'INSERT INTO activity_logs (company_id, user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([null, $masterId, 'Elena Vance', 'master_admin', 'Platform Seed', 'system', 'INIT', 'Initialized multi-company platform with 2 companies', $now]);

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}
