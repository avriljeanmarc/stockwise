<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function json_out($data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function get_json_body(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function get_bearer_token(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!$header && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    if (stripos($header, 'Bearer ') === 0) {
        return trim(substr($header, 7));
    }
    return null;
}

function map_user(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'username' => (string) $row['username'],
        'fullName' => (string) $row['full_name'],
        'email' => (string) ($row['email'] ?? ''),
        'role' => (string) $row['role'],
        'active' => (bool) $row['active'],
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
}

function map_product(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'sku' => (string) $row['sku'],
        'name' => (string) $row['name'],
        'category' => (string) $row['category'],
        'unit' => (string) $row['unit'],
        'costPrice' => (float) $row['cost_price'],
        'salePrice' => (float) $row['sale_price'],
        'quantity' => (int) $row['quantity'],
        'minStock' => (int) $row['min_stock'],
        'supplierId' => $row['supplier_id'] !== null ? (int) $row['supplier_id'] : null,
        'supplierName' => $row['supplier_name'] ?? null,
        'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
}

function map_supplier(array $row): array
{
    $out = [
        'id' => (int) $row['id'],
        'name' => (string) $row['name'],
        'contactPerson' => (string) ($row['contact_person'] ?? ''),
        'phone' => (string) ($row['phone'] ?? ''),
        'email' => (string) ($row['email'] ?? ''),
        'address' => (string) ($row['address'] ?? ''),
        'notes' => (string) ($row['notes'] ?? ''),
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
    if (isset($row['product_count'])) {
        $out['productCount'] = (int) $row['product_count'];
    }
    return $out;
}

function log_activity(PDO $pdo, array $user, string $action, string $entityType, $entityId, string $details): void
{
    $pdo->prepare(
        'INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $user['id'],
        $user['fullName'],
        $user['role'],
        $action,
        $entityType,
        (string) $entityId,
        $details,
        now_mysql(),
    ]);
}

function require_auth(PDO $pdo): array
{
    $token = get_bearer_token();
    if (!$token) {
        json_out(['error' => 'Authentication required'], 401);
    }

    $stmt = $pdo->prepare(
        'SELECT u.*, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?'
    );
    $stmt->execute([$token]);
    $row = $stmt->fetch();

    if (!$row) {
        json_out(['error' => 'Invalid or expired session'], 401);
    }
    if (strtotime((string) $row['expires_at']) < time()) {
        $pdo->prepare('DELETE FROM sessions WHERE token = ?')->execute([$token]);
        json_out(['error' => 'Session expired. Please sign in again.'], 401);
    }
    if (!(bool) $row['active']) {
        json_out(['error' => 'Account is deactivated.'], 403);
    }

    return ['user' => map_user($row), 'token' => $token];
}

function require_admin(array $user): void
{
    if (($user['role'] ?? '') !== 'administrator') {
        json_out(['error' => 'Administrator permission required for this action.'], 403);
    }
}

function resolve_route(): string
{
    if (!empty($_GET['route'])) {
        return trim((string) $_GET['route'], '/');
    }
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $path = preg_replace('#^.*/api(?:\.php)?/?#', '', $path);
    return trim((string) $path, '/');
}

try {
    $pdo = get_pdo();
    seed_if_empty($pdo);

    $method = $_SERVER['REQUEST_METHOD'];
    $route = resolve_route();
    $parts = $route === '' ? [] : explode('/', $route);

    // Health
    if ($route === 'health') {
        json_out(['ok' => true, 'engine' => 'php-mysql']);
    }

    // Auth: Login
    if ($route === 'auth/login' && $method === 'POST') {
        $body = get_json_body();
        $username = strtolower(trim((string) ($body['username'] ?? '')));
        $password = (string) ($body['password'] ?? '');
        if (!$username || !$password) {
            json_out(['error' => 'Username and password are required.'], 400);
        }

        $stmt = $pdo->prepare('SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? LIMIT 1');
        $stmt->execute([$username, $username]);
        $row = $stmt->fetch();

        if (!$row || !password_verify($password, (string) $row['password_hash'])) {
            json_out(['error' => 'Invalid username or password.'], 401);
        }
        if (!(bool) $row['active']) {
            json_out(['error' => 'This user account is inactive.'], 403);
        }

        $token = bin2hex(random_bytes(32));
        $now = now_mysql();
        $expires = gmdate('Y-m-d H:i:s', time() + 7 * 86400);

        $pdo->prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$token, (int) $row['id'], $expires, $now]);

        $user = map_user($row);
        log_activity($pdo, $user, 'Sign In', 'auth', $user['id'], 'Signed in as ' . $user['role']);
        json_out(['token' => $token, 'user' => $user]);
    }

    $auth = require_auth($pdo);
    $user = $auth['user'];
    $token = $auth['token'];

    if ($route === 'auth/logout' && $method === 'POST') {
        $pdo->prepare('DELETE FROM sessions WHERE token = ?')->execute([$token]);
        json_out(['ok' => true]);
    }

    if ($route === 'auth/me' && $method === 'GET') {
        json_out(['user' => $user]);
    }

    // Dashboard
    if ($route === 'dashboard' && $method === 'GET') {
        $summary = $pdo->query(
            'SELECT
               COUNT(*) AS total_products,
               COALESCE(SUM(quantity), 0) AS total_units,
               COALESCE(SUM(quantity * sale_price), 0) AS retail_value,
               COALESCE(SUM(quantity * cost_price), 0) AS cost_value,
               COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count,
               COALESCE(SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count
             FROM products'
        )->fetch();

        $salesSum = $pdo->query('SELECT COUNT(*) AS cnt, COALESCE(SUM(total), 0) AS revenue FROM sales')->fetch();
        $purSum = $pdo->query('SELECT COUNT(*) AS cnt FROM purchases')->fetch();

        $alertRows = $pdo->query(
            'SELECT p.*, s.name AS supplier_name
             FROM products p
             LEFT JOIN suppliers s ON s.id = p.supplier_id
             WHERE p.quantity <= p.min_stock
             ORDER BY p.quantity ASC, p.name ASC
             LIMIT 12'
        )->fetchAll();

        $recentSalesRows = $pdo->query('SELECT * FROM sales ORDER BY created_at DESC, id DESC LIMIT 5')->fetchAll();
        $itemStmt = $pdo->prepare('SELECT * FROM sale_items WHERE sale_id = ?');
        $recentSales = [];
        foreach ($recentSalesRows as $s) {
            $itemStmt->execute([(int) $s['id']]);
            $items = array_map(fn($it) => [
                'id' => (int) $it['id'],
                'saleId' => (int) $it['sale_id'],
                'productId' => $it['product_id'] !== null ? (int) $it['product_id'] : null,
                'productName' => (string) $it['product_name'],
                'sku' => (string) $it['sku'],
                'quantity' => (int) $it['quantity'],
                'unitPrice' => (float) $it['unit_price'],
                'lineTotal' => (float) $it['line_total'],
            ], $itemStmt->fetchAll());

            $recentSales[] = [
                'id' => (int) $s['id'],
                'invoiceNumber' => (string) $s['invoice_number'],
                'customerName' => (string) $s['customer_name'],
                'customerPhone' => (string) ($s['customer_phone'] ?? ''),
                'paymentMethod' => (string) $s['payment_method'],
                'subtotal' => (float) $s['subtotal'],
                'discount' => (float) $s['discount'],
                'total' => (float) $s['total'],
                'notes' => (string) ($s['notes'] ?? ''),
                'createdBy' => $s['created_by'] !== null ? (int) $s['created_by'] : null,
                'createdByName' => (string) $s['created_by_name'],
                'createdAt' => str_replace(' ', 'T', (string) $s['created_at']) . 'Z',
                'items' => $items,
            ];
        }

        $movRows = $pdo->query('SELECT * FROM stock_movements ORDER BY created_at DESC, id DESC LIMIT 6')->fetchAll();
        $recentMovements = array_map(fn($m) => [
            'id' => (int) $m['id'],
            'productId' => $m['product_id'] !== null ? (int) $m['product_id'] : null,
            'productName' => (string) $m['product_name'],
            'sku' => (string) $m['sku'],
            'movementType' => (string) $m['movement_type'],
            'quantityChange' => (int) $m['quantity_change'],
            'previousQty' => (int) $m['previous_qty'],
            'newQty' => (int) $m['new_qty'],
            'reference' => (string) ($m['reference'] ?? ''),
            'note' => (string) ($m['note'] ?? ''),
            'userId' => $m['user_id'] !== null ? (int) $m['user_id'] : null,
            'userName' => (string) $m['user_name'],
            'createdAt' => str_replace(' ', 'T', (string) $m['created_at']) . 'Z',
        ], $movRows);

        $dailySeries = [];
        $sDayStmt = $pdo->prepare('SELECT COALESCE(SUM(total), 0) FROM sales WHERE DATE(created_at) = ?');
        $pDayStmt = $pdo->prepare('SELECT COALESCE(SUM(total_cost), 0) FROM purchases WHERE DATE(created_at) = ?');
        for ($i = 6; $i >= 0; $i--) {
            $day = gmdate('Y-m-d', strtotime("-{$i} days"));
            $sDayStmt->execute([$day]);
            $pDayStmt->execute([$day]);
            $dailySeries[] = [
                'date' => $day,
                'salesTotal' => (float) $sDayStmt->fetchColumn(),
                'purchasesTotal' => (float) $pDayStmt->fetchColumn(),
            ];
        }

        json_out([
            'metrics' => [
                'totalProducts' => (int) $summary['total_products'],
                'totalStockUnits' => (int) $summary['total_units'],
                'inventoryRetailValue' => (float) $summary['retail_value'],
                'inventoryCostValue' => (float) $summary['cost_value'],
                'lowStockCount' => (int) $summary['low_stock_count'],
                'outOfStockCount' => (int) $summary['out_of_stock_count'],
                'totalSalesCount' => (int) $salesSum['cnt'],
                'totalSalesRevenue' => (float) $salesSum['revenue'],
                'recentPurchasesCount' => (int) $purSum['cnt'],
            ],
            'alerts' => array_map('map_product', $alertRows),
            'recentSales' => $recentSales,
            'recentMovements' => $recentMovements,
            'dailySeries' => $dailySeries,
        ]);
    }

    // Products
    if ($parts[0] === 'products') {
        if ($method === 'GET' && count($parts) === 1) {
            $rows = $pdo->query(
                'SELECT p.*, s.name AS supplier_name
                 FROM products p
                 LEFT JOIN suppliers s ON s.id = p.supplier_id
                 ORDER BY p.name ASC'
            )->fetchAll();
            json_out(['products' => array_map('map_product', $rows)]);
        }

        require_admin($user);

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $sku = strtoupper(trim((string) ($body['sku'] ?? '')));
            $name = trim((string) ($body['name'] ?? ''));
            if (!$sku || !$name) {
                json_out(['error' => 'SKU and product name are required.'], 400);
            }
            $dup = $pdo->prepare('SELECT id FROM products WHERE UPPER(sku) = ?');
            $dup->execute([$sku]);
            if ($dup->fetch()) {
                json_out(['error' => "SKU \"{$sku}\" already exists."], 409);
            }

            $category = trim((string) ($body['category'] ?? 'General')) ?: 'General';
            $unit = trim((string) ($body['unit'] ?? 'unit')) ?: 'unit';
            $cost = max(0, (float) ($body['costPrice'] ?? 0));
            $sale = max(0, (float) ($body['salePrice'] ?? 0));
            $qty = max(0, (int) ($body['quantity'] ?? 0));
            $minStock = max(0, (int) ($body['minStock'] ?? 5));
            $supplierId = !empty($body['supplierId']) ? (int) $body['supplierId'] : null;
            $now = now_mysql();

            $pdo->beginTransaction();
            $pdo->prepare(
                'INSERT INTO products (sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([$sku, $name, $category, $unit, $cost, $sale, $qty, $minStock, $supplierId, $now, $now]);
            $newId = (int) $pdo->lastInsertId();

            if ($qty > 0) {
                $pdo->prepare(
                    'INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, "initial", ?, 0, ?, "NEW-SKU", "Initial product stock", ?, ?, ?)'
                )->execute([$newId, $name, $sku, $qty, $qty, $user['id'], $user['fullName'], $now]);
            }
            log_activity($pdo, $user, 'Create Product', 'product', $newId, "Added {$name} ({$sku})");
            $pdo->commit();

            $stmt = $pdo->prepare('SELECT p.*, s.name AS supplier_name FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?');
            $stmt->execute([$newId]);
            json_out(['product' => map_product($stmt->fetch())], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $id = (int) $parts[1];
            $stmt = $pdo->prepare('SELECT * FROM products WHERE id = ?');
            $stmt->execute([$id]);
            $existing = $stmt->fetch();
            if (!$existing) {
                json_out(['error' => 'Product not found.'], 404);
            }

            if ($method === 'PUT') {
                $body = get_json_body();
                $sku = strtoupper(trim((string) ($body['sku'] ?? $existing['sku'])));
                $name = trim((string) ($body['name'] ?? $existing['name']));
                $category = trim((string) ($body['category'] ?? $existing['category'])) ?: 'General';
                $unit = trim((string) ($body['unit'] ?? $existing['unit'])) ?: 'unit';
                $cost = max(0, (float) ($body['costPrice'] ?? $existing['cost_price']));
                $sale = max(0, (float) ($body['salePrice'] ?? $existing['sale_price']));
                $qty = max(0, (int) ($body['quantity'] ?? $existing['quantity']));
                $minStock = max(0, (int) ($body['minStock'] ?? $existing['min_stock']));
                $supplierId = array_key_exists('supplierId', $body)
                    ? ($body['supplierId'] ? (int) $body['supplierId'] : null)
                    : ($existing['supplier_id'] !== null ? (int) $existing['supplier_id'] : null);
                $now = now_mysql();
                $prevQty = (int) $existing['quantity'];

                $pdo->beginTransaction();
                $pdo->prepare(
                    'UPDATE products SET sku=?, name=?, category=?, unit=?, cost_price=?, sale_price=?, quantity=?, min_stock=?, supplier_id=?, updated_at=? WHERE id=?'
                )->execute([$sku, $name, $category, $unit, $cost, $sale, $qty, $minStock, $supplierId, $now, $id]);

                if ($qty !== $prevQty) {
                    $note = trim((string) ($body['adjustmentNote'] ?? '')) ?: 'Manual stock adjustment';
                    $pdo->prepare(
                        'INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                         VALUES (?, ?, ?, "adjustment", ?, ?, ?, "MANUAL-ADJ", ?, ?, ?, ?)'
                    )->execute([$id, $name, $sku, $qty - $prevQty, $prevQty, $qty, $note, $user['id'], $user['fullName'], $now]);
                }
                log_activity($pdo, $user, 'Update Product', 'product', $id, "Updated {$name} ({$sku})");
                $pdo->commit();

                $stmt = $pdo->prepare('SELECT p.*, s.name AS supplier_name FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?');
                $stmt->execute([$id]);
                json_out(['product' => map_product($stmt->fetch())]);
            }

            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM products WHERE id = ?')->execute([$id]);
                log_activity($pdo, $user, 'Delete Product', 'product', $id, 'Deleted ' . $existing['name']);
                json_out(['ok' => true]);
            }
        }
    }

    // Sales
    if ($route === 'sales') {
        if ($method === 'GET') {
            $rows = $pdo->query('SELECT * FROM sales ORDER BY created_at DESC, id DESC LIMIT 100')->fetchAll();
            $itemStmt = $pdo->prepare('SELECT * FROM sale_items WHERE sale_id = ?');
            $sales = [];
            foreach ($rows as $s) {
                $itemStmt->execute([(int) $s['id']]);
                $sales[] = [
                    'id' => (int) $s['id'],
                    'invoiceNumber' => (string) $s['invoice_number'],
                    'customerName' => (string) $s['customer_name'],
                    'customerPhone' => (string) ($s['customer_phone'] ?? ''),
                    'paymentMethod' => (string) $s['payment_method'],
                    'subtotal' => (float) $s['subtotal'],
                    'discount' => (float) $s['discount'],
                    'total' => (float) $s['total'],
                    'notes' => (string) ($s['notes'] ?? ''),
                    'createdBy' => $s['created_by'] !== null ? (int) $s['created_by'] : null,
                    'createdByName' => (string) $s['created_by_name'],
                    'createdAt' => str_replace(' ', 'T', (string) $s['created_at']) . 'Z',
                    'items' => array_map(fn($it) => [
                        'id' => (int) $it['id'],
                        'saleId' => (int) $it['sale_id'],
                        'productId' => $it['product_id'] !== null ? (int) $it['product_id'] : null,
                        'productName' => (string) $it['product_name'],
                        'sku' => (string) $it['sku'],
                        'quantity' => (int) $it['quantity'],
                        'unitPrice' => (float) $it['unit_price'],
                        'lineTotal' => (float) $it['line_total'],
                    ], $itemStmt->fetchAll()),
                ];
            }
            json_out(['sales' => $sales]);
        }

        if ($method === 'POST') {
            $body = get_json_body();
            $itemsIn = $body['items'] ?? [];
            if (!is_array($itemsIn) || count($itemsIn) === 0) {
                json_out(['error' => 'Add at least one product to the invoice.'], 400);
            }

            $customerName = trim((string) ($body['customerName'] ?? 'Walk-in Customer')) ?: 'Walk-in Customer';
            $customerPhone = trim((string) ($body['customerPhone'] ?? ''));
            $paymentMethod = in_array($body['paymentMethod'] ?? 'Cash', ['Cash', 'Card', 'Transfer'], true)
                ? (string) $body['paymentMethod']
                : 'Cash';
            $discount = max(0, (float) ($body['discount'] ?? 0));
            $notes = trim((string) ($body['notes'] ?? ''));
            $now = now_mysql();

            $pdo->beginTransaction();
            try {
                $maxId = (int) $pdo->query('SELECT COALESCE(MAX(id), 0) FROM sales')->fetchColumn();
                $invoiceNumber = 'INV-' . gmdate('Y') . '-' . str_pad((string) ($maxId + 1), 4, '0', STR_PAD_LEFT);

                $subtotal = 0.0;
                $lines = [];
                $lockStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? FOR UPDATE');

                foreach ($itemsIn as $it) {
                    $pid = (int) ($it['productId'] ?? 0);
                    $qty = (int) ($it['quantity'] ?? 0);
                    if ($pid <= 0 || $qty <= 0) {
                        throw new RuntimeException('Invalid product or quantity.');
                    }
                    $lockStmt->execute([$pid]);
                    $prod = $lockStmt->fetch();
                    if (!$prod) {
                        throw new RuntimeException("Product #{$pid} no longer exists.");
                    }
                    $avail = (int) $prod['quantity'];
                    if ($avail < $qty) {
                        throw new RuntimeException("Insufficient stock for \"{$prod['name']}\": requested {$qty}, available {$avail}.");
                    }
                    $unitPrice = (float) $prod['sale_price'];
                    $lineTotal = round($unitPrice * $qty, 2);
                    $subtotal += $lineTotal;
                    $lines[] = [
                        'productId' => $pid,
                        'name' => (string) $prod['name'],
                        'sku' => (string) $prod['sku'],
                        'qty' => $qty,
                        'prevQty' => $avail,
                        'unitPrice' => $unitPrice,
                        'lineTotal' => $lineTotal,
                    ];
                }

                $subtotal = round($subtotal, 2);
                $appliedDiscount = min($discount, $subtotal);
                $total = round($subtotal - $appliedDiscount, 2);

                $pdo->prepare(
                    'INSERT INTO sales (invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$invoiceNumber, $customerName, $customerPhone, $paymentMethod, $subtotal, $appliedDiscount, $total, $notes, $user['id'], $user['fullName'], $now]);
                $saleId = (int) $pdo->lastInsertId();

                $insItem = $pdo->prepare('INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $updProd = $pdo->prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ?');
                $insMov = $pdo->prepare(
                    'INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, "sale", ?, ?, ?, ?, ?, ?, ?, ?)'
                );

                foreach ($lines as $l) {
                    $newQty = $l['prevQty'] - $l['qty'];
                    $insItem->execute([$saleId, $l['productId'], $l['name'], $l['sku'], $l['qty'], $l['unitPrice'], $l['lineTotal']]);
                    $updProd->execute([$newQty, $now, $l['productId']]);
                    $insMov->execute([$l['productId'], $l['name'], $l['sku'], -$l['qty'], $l['prevQty'], $newQty, $invoiceNumber, "Sold to {$customerName}", $user['id'], $user['fullName'], $now]);
                }

                log_activity($pdo, $user, 'Create Sale', 'sale', $invoiceNumber, "Invoiced {$customerName} for $" . number_format($total, 2));
                $pdo->commit();

                $created = $pdo->prepare('SELECT * FROM sales WHERE id = ?');
                $created->execute([$saleId]);
                $s = $created->fetch();
                $itemsStmt = $pdo->prepare('SELECT * FROM sale_items WHERE sale_id = ?');
                $itemsStmt->execute([$saleId]);
                json_out([
                    'sale' => [
                        'id' => (int) $s['id'],
                        'invoiceNumber' => (string) $s['invoice_number'],
                        'customerName' => (string) $s['customer_name'],
                        'customerPhone' => (string) ($s['customer_phone'] ?? ''),
                        'paymentMethod' => (string) $s['payment_method'],
                        'subtotal' => (float) $s['subtotal'],
                        'discount' => (float) $s['discount'],
                        'total' => (float) $s['total'],
                        'notes' => (string) ($s['notes'] ?? ''),
                        'createdBy' => (int) $s['created_by'],
                        'createdByName' => (string) $s['created_by_name'],
                        'createdAt' => str_replace(' ', 'T', (string) $s['created_at']) . 'Z',
                        'items' => array_map(fn($it) => [
                            'id' => (int) $it['id'],
                            'saleId' => (int) $it['sale_id'],
                            'productId' => (int) $it['product_id'],
                            'productName' => (string) $it['product_name'],
                            'sku' => (string) $it['sku'],
                            'quantity' => (int) $it['quantity'],
                            'unitPrice' => (float) $it['unit_price'],
                            'lineTotal' => (float) $it['line_total'],
                        ], $itemsStmt->fetchAll()),
                    ],
                ], 201);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                json_out(['error' => $e->getMessage()], 400);
            }
        }
    }

    // Purchases (Admin only)
    if ($route === 'purchases') {
        require_admin($user);

        if ($method === 'GET') {
            $rows = $pdo->query('SELECT * FROM purchases ORDER BY created_at DESC, id DESC LIMIT 100')->fetchAll();
            $itemStmt = $pdo->prepare('SELECT * FROM purchase_items WHERE purchase_id = ?');
            $purchases = [];
            foreach ($rows as $p) {
                $itemStmt->execute([(int) $p['id']]);
                $purchases[] = [
                    'id' => (int) $p['id'],
                    'referenceNumber' => (string) $p['reference_number'],
                    'supplierId' => $p['supplier_id'] !== null ? (int) $p['supplier_id'] : null,
                    'supplierName' => (string) $p['supplier_name'],
                    'totalCost' => (float) $p['total_cost'],
                    'notes' => (string) ($p['notes'] ?? ''),
                    'createdBy' => $p['created_by'] !== null ? (int) $p['created_by'] : null,
                    'createdByName' => (string) $p['created_by_name'],
                    'createdAt' => str_replace(' ', 'T', (string) $p['created_at']) . 'Z',
                    'items' => array_map(fn($it) => [
                        'id' => (int) $it['id'],
                        'purchaseId' => (int) $it['purchase_id'],
                        'productId' => $it['product_id'] !== null ? (int) $it['product_id'] : null,
                        'productName' => (string) $it['product_name'],
                        'sku' => (string) $it['sku'],
                        'quantity' => (int) $it['quantity'],
                        'unitCost' => (float) $it['unit_cost'],
                        'lineTotal' => (float) $it['line_total'],
                    ], $itemStmt->fetchAll()),
                ];
            }
            json_out(['purchases' => $purchases]);
        }

        if ($method === 'POST') {
            $body = get_json_body();
            $itemsIn = $body['items'] ?? [];
            if (!is_array($itemsIn) || count($itemsIn) === 0) {
                json_out(['error' => 'Add at least one product to receive stock.'], 400);
            }
            $supplierId = !empty($body['supplierId']) ? (int) $body['supplierId'] : null;
            $supplierName = 'Direct Stock Receipt';
            if ($supplierId) {
                $sStmt = $pdo->prepare('SELECT name FROM suppliers WHERE id = ?');
                $sStmt->execute([$supplierId]);
                $sName = $sStmt->fetchColumn();
                if (!$sName) {
                    json_out(['error' => 'Supplier not found.'], 400);
                }
                $supplierName = (string) $sName;
            }
            $now = now_mysql();

            $pdo->beginTransaction();
            try {
                $maxId = (int) $pdo->query('SELECT COALESCE(MAX(id), 0) FROM purchases')->fetchColumn();
                $ref = strtoupper(trim((string) ($body['referenceNumber'] ?? ''))) ?: 'PO-' . gmdate('Y') . '-' . str_pad((string) ($maxId + 1), 4, '0', STR_PAD_LEFT);
                $notes = trim((string) ($body['notes'] ?? ''));

                $totalCost = 0.0;
                $lines = [];
                $lockStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? FOR UPDATE');
                foreach ($itemsIn as $it) {
                    $pid = (int) ($it['productId'] ?? 0);
                    $qty = (int) ($it['quantity'] ?? 0);
                    $uCost = max(0, (float) ($it['unitCost'] ?? 0));
                    if ($pid <= 0 || $qty <= 0) {
                        throw new RuntimeException('Invalid product or quantity.');
                    }
                    $lockStmt->execute([$pid]);
                    $prod = $lockStmt->fetch();
                    if (!$prod) {
                        throw new RuntimeException("Product #{$pid} not found.");
                    }
                    $lineTotal = round($qty * $uCost, 2);
                    $totalCost += $lineTotal;
                    $lines[] = [
                        'productId' => $pid,
                        'name' => (string) $prod['name'],
                        'sku' => (string) $prod['sku'],
                        'qty' => $qty,
                        'prevQty' => (int) $prod['quantity'],
                        'unitCost' => $uCost,
                        'lineTotal' => $lineTotal,
                    ];
                }

                $pdo->prepare(
                    'INSERT INTO purchases (reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$ref, $supplierId, $supplierName, round($totalCost, 2), $notes, $user['id'], $user['fullName'], $now]);
                $purId = (int) $pdo->lastInsertId();

                $insItem = $pdo->prepare('INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $updProd = $pdo->prepare('UPDATE products SET quantity = quantity + ?, cost_price = ?, updated_at = ? WHERE id = ?');
                $insMov = $pdo->prepare(
                    'INSERT INTO stock_movements (product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, "purchase", ?, ?, ?, ?, ?, ?, ?, ?)'
                );

                foreach ($lines as $l) {
                    $newQty = $l['prevQty'] + $l['qty'];
                    $insItem->execute([$purId, $l['productId'], $l['name'], $l['sku'], $l['qty'], $l['unitCost'], $l['lineTotal']]);
                    $updProd->execute([$l['qty'], $l['unitCost'], $now, $l['productId']]);
                    $insMov->execute([$l['productId'], $l['name'], $l['sku'], $l['qty'], $l['prevQty'], $newQty, $ref, "Received from {$supplierName}", $user['id'], $user['fullName'], $now]);
                }

                log_activity($pdo, $user, 'Record Purchase', 'purchase', $ref, "Received stock from {$supplierName}");
                $pdo->commit();
                json_out(['purchase' => ['id' => $purId, 'referenceNumber' => $ref]], 201);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                json_out(['error' => $e->getMessage()], 400);
            }
        }
    }

    // Suppliers (Admin only)
    if ($parts[0] === 'suppliers') {
        require_admin($user);

        if ($method === 'GET' && count($parts) === 1) {
            $rows = $pdo->query(
                'SELECT s.*, COUNT(p.id) AS product_count
                 FROM suppliers s
                 LEFT JOIN products p ON p.supplier_id = s.id
                 GROUP BY s.id
                 ORDER BY s.name ASC'
            )->fetchAll();
            json_out(['suppliers' => array_map('map_supplier', $rows)]);
        }

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $name = trim((string) ($body['name'] ?? ''));
            if (!$name) {
                json_out(['error' => 'Supplier name is required.'], 400);
            }
            $now = now_mysql();
            $pdo->prepare(
                'INSERT INTO suppliers (name, contact_person, phone, email, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $name,
                trim((string) ($body['contactPerson'] ?? '')),
                trim((string) ($body['phone'] ?? '')),
                trim((string) ($body['email'] ?? '')),
                trim((string) ($body['address'] ?? '')),
                trim((string) ($body['notes'] ?? '')),
                $now,
            ]);
            $id = (int) $pdo->lastInsertId();
            log_activity($pdo, $user, 'Create Supplier', 'supplier', $id, "Added supplier {$name}");
            json_out(['ok' => true, 'id' => $id], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $id = (int) $parts[1];
            if ($method === 'PUT') {
                $body = get_json_body();
                $name = trim((string) ($body['name'] ?? ''));
                if (!$name) {
                    json_out(['error' => 'Supplier name is required.'], 400);
                }
                $pdo->prepare(
                    'UPDATE suppliers SET name=?, contact_person=?, phone=?, email=?, address=?, notes=? WHERE id=?'
                )->execute([
                    $name,
                    trim((string) ($body['contactPerson'] ?? '')),
                    trim((string) ($body['phone'] ?? '')),
                    trim((string) ($body['email'] ?? '')),
                    trim((string) ($body['address'] ?? '')),
                    trim((string) ($body['notes'] ?? '')),
                    $id,
                ]);
                log_activity($pdo, $user, 'Update Supplier', 'supplier', $id, "Updated supplier {$name}");
                json_out(['ok' => true]);
            }
            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM suppliers WHERE id = ?')->execute([$id]);
                log_activity($pdo, $user, 'Delete Supplier', 'supplier', $id, "Deleted supplier #{$id}");
                json_out(['ok' => true]);
            }
        }
    }

    // Users (Admin only)
    if ($parts[0] === 'users') {
        require_admin($user);

        if ($method === 'GET' && count($parts) === 1) {
            $rows = $pdo->query('SELECT * FROM users ORDER BY role ASC, full_name ASC')->fetchAll();
            json_out(['users' => array_map('map_user', $rows)]);
        }

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $uname = strtolower(trim((string) ($body['username'] ?? '')));
            $fullName = trim((string) ($body['fullName'] ?? ''));
            $pw = (string) ($body['password'] ?? '');
            $role = ($body['role'] ?? 'cashier') === 'administrator' ? 'administrator' : 'cashier';
            if (!$uname || !$fullName || strlen($pw) < 4) {
                json_out(['error' => 'Username, full name, and password (min 4 chars) required.'], 400);
            }
            $dup = $pdo->prepare('SELECT id FROM users WHERE LOWER(username) = ?');
            $dup->execute([$uname]);
            if ($dup->fetch()) {
                json_out(['error' => "Username \"{$uname}\" is already taken."], 409);
            }
            $pdo->prepare(
                'INSERT INTO users (username, full_name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
            )->execute([$uname, $fullName, trim((string) ($body['email'] ?? '')), password_hash($pw, PASSWORD_DEFAULT), $role, now_mysql()]);
            $newId = (int) $pdo->lastInsertId();
            log_activity($pdo, $user, 'Create User', 'user', $newId, "Created {$role} account {$uname}");
            json_out(['ok' => true, 'id' => $newId], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $id = (int) $parts[1];
            if ($method === 'PUT') {
                $body = get_json_body();
                $stmt = $pdo->prepare('SELECT * FROM users WHERE id = ?');
                $stmt->execute([$id]);
                $existing = $stmt->fetch();
                if (!$existing) {
                    json_out(['error' => 'User not found.'], 404);
                }
                $fullName = trim((string) ($body['fullName'] ?? $existing['full_name']));
                $email = trim((string) ($body['email'] ?? $existing['email']));
                $role = in_array($body['role'] ?? '', ['administrator', 'cashier'], true) ? $body['role'] : $existing['role'];
                $active = isset($body['active']) ? ((bool) $body['active'] ? 1 : 0) : (int) $existing['active'];
                if ($id === $user['id'] && (!$active || $role !== 'administrator')) {
                    json_out(['error' => 'Cannot deactivate or demote your own account.'], 400);
                }
                $pwHash = !empty($body['password']) ? password_hash((string) $body['password'], PASSWORD_DEFAULT) : $existing['password_hash'];
                $pdo->prepare('UPDATE users SET full_name=?, email=?, role=?, active=?, password_hash=? WHERE id=?')
                    ->execute([$fullName, $email, $role, $active, $pwHash, $id]);
                log_activity($pdo, $user, 'Update User', 'user', $id, "Updated {$existing['username']}");
                json_out(['ok' => true]);
            }
            if ($method === 'DELETE') {
                if ($id === $user['id']) {
                    json_out(['error' => 'Cannot delete your own active account.'], 400);
                }
                $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
                log_activity($pdo, $user, 'Delete User', 'user', $id, "Deleted user #{$id}");
                json_out(['ok' => true]);
            }
        }
    }

    // History
    if ($route === 'history' && $method === 'GET') {
        $movs = $pdo->query('SELECT * FROM stock_movements ORDER BY created_at DESC, id DESC LIMIT 200')->fetchAll();
        $acts = $pdo->query('SELECT * FROM activity_logs ORDER BY created_at DESC, id DESC LIMIT 200')->fetchAll();
        json_out([
            'movements' => array_map(fn($m) => [
                'id' => (int) $m['id'],
                'productId' => $m['product_id'] !== null ? (int) $m['product_id'] : null,
                'productName' => (string) $m['product_name'],
                'sku' => (string) $m['sku'],
                'movementType' => (string) $m['movement_type'],
                'quantityChange' => (int) $m['quantity_change'],
                'previousQty' => (int) $m['previous_qty'],
                'newQty' => (int) $m['new_qty'],
                'reference' => (string) ($m['reference'] ?? ''),
                'note' => (string) ($m['note'] ?? ''),
                'userId' => $m['user_id'] !== null ? (int) $m['user_id'] : null,
                'userName' => (string) $m['user_name'],
                'createdAt' => str_replace(' ', 'T', (string) $m['created_at']) . 'Z',
            ], $movs),
            'activities' => array_map(fn($a) => [
                'id' => (int) $a['id'],
                'userId' => $a['user_id'] !== null ? (int) $a['user_id'] : null,
                'userName' => (string) $a['user_name'],
                'userRole' => (string) $a['user_role'],
                'action' => (string) $a['action'],
                'entityType' => (string) $a['entity_type'],
                'entityId' => (string) ($a['entity_id'] ?? ''),
                'details' => (string) ($a['details'] ?? ''),
                'createdAt' => str_replace(' ', 'T', (string) $a['created_at']) . 'Z',
            ], $acts),
        ]);
    }

    // Backup & Restore (Admin only)
    if ($route === 'backup/export' && $method === 'GET') {
        require_admin($user);
        $format = strtolower((string) ($_GET['format'] ?? 'json'));
        $tables = [
            'suppliers' => $pdo->query('SELECT * FROM suppliers ORDER BY id ASC')->fetchAll(),
            'products' => $pdo->query('SELECT * FROM products ORDER BY id ASC')->fetchAll(),
            'sales' => $pdo->query('SELECT * FROM sales ORDER BY id ASC')->fetchAll(),
            'saleItems' => $pdo->query('SELECT * FROM sale_items ORDER BY id ASC')->fetchAll(),
            'purchases' => $pdo->query('SELECT * FROM purchases ORDER BY id ASC')->fetchAll(),
            'purchaseItems' => $pdo->query('SELECT * FROM purchase_items ORDER BY id ASC')->fetchAll(),
            'stockMovements' => $pdo->query('SELECT * FROM stock_movements ORDER BY id ASC')->fetchAll(),
            'activityLogs' => $pdo->query('SELECT * FROM activity_logs ORDER BY id ASC')->fetchAll(),
            'users' => $pdo->query('SELECT id, username, full_name, email, password_hash, role, active, created_at FROM users ORDER BY id ASC')->fetchAll(),
        ];

        log_activity($pdo, $user, 'Export Backup', 'backup', strtoupper($format), 'Exported backup snapshot');

        if ($format === 'sql') {
            header('Content-Type: application/sql; charset=utf-8');
            $out = ["-- StockLedger MySQL Backup", "-- Exported at: " . gmdate('c'), ""];
            $sqlMap = [
                'suppliers' => $tables['suppliers'],
                'products' => $tables['products'],
                'sales' => $tables['sales'],
                'sale_items' => $tables['saleItems'],
                'purchases' => $tables['purchases'],
                'purchase_items' => $tables['purchaseItems'],
                'stock_movements' => $tables['stockMovements'],
                'activity_logs' => $tables['activityLogs'],
            ];
            foreach ($sqlMap as $tbl => $rows) {
                if (!$rows) continue;
                $cols = array_keys($rows[0]);
                foreach ($rows as $r) {
                    $vals = array_map(fn($c) => $r[$c] === null ? 'NULL' : $pdo->quote((string) $r[$c]), $cols);
                    $out[] = "INSERT INTO {$tbl} (" . implode(', ', $cols) . ") VALUES (" . implode(', ', $vals) . ");";
                }
                $out[] = "";
            }
            echo implode("\n", $out);
            exit;
        }

        json_out([
            'version' => 1,
            'exportedAt' => gmdate('c'),
            'exportedBy' => $user['fullName'],
            'data' => $tables,
        ]);
    }

    if ($route === 'backup/restore' && $method === 'POST') {
        require_admin($user);
        $body = get_json_body();
        $data = $body['data'] ?? null;
        if (!is_array($data) || !isset($data['products'], $data['suppliers'])) {
            json_out(['error' => 'Invalid backup file format.'], 400);
        }

        $pdo->beginTransaction();
        try {
            $pdo->exec('SET FOREIGN_KEY_CHECKS=0');
            foreach (['sale_items', 'sales', 'purchase_items', 'purchases', 'stock_movements', 'activity_logs', 'products', 'suppliers'] as $t) {
                $pdo->exec("DELETE FROM {$t}");
            }

            $insSup = $pdo->prepare('INSERT INTO suppliers (id, name, contact_person, phone, email, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['suppliers'] as $s) {
                $insSup->execute([(int) $s['id'], $s['name'], $s['contact_person'] ?? '', $s['phone'] ?? '', $s['email'] ?? '', $s['address'] ?? '', $s['notes'] ?? '', substr(str_replace('T', ' ', (string) ($s['created_at'] ?? now_mysql())), 0, 19)]);
            }

            $insProd = $pdo->prepare('INSERT INTO products (id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['products'] as $p) {
                $insProd->execute([(int) $p['id'], $p['sku'], $p['name'], $p['category'] ?? 'General', $p['unit'] ?? 'unit', (float) ($p['cost_price'] ?? 0), (float) ($p['sale_price'] ?? 0), (int) ($p['quantity'] ?? 0), (int) ($p['min_stock'] ?? 5), $p['supplier_id'] ?? null, substr(str_replace('T', ' ', (string) ($p['updated_at'] ?? now_mysql())), 0, 19), substr(str_replace('T', ' ', (string) ($p['created_at'] ?? now_mysql())), 0, 19)]);
            }

            $insSale = $pdo->prepare('INSERT INTO sales (id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['sales'] ?? [] as $s) {
                $insSale->execute([(int) $s['id'], $s['invoice_number'], $s['customer_name'], $s['customer_phone'] ?? '', $s['payment_method'] ?? 'Cash', (float) $s['subtotal'], (float) $s['discount'], (float) $s['total'], $s['notes'] ?? '', $s['created_by'] ?? null, $s['created_by_name'] ?? 'System', substr(str_replace('T', ' ', (string) ($s['created_at'] ?? now_mysql())), 0, 19)]);
            }

            $insSaleItem = $pdo->prepare('INSERT INTO sale_items (id, sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['saleItems'] ?? [] as $it) {
                $insSaleItem->execute([(int) $it['id'], (int) $it['sale_id'], $it['product_id'] ?? null, $it['product_name'], $it['sku'], (int) $it['quantity'], (float) $it['unit_price'], (float) $it['line_total']]);
            }

            $insPur = $pdo->prepare('INSERT INTO purchases (id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['purchases'] ?? [] as $p) {
                $insPur->execute([(int) $p['id'], $p['reference_number'], $p['supplier_id'] ?? null, $p['supplier_name'], (float) $p['total_cost'], $p['notes'] ?? '', $p['created_by'] ?? null, $p['created_by_name'] ?? 'System', substr(str_replace('T', ' ', (string) ($p['created_at'] ?? now_mysql())), 0, 19)]);
            }

            $insPurItem = $pdo->prepare('INSERT INTO purchase_items (id, purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['purchaseItems'] ?? [] as $it) {
                $insPurItem->execute([(int) $it['id'], (int) $it['purchase_id'], $it['product_id'] ?? null, $it['product_name'], $it['sku'], (int) $it['quantity'], (float) $it['unit_cost'], (float) $it['line_total']]);
            }

            $insMov = $pdo->prepare('INSERT INTO stock_movements (id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['stockMovements'] ?? [] as $m) {
                $insMov->execute([(int) $m['id'], $m['product_id'] ?? null, $m['product_name'], $m['sku'], $m['movement_type'], (int) $m['quantity_change'], (int) $m['previous_qty'], (int) $m['new_qty'], $m['reference'] ?? '', $m['note'] ?? '', $m['user_id'] ?? null, $m['user_name'] ?? 'System', substr(str_replace('T', ' ', (string) ($m['created_at'] ?? now_mysql())), 0, 19)]);
            }

            $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
            log_activity($pdo, $user, 'Restore Backup', 'backup', 'JSON', 'Restored snapshot from backup');
            $pdo->commit();

            json_out([
                'ok' => true,
                'restored' => [
                    'products' => count($data['products']),
                    'suppliers' => count($data['suppliers']),
                    'sales' => count($data['sales'] ?? []),
                    'purchases' => count($data['purchases'] ?? []),
                ],
            ]);
        } catch (Throwable $e) {
            $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_out(['error' => $e->getMessage()], 400);
        }
    }

    json_out(['error' => 'Not found'], 404);
} catch (Throwable $e) {
    json_out(['error' => $e->getMessage()], 500);
}
