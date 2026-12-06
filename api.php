<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Company-Id');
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
        'companyId' => $row['company_id'] !== null ? (int) $row['company_id'] : null,
        'companyName' => $row['company_name'] ?? null,
        'companyCode' => $row['company_code'] ?? null,
        'username' => (string) $row['username'],
        'fullName' => (string) $row['full_name'],
        'email' => (string) ($row['email'] ?? ''),
        'role' => (string) $row['role'],
        'active' => (bool) $row['active'],
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
}

function map_company(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'name' => (string) $row['name'],
        'code' => (string) $row['code'],
        'email' => (string) ($row['email'] ?? ''),
        'phone' => (string) ($row['phone'] ?? ''),
        'address' => (string) ($row['address'] ?? ''),
        'active' => (bool) $row['active'],
        'userCount' => isset($row['user_count']) ? (int) $row['user_count'] : 0,
        'productCount' => isset($row['product_count']) ? (int) $row['product_count'] : 0,
        'inventoryValue' => isset($row['inventory_value']) ? (float) $row['inventory_value'] : 0.0,
        'salesRevenue' => isset($row['sales_revenue']) ? (float) $row['sales_revenue'] : 0.0,
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
}

function map_product(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'companyId' => (int) $row['company_id'],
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
    return [
        'id' => (int) $row['id'],
        'companyId' => (int) $row['company_id'],
        'name' => (string) $row['name'],
        'contactPerson' => (string) ($row['contact_person'] ?? ''),
        'phone' => (string) ($row['phone'] ?? ''),
        'email' => (string) ($row['email'] ?? ''),
        'address' => (string) ($row['address'] ?? ''),
        'notes' => (string) ($row['notes'] ?? ''),
        'productCount' => isset($row['product_count']) ? (int) $row['product_count'] : 0,
        'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
    ];
}

function log_activity(PDO $pdo, ?int $companyId, array $user, string $action, string $entityType, $entityId, string $details): void
{
    $pdo->prepare(
        'INSERT INTO activity_logs (company_id, user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $companyId,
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
        'SELECT u.*, c.name AS company_name, c.code AS company_code, c.active AS company_active, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN companies c ON c.id = u.company_id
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
    if ($row['role'] !== 'master_admin' && $row['company_id'] !== null && !(bool) $row['company_active']) {
        json_out(['error' => 'Your company workspace is currently deactivated. Contact the Master Administrator.'], 403);
    }

    return ['user' => map_user($row), 'token' => $token];
}

function is_master(array $user): bool
{
    return ($user['role'] ?? '') === 'master_admin';
}

function require_admin_or_master(array $user): void
{
    if (!in_array($user['role'] ?? '', ['administrator', 'master_admin'], true)) {
        json_out(['error' => 'Administrator permission required for this action.'], 403);
    }
}

function require_master(array $user): void
{
    if (!is_master($user)) {
        json_out(['error' => 'Master Administrator permission required.'], 403);
    }
}

function resolve_company_scope(PDO $pdo, array $user): int
{
    if (!is_master($user)) {
        if (empty($user['companyId'])) {
            json_out(['error' => 'User is not assigned to any company.'], 403);
        }
        return (int) $user['companyId'];
    }

    $requested = $_GET['companyId'] ?? $_SERVER['HTTP_X_COMPANY_ID'] ?? null;
    if ($requested !== null && $requested !== '' && is_numeric($requested)) {
        $cid = (int) $requested;
        $chk = $pdo->prepare('SELECT id FROM companies WHERE id = ?');
        $chk->execute([$cid]);
        if ($chk->fetchColumn()) {
            return $cid;
        }
        json_out(['error' => 'Selected company not found.'], 404);
    }

    $first = $pdo->query('SELECT id FROM companies ORDER BY id ASC LIMIT 1')->fetchColumn();
    if (!$first) {
        json_out(['error' => 'No companies exist yet. Create a company first.'], 400);
    }
    return (int) $first;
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

    if ($route === 'health') {
        json_out(['ok' => true, 'engine' => 'php-mysql']);
    }

    if ($route === 'auth/login' && $method === 'POST') {
        $body = get_json_body();
        $username = strtolower(trim((string) ($body['username'] ?? '')));
        $password = (string) ($body['password'] ?? '');
        if (!$username || !$password) {
            json_out(['error' => 'Username and password are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'SELECT u.*, c.name AS company_name, c.code AS company_code, c.active AS company_active
             FROM users u
             LEFT JOIN companies c ON c.id = u.company_id
             WHERE LOWER(u.username) = ? OR LOWER(u.email) = ?
             LIMIT 1'
        );
        $stmt->execute([$username, $username]);
        $row = $stmt->fetch();

        if (!$row || !password_verify($password, (string) $row['password_hash'])) {
            json_out(['error' => 'Invalid username or password.'], 401);
        }
        if (!(bool) $row['active']) {
            json_out(['error' => 'This user account is inactive.'], 403);
        }
        if ($row['role'] !== 'master_admin' && $row['company_id'] !== null && !(bool) $row['company_active']) {
            json_out(['error' => 'This company workspace is currently suspended.'], 403);
        }

        $token = bin2hex(random_bytes(32));
        $now = now_mysql();
        $expires = gmdate('Y-m-d H:i:s', time() + 7 * 86400);
        $pdo->prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$token, (int) $row['id'], $expires, $now]);

        $user = map_user($row);
        log_activity($pdo, $user['companyId'], $user, 'Sign In', 'auth', $user['id'], 'Signed in as ' . $user['role']);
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

    // Companies (Master Admin only)
    if ($parts[0] === 'companies') {
        require_master($user);

        if ($method === 'GET' && count($parts) === 1) {
            $rows = $pdo->query(
                'SELECT c.*,
                   (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id) AS user_count,
                   (SELECT COUNT(*) FROM products p WHERE p.company_id = c.id) AS product_count,
                   (SELECT COALESCE(SUM(p.quantity * p.sale_price), 0) FROM products p WHERE p.company_id = c.id) AS inventory_value,
                   (SELECT COALESCE(SUM(s.total), 0) FROM sales s WHERE s.company_id = c.id) AS sales_revenue
                 FROM companies c
                 ORDER BY c.name ASC'
            )->fetchAll();
            json_out(['companies' => array_map('map_company', $rows)]);
        }

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $name = trim((string) ($body['name'] ?? ''));
            $code = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', trim((string) ($body['code'] ?? ''))));
            if (!$name || !$code) {
                json_out(['error' => 'Company name and code are required.'], 400);
            }
            $dup = $pdo->prepare('SELECT id FROM companies WHERE UPPER(code) = ?');
            $dup->execute([$code]);
            if ($dup->fetch()) {
                json_out(['error' => "Company code \"{$code}\" already exists."], 409);
            }

            $adminUsername = strtolower(trim((string) ($body['adminUsername'] ?? '')));
            $adminFullName = trim((string) ($body['adminFullName'] ?? ''));
            $adminPassword = (string) ($body['adminPassword'] ?? '');
            $createAdmin = $adminUsername !== '' || $adminFullName !== '' || $adminPassword !== '';
            if ($createAdmin && (!$adminUsername || !$adminFullName || strlen($adminPassword) < 4)) {
                json_out(['error' => 'Initial administrator requires username, full name, and password (min 4 chars).'], 400);
            }
            if ($createAdmin) {
                $uDup = $pdo->prepare('SELECT id FROM users WHERE LOWER(username) = ?');
                $uDup->execute([$adminUsername]);
                if ($uDup->fetch()) {
                    json_out(['error' => "Username \"{$adminUsername}\" is already taken."], 409);
                }
            }

            $now = now_mysql();
            $pdo->beginTransaction();
            $pdo->prepare(
                'INSERT INTO companies (name, code, email, phone, address, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
            )->execute([
                $name,
                $code,
                trim((string) ($body['email'] ?? '')),
                trim((string) ($body['phone'] ?? '')),
                trim((string) ($body['address'] ?? '')),
                $now,
            ]);
            $cid = (int) $pdo->lastInsertId();

            if ($createAdmin) {
                $pdo->prepare(
                    'INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at)
                     VALUES (?, ?, ?, ?, ?, "administrator", 1, ?)'
                )->execute([$cid, $adminUsername, $adminFullName, trim((string) ($body['email'] ?? '')), password_hash($adminPassword, PASSWORD_DEFAULT), $now]);
            }

            log_activity($pdo, $cid, $user, 'Create Company', 'company', $cid, "Created company {$name} ({$code})");
            $pdo->commit();
            json_out(['ok' => true, 'id' => $cid], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $cid = (int) $parts[1];
            if ($method === 'PUT') {
                $body = get_json_body();
                $stmt = $pdo->prepare('SELECT * FROM companies WHERE id = ?');
                $stmt->execute([$cid]);
                $existing = $stmt->fetch();
                if (!$existing) {
                    json_out(['error' => 'Company not found.'], 404);
                }
                $name = trim((string) ($body['name'] ?? $existing['name']));
                $code = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', trim((string) ($body['code'] ?? $existing['code']))));
                $active = isset($body['active']) ? ((bool) $body['active'] ? 1 : 0) : (int) $existing['active'];
                $pdo->prepare('UPDATE companies SET name=?, code=?, email=?, phone=?, address=?, active=? WHERE id=?')
                    ->execute([
                        $name,
                        $code,
                        trim((string) ($body['email'] ?? $existing['email'])),
                        trim((string) ($body['phone'] ?? $existing['phone'])),
                        trim((string) ($body['address'] ?? $existing['address'])),
                        $active,
                        $cid,
                    ]);
                log_activity($pdo, $cid, $user, 'Update Company', 'company', $cid, "Updated company {$name}");
                json_out(['ok' => true]);
            }
            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM companies WHERE id = ?')->execute([$cid]);
                log_activity($pdo, null, $user, 'Delete Company', 'company', $cid, "Deleted company #{$cid}");
                json_out(['ok' => true]);
            }
        }
    }

    // Dashboard (Company-scoped)
    if ($route === 'dashboard' && $method === 'GET') {
        $cid = resolve_company_scope($pdo, $user);

        $sumStmt = $pdo->prepare(
            'SELECT
               COUNT(*) AS total_products,
               COALESCE(SUM(quantity), 0) AS total_units,
               COALESCE(SUM(quantity * sale_price), 0) AS retail_value,
               COALESCE(SUM(quantity * cost_price), 0) AS cost_value,
               COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= min_stock THEN 1 ELSE 0 END), 0) AS low_stock_count,
               COALESCE(SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock_count
             FROM products WHERE company_id = ?'
        );
        $sumStmt->execute([$cid]);
        $summary = $sumStmt->fetch();

        $salesSumStmt = $pdo->prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(total), 0) AS revenue FROM sales WHERE company_id = ?');
        $salesSumStmt->execute([$cid]);
        $salesSum = $salesSumStmt->fetch();

        $purSumStmt = $pdo->prepare('SELECT COUNT(*) AS cnt FROM purchases WHERE company_id = ?');
        $purSumStmt->execute([$cid]);
        $purSum = $purSumStmt->fetch();

        $alertStmt = $pdo->prepare(
            'SELECT p.*, s.name AS supplier_name
             FROM products p
             LEFT JOIN suppliers s ON s.id = p.supplier_id
             WHERE p.company_id = ? AND p.quantity <= p.min_stock
             ORDER BY p.quantity ASC, p.name ASC
             LIMIT 12'
        );
        $alertStmt->execute([$cid]);
        $alertRows = $alertStmt->fetchAll();

        $recentSalesStmt = $pdo->prepare('SELECT * FROM sales WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 5');
        $recentSalesStmt->execute([$cid]);
        $recentSalesRows = $recentSalesStmt->fetchAll();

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

        $movStmt = $pdo->prepare('SELECT * FROM stock_movements WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 6');
        $movStmt->execute([$cid]);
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
        ], $movStmt->fetchAll());

        $dailySeries = [];
        $sDayStmt = $pdo->prepare('SELECT COALESCE(SUM(total), 0) FROM sales WHERE company_id = ? AND DATE(created_at) = ?');
        $pDayStmt = $pdo->prepare('SELECT COALESCE(SUM(total_cost), 0) FROM purchases WHERE company_id = ? AND DATE(created_at) = ?');
        for ($i = 6; $i >= 0; $i--) {
            $day = gmdate('Y-m-d', strtotime("-{$i} days"));
            $sDayStmt->execute([$cid, $day]);
            $pDayStmt->execute([$cid, $day]);
            $dailySeries[] = [
                'date' => $day,
                'salesTotal' => (float) $sDayStmt->fetchColumn(),
                'purchasesTotal' => (float) $pDayStmt->fetchColumn(),
            ];
        }

        json_out([
            'companyId' => $cid,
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

    // Products (Company-scoped)
    if ($parts[0] === 'products') {
        $cid = resolve_company_scope($pdo, $user);

        if ($method === 'GET' && count($parts) === 1) {
            $stmt = $pdo->prepare(
                'SELECT p.*, s.name AS supplier_name
                 FROM products p
                 LEFT JOIN suppliers s ON s.id = p.supplier_id AND s.company_id = p.company_id
                 WHERE p.company_id = ?
                 ORDER BY p.name ASC'
            );
            $stmt->execute([$cid]);
            json_out(['products' => array_map('map_product', $stmt->fetchAll())]);
        }

        require_admin_or_master($user);

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $sku = strtoupper(trim((string) ($body['sku'] ?? '')));
            $name = trim((string) ($body['name'] ?? ''));
            if (!$sku || !$name) {
                json_out(['error' => 'SKU and product name are required.'], 400);
            }
            $dup = $pdo->prepare('SELECT id FROM products WHERE company_id = ? AND UPPER(sku) = ?');
            $dup->execute([$cid, $sku]);
            if ($dup->fetch()) {
                json_out(['error' => "SKU \"{$sku}\" already exists in this company."], 409);
            }

            $category = trim((string) ($body['category'] ?? 'General')) ?: 'General';
            $unit = trim((string) ($body['unit'] ?? 'unit')) ?: 'unit';
            $cost = max(0, (float) ($body['costPrice'] ?? 0));
            $sale = max(0, (float) ($body['salePrice'] ?? 0));
            $qty = max(0, (int) ($body['quantity'] ?? 0));
            $minStock = max(0, (int) ($body['minStock'] ?? 5));
            $supplierId = !empty($body['supplierId']) ? (int) $body['supplierId'] : null;
            if ($supplierId !== null) {
                $sChk = $pdo->prepare('SELECT id FROM suppliers WHERE id = ? AND company_id = ?');
                $sChk->execute([$supplierId, $cid]);
                if (!$sChk->fetchColumn()) {
                    json_out(['error' => 'Supplier does not belong to this company.'], 400);
                }
            }
            $now = now_mysql();

            $pdo->beginTransaction();
            $pdo->prepare(
                'INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([$cid, $sku, $name, $category, $unit, $cost, $sale, $qty, $minStock, $supplierId, $now, $now]);
            $newId = (int) $pdo->lastInsertId();

            if ($qty > 0) {
                $pdo->prepare(
                    'INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, ?, "initial", ?, 0, ?, "NEW-SKU", "Initial product stock", ?, ?, ?)'
                )->execute([$cid, $newId, $name, $sku, $qty, $qty, $user['id'], $user['fullName'], $now]);
            }
            log_activity($pdo, $cid, $user, 'Create Product', 'product', $newId, "Added {$name} ({$sku})");
            $pdo->commit();
            json_out(['ok' => true, 'id' => $newId], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $id = (int) $parts[1];
            $stmt = $pdo->prepare('SELECT * FROM products WHERE id = ? AND company_id = ?');
            $stmt->execute([$id, $cid]);
            $existing = $stmt->fetch();
            if (!$existing) {
                json_out(['error' => 'Product not found in this company.'], 404);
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
                    'UPDATE products SET sku=?, name=?, category=?, unit=?, cost_price=?, sale_price=?, quantity=?, min_stock=?, supplier_id=?, updated_at=? WHERE id=? AND company_id=?'
                )->execute([$sku, $name, $category, $unit, $cost, $sale, $qty, $minStock, $supplierId, $now, $id, $cid]);

                if ($qty !== $prevQty) {
                    $note = trim((string) ($body['adjustmentNote'] ?? '')) ?: 'Manual stock adjustment';
                    $pdo->prepare(
                        'INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                         VALUES (?, ?, ?, ?, "adjustment", ?, ?, ?, "MANUAL-ADJ", ?, ?, ?, ?)'
                    )->execute([$cid, $id, $name, $sku, $qty - $prevQty, $prevQty, $qty, $note, $user['id'], $user['fullName'], $now]);
                }
                log_activity($pdo, $cid, $user, 'Update Product', 'product', $id, "Updated {$name} ({$sku})");
                $pdo->commit();
                json_out(['ok' => true]);
            }

            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM products WHERE id = ? AND company_id = ?')->execute([$id, $cid]);
                log_activity($pdo, $cid, $user, 'Delete Product', 'product', $id, 'Deleted ' . $existing['name']);
                json_out(['ok' => true]);
            }
        }
    }

    // Sales (Company-scoped)
    if ($route === 'sales') {
        $cid = resolve_company_scope($pdo, $user);

        if ($method === 'GET') {
            $stmt = $pdo->prepare('SELECT * FROM sales WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 100');
            $stmt->execute([$cid]);
            $rows = $stmt->fetchAll();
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
            $paymentMethod = in_array($body['paymentMethod'] ?? 'Cash', ['Cash', 'Card', 'Transfer'], true) ? (string) $body['paymentMethod'] : 'Cash';
            $discount = max(0, (float) ($body['discount'] ?? 0));
            $notes = trim((string) ($body['notes'] ?? ''));
            $now = now_mysql();

            $pdo->beginTransaction();
            try {
                $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM sales WHERE company_id = ?');
                $cntStmt->execute([$cid]);
                $seq = (int) $cntStmt->fetchColumn() + 1;
                $invoiceNumber = 'INV-' . gmdate('Y') . '-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

                $subtotal = 0.0;
                $lines = [];
                $lockStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? AND company_id = ? FOR UPDATE');

                foreach ($itemsIn as $it) {
                    $pid = (int) ($it['productId'] ?? 0);
                    $qty = (int) ($it['quantity'] ?? 0);
                    if ($pid <= 0 || $qty <= 0) {
                        throw new RuntimeException('Invalid product or quantity.');
                    }
                    $lockStmt->execute([$pid, $cid]);
                    $prod = $lockStmt->fetch();
                    if (!$prod) {
                        throw new RuntimeException("Product #{$pid} not found in this company.");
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
                    'INSERT INTO sales (company_id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$cid, $invoiceNumber, $customerName, $customerPhone, $paymentMethod, $subtotal, $appliedDiscount, $total, $notes, $user['id'], $user['fullName'], $now]);
                $saleId = (int) $pdo->lastInsertId();

                $insItem = $pdo->prepare('INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $updProd = $pdo->prepare('UPDATE products SET quantity = ?, updated_at = ? WHERE id = ? AND company_id = ?');
                $insMov = $pdo->prepare(
                    'INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, ?, "sale", ?, ?, ?, ?, ?, ?, ?, ?)'
                );

                foreach ($lines as $l) {
                    $newQty = $l['prevQty'] - $l['qty'];
                    $insItem->execute([$saleId, $l['productId'], $l['name'], $l['sku'], $l['qty'], $l['unitPrice'], $l['lineTotal']]);
                    $updProd->execute([$newQty, $now, $l['productId'], $cid]);
                    $insMov->execute([$cid, $l['productId'], $l['name'], $l['sku'], -$l['qty'], $l['prevQty'], $newQty, $invoiceNumber, "Sold to {$customerName}", $user['id'], $user['fullName'], $now]);
                }

                log_activity($pdo, $cid, $user, 'Create Sale', 'sale', $invoiceNumber, "Invoiced {$customerName} for $" . number_format($total, 2));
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

    // Purchases (Company Admin or Master)
    if ($route === 'purchases') {
        require_admin_or_master($user);
        $cid = resolve_company_scope($pdo, $user);

        if ($method === 'GET') {
            $stmt = $pdo->prepare('SELECT * FROM purchases WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 100');
            $stmt->execute([$cid]);
            $rows = $stmt->fetchAll();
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
                $sStmt = $pdo->prepare('SELECT name FROM suppliers WHERE id = ? AND company_id = ?');
                $sStmt->execute([$supplierId, $cid]);
                $sName = $sStmt->fetchColumn();
                if (!$sName) {
                    json_out(['error' => 'Supplier not found in this company.'], 400);
                }
                $supplierName = (string) $sName;
            }
            $now = now_mysql();

            $pdo->beginTransaction();
            try {
                $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM purchases WHERE company_id = ?');
                $cntStmt->execute([$cid]);
                $seq = (int) $cntStmt->fetchColumn() + 1;
                $ref = strtoupper(trim((string) ($body['referenceNumber'] ?? ''))) ?: 'PO-' . gmdate('Y') . '-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
                $notes = trim((string) ($body['notes'] ?? ''));

                $totalCost = 0.0;
                $lines = [];
                $lockStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? AND company_id = ? FOR UPDATE');
                foreach ($itemsIn as $it) {
                    $pid = (int) ($it['productId'] ?? 0);
                    $qty = (int) ($it['quantity'] ?? 0);
                    $uCost = max(0, (float) ($it['unitCost'] ?? 0));
                    if ($pid <= 0 || $qty <= 0) {
                        throw new RuntimeException('Invalid product or quantity.');
                    }
                    $lockStmt->execute([$pid, $cid]);
                    $prod = $lockStmt->fetch();
                    if (!$prod) {
                        throw new RuntimeException("Product #{$pid} not found in this company.");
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
                    'INSERT INTO purchases (company_id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$cid, $ref, $supplierId, $supplierName, round($totalCost, 2), $notes, $user['id'], $user['fullName'], $now]);
                $purId = (int) $pdo->lastInsertId();

                $insItem = $pdo->prepare('INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $updProd = $pdo->prepare('UPDATE products SET quantity = quantity + ?, cost_price = ?, updated_at = ? WHERE id = ? AND company_id = ?');
                $insMov = $pdo->prepare(
                    'INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at)
                     VALUES (?, ?, ?, ?, "purchase", ?, ?, ?, ?, ?, ?, ?, ?)'
                );

                foreach ($lines as $l) {
                    $newQty = $l['prevQty'] + $l['qty'];
                    $insItem->execute([$purId, $l['productId'], $l['name'], $l['sku'], $l['qty'], $l['unitCost'], $l['lineTotal']]);
                    $updProd->execute([$l['qty'], $l['unitCost'], $now, $l['productId'], $cid]);
                    $insMov->execute([$cid, $l['productId'], $l['name'], $l['sku'], $l['qty'], $l['prevQty'], $newQty, $ref, "Received from {$supplierName}", $user['id'], $user['fullName'], $now]);
                }

                log_activity($pdo, $cid, $user, 'Record Purchase', 'purchase', $ref, "Received stock from {$supplierName}");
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

    // Suppliers (Company Admin or Master)
    if ($parts[0] === 'suppliers') {
        require_admin_or_master($user);
        $cid = resolve_company_scope($pdo, $user);

        if ($method === 'GET' && count($parts) === 1) {
            $stmt = $pdo->prepare(
                'SELECT s.*, COUNT(p.id) AS product_count
                 FROM suppliers s
                 LEFT JOIN products p ON p.supplier_id = s.id AND p.company_id = s.company_id
                 WHERE s.company_id = ?
                 GROUP BY s.id
                 ORDER BY s.name ASC'
            );
            $stmt->execute([$cid]);
            json_out(['suppliers' => array_map('map_supplier', $stmt->fetchAll())]);
        }

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $name = trim((string) ($body['name'] ?? ''));
            if (!$name) {
                json_out(['error' => 'Supplier name is required.'], 400);
            }
            $pdo->prepare(
                'INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $cid,
                $name,
                trim((string) ($body['contactPerson'] ?? '')),
                trim((string) ($body['phone'] ?? '')),
                trim((string) ($body['email'] ?? '')),
                trim((string) ($body['address'] ?? '')),
                trim((string) ($body['notes'] ?? '')),
                now_mysql(),
            ]);
            $id = (int) $pdo->lastInsertId();
            log_activity($pdo, $cid, $user, 'Create Supplier', 'supplier', $id, "Added supplier {$name}");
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
                    'UPDATE suppliers SET name=?, contact_person=?, phone=?, email=?, address=?, notes=? WHERE id=? AND company_id=?'
                )->execute([
                    $name,
                    trim((string) ($body['contactPerson'] ?? '')),
                    trim((string) ($body['phone'] ?? '')),
                    trim((string) ($body['email'] ?? '')),
                    trim((string) ($body['address'] ?? '')),
                    trim((string) ($body['notes'] ?? '')),
                    $id,
                    $cid,
                ]);
                log_activity($pdo, $cid, $user, 'Update Supplier', 'supplier', $id, "Updated supplier {$name}");
                json_out(['ok' => true]);
            }
            if ($method === 'DELETE') {
                $pdo->prepare('DELETE FROM suppliers WHERE id = ? AND company_id = ?')->execute([$id, $cid]);
                log_activity($pdo, $cid, $user, 'Delete Supplier', 'supplier', $id, "Deleted supplier #{$id}");
                json_out(['ok' => true]);
            }
        }
    }

    // Users (Company Admin manages own company; Master Admin manages any company + master accounts)
    if ($parts[0] === 'users') {
        require_admin_or_master($user);

        if ($method === 'GET' && count($parts) === 1) {
            if (is_master($user)) {
                $filterCid = isset($_GET['companyId']) && $_GET['companyId'] !== '' && $_GET['companyId'] !== 'all'
                    ? (int) $_GET['companyId']
                    : null;
                if ($filterCid !== null) {
                    $stmt = $pdo->prepare(
                        'SELECT u.*, c.name AS company_name, c.code AS company_code
                         FROM users u LEFT JOIN companies c ON c.id = u.company_id
                         WHERE u.company_id = ? ORDER BY u.role ASC, u.full_name ASC'
                    );
                    $stmt->execute([$filterCid]);
                } else {
                    $stmt = $pdo->query(
                        'SELECT u.*, c.name AS company_name, c.code AS company_code
                         FROM users u LEFT JOIN companies c ON c.id = u.company_id
                         ORDER BY u.role ASC, c.name ASC, u.full_name ASC'
                    );
                }
                json_out(['users' => array_map('map_user', $stmt->fetchAll())]);
            } else {
                $cid = (int) $user['companyId'];
                $stmt = $pdo->prepare(
                    'SELECT u.*, c.name AS company_name, c.code AS company_code
                     FROM users u LEFT JOIN companies c ON c.id = u.company_id
                     WHERE u.company_id = ? ORDER BY u.role ASC, u.full_name ASC'
                );
                $stmt->execute([$cid]);
                json_out(['users' => array_map('map_user', $stmt->fetchAll())]);
            }
        }

        if ($method === 'POST' && count($parts) === 1) {
            $body = get_json_body();
            $uname = strtolower(trim((string) ($body['username'] ?? '')));
            $fullName = trim((string) ($body['fullName'] ?? ''));
            $pw = (string) ($body['password'] ?? '');
            $reqRole = (string) ($body['role'] ?? 'cashier');

            if (is_master($user)) {
                $role = in_array($reqRole, ['master_admin', 'administrator', 'cashier'], true) ? $reqRole : 'cashier';
                $targetCid = $role === 'master_admin' ? null : (!empty($body['companyId']) ? (int) $body['companyId'] : resolve_company_scope($pdo, $user));
            } else {
                if ($reqRole === 'master_admin') {
                    json_out(['error' => 'Only a Master Administrator can create Master accounts.'], 403);
                }
                $role = $reqRole === 'administrator' ? 'administrator' : 'cashier';
                $targetCid = (int) $user['companyId'];
            }

            if (!$uname || !$fullName || strlen($pw) < 4) {
                json_out(['error' => 'Username, full name, and password (min 4 chars) required.'], 400);
            }
            $dup = $pdo->prepare('SELECT id FROM users WHERE LOWER(username) = ?');
            $dup->execute([$uname]);
            if ($dup->fetch()) {
                json_out(['error' => "Username \"{$uname}\" is already taken."], 409);
            }

            $pdo->prepare(
                'INSERT INTO users (company_id, username, full_name, email, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
            )->execute([$targetCid, $uname, $fullName, trim((string) ($body['email'] ?? '')), password_hash($pw, PASSWORD_DEFAULT), $role, now_mysql()]);
            $newId = (int) $pdo->lastInsertId();
            log_activity($pdo, $targetCid, $user, 'Create User', 'user', $newId, "Created {$role} account {$uname}");
            json_out(['ok' => true, 'id' => $newId], 201);
        }

        if (count($parts) === 2 && is_numeric($parts[1])) {
            $id = (int) $parts[1];
            $stmt = $pdo->prepare('SELECT * FROM users WHERE id = ?');
            $stmt->execute([$id]);
            $existing = $stmt->fetch();
            if (!$existing) {
                json_out(['error' => 'User not found.'], 404);
            }
            if (!is_master($user) && ((int) $existing['company_id'] !== (int) $user['companyId'] || $existing['role'] === 'master_admin')) {
                json_out(['error' => 'Access denied for this user account.'], 403);
            }

            if ($method === 'PUT') {
                $body = get_json_body();
                $fullName = trim((string) ($body['fullName'] ?? $existing['full_name']));
                $email = trim((string) ($body['email'] ?? $existing['email']));
                $reqRole = (string) ($body['role'] ?? $existing['role']);

                if (is_master($user)) {
                    $role = in_array($reqRole, ['master_admin', 'administrator', 'cashier'], true) ? $reqRole : $existing['role'];
                    $targetCid = $role === 'master_admin'
                        ? null
                        : (array_key_exists('companyId', $body) && $body['companyId'] ? (int) $body['companyId'] : ($existing['company_id'] !== null ? (int) $existing['company_id'] : resolve_company_scope($pdo, $user)));
                } else {
                    if ($reqRole === 'master_admin') {
                        json_out(['error' => 'Cannot assign Master Administrator role.'], 403);
                    }
                    $role = $reqRole === 'administrator' ? 'administrator' : 'cashier';
                    $targetCid = (int) $user['companyId'];
                }

                $active = isset($body['active']) ? ((bool) $body['active'] ? 1 : 0) : (int) $existing['active'];
                if ($id === $user['id'] && (!$active || $role !== $user['role'])) {
                    json_out(['error' => 'Cannot deactivate or demote your own active account.'], 400);
                }
                $pwHash = !empty($body['password']) ? password_hash((string) $body['password'], PASSWORD_DEFAULT) : $existing['password_hash'];
                $pdo->prepare('UPDATE users SET company_id=?, full_name=?, email=?, role=?, active=?, password_hash=? WHERE id=?')
                    ->execute([$targetCid, $fullName, $email, $role, $active, $pwHash, $id]);
                log_activity($pdo, $targetCid, $user, 'Update User', 'user', $id, "Updated {$existing['username']}");
                json_out(['ok' => true]);
            }

            if ($method === 'DELETE') {
                if ($id === $user['id']) {
                    json_out(['error' => 'Cannot delete your own active account.'], 400);
                }
                $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
                log_activity($pdo, $existing['company_id'] !== null ? (int) $existing['company_id'] : null, $user, 'Delete User', 'user', $id, "Deleted user {$existing['username']}");
                json_out(['ok' => true]);
            }
        }
    }

    // History (Company-scoped; activity logs restricted to Master Admin)
    if ($route === 'history' && $method === 'GET') {
        $cid = resolve_company_scope($pdo, $user);

        $movStmt = $pdo->prepare('SELECT * FROM stock_movements WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 200');
        $movStmt->execute([$cid]);
        $activityRows = [];
        if (is_master($user)) {
            $actStmt = $pdo->prepare('SELECT * FROM activity_logs WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT 200');
            $actStmt->execute([$cid]);
            $activityRows = $actStmt->fetchAll();
        }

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
            ], $movStmt->fetchAll()),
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
            ], $activityRows),
        ]);
    }

    // Backup & Restore (Company-scoped for Company Admin or selected Company for Master Admin)
    if ($route === 'backup/export' && $method === 'GET') {
        require_admin_or_master($user);
        $cid = resolve_company_scope($pdo, $user);
        $format = strtolower((string) ($_GET['format'] ?? 'json'));

        $qByCid = function (string $sql) use ($pdo, $cid): array {
            $st = $pdo->prepare($sql);
            $st->execute([$cid]);
            return $st->fetchAll();
        };

        $tables = [
            'suppliers' => $qByCid('SELECT * FROM suppliers WHERE company_id = ? ORDER BY id ASC'),
            'products' => $qByCid('SELECT * FROM products WHERE company_id = ? ORDER BY id ASC'),
            'sales' => $qByCid('SELECT * FROM sales WHERE company_id = ? ORDER BY id ASC'),
            'saleItems' => $qByCid('SELECT si.* FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.company_id = ? ORDER BY si.id ASC'),
            'purchases' => $qByCid('SELECT * FROM purchases WHERE company_id = ? ORDER BY id ASC'),
            'purchaseItems' => $qByCid('SELECT pi.* FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id WHERE p.company_id = ? ORDER BY pi.id ASC'),
            'stockMovements' => $qByCid('SELECT * FROM stock_movements WHERE company_id = ? ORDER BY id ASC'),
        ];
        if (is_master($user)) {
            $tables['activityLogs'] = $qByCid('SELECT * FROM activity_logs WHERE company_id = ? ORDER BY id ASC');
        }

        log_activity($pdo, $cid, $user, 'Export Backup', 'backup', strtoupper($format), "Exported company #{$cid} backup");

        if ($format === 'sql') {
            header('Content-Type: application/sql; charset=utf-8');
            $out = ["-- StockLedger Company #{$cid} SQL Backup", "-- Exported at: " . gmdate('c'), ""];
            $sqlMap = [
                'suppliers' => $tables['suppliers'],
                'products' => $tables['products'],
                'sales' => $tables['sales'],
                'sale_items' => $tables['saleItems'],
                'purchases' => $tables['purchases'],
                'purchase_items' => $tables['purchaseItems'],
                'stock_movements' => $tables['stockMovements'],
            ];
            if (is_master($user)) {
                $sqlMap['activity_logs'] = $tables['activityLogs'];
            }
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
            'version' => 2,
            'companyId' => $cid,
            'exportedAt' => gmdate('c'),
            'exportedBy' => $user['fullName'],
            'data' => $tables,
        ]);
    }

    if ($route === 'backup/restore' && $method === 'POST') {
        require_admin_or_master($user);
        $cid = resolve_company_scope($pdo, $user);
        $body = get_json_body();
        $data = $body['data'] ?? null;
        if (!is_array($data) || !isset($data['products'], $data['suppliers'])) {
            json_out(['error' => 'Invalid backup file format.'], 400);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE si FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM sales WHERE company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE pi FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id WHERE p.company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM purchases WHERE company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM stock_movements WHERE company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM activity_logs WHERE company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM products WHERE company_id = ?')->execute([$cid]);
            $pdo->prepare('DELETE FROM suppliers WHERE company_id = ?')->execute([$cid]);

            $supMap = [];
            $insSup = $pdo->prepare('INSERT INTO suppliers (company_id, name, contact_person, phone, email, address, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['suppliers'] as $s) {
                $insSup->execute([$cid, $s['name'], $s['contact_person'] ?? '', $s['phone'] ?? '', $s['email'] ?? '', $s['address'] ?? '', $s['notes'] ?? '', now_mysql()]);
                $supMap[$s['id']] = (int) $pdo->lastInsertId();
            }

            $prodMap = [];
            $insProd = $pdo->prepare('INSERT INTO products (company_id, sku, name, category, unit, cost_price, sale_price, quantity, min_stock, supplier_id, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['products'] as $p) {
                $mappedSup = isset($p['supplier_id']) && isset($supMap[$p['supplier_id']]) ? $supMap[$p['supplier_id']] : null;
                $insProd->execute([$cid, $p['sku'], $p['name'], $p['category'] ?? 'General', $p['unit'] ?? 'unit', (float) ($p['cost_price'] ?? 0), (float) ($p['sale_price'] ?? 0), (int) ($p['quantity'] ?? 0), (int) ($p['min_stock'] ?? 5), $mappedSup, now_mysql(), now_mysql()]);
                $prodMap[$p['id']] = (int) $pdo->lastInsertId();
            }

            $saleMap = [];
            $insSale = $pdo->prepare('INSERT INTO sales (company_id, invoice_number, customer_name, customer_phone, payment_method, subtotal, discount, total, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['sales'] ?? [] as $s) {
                $insSale->execute([$cid, $s['invoice_number'], $s['customer_name'], $s['customer_phone'] ?? '', $s['payment_method'] ?? 'Cash', (float) $s['subtotal'], (float) $s['discount'], (float) $s['total'], $s['notes'] ?? '', $user['id'], $s['created_by_name'] ?? $user['fullName'], now_mysql()]);
                $saleMap[$s['id']] = (int) $pdo->lastInsertId();
            }

            $insSaleItem = $pdo->prepare('INSERT INTO sale_items (sale_id, product_id, product_name, sku, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['saleItems'] ?? [] as $it) {
                if (!isset($saleMap[$it['sale_id']])) continue;
                $mappedProd = isset($it['product_id']) && isset($prodMap[$it['product_id']]) ? $prodMap[$it['product_id']] : null;
                $insSaleItem->execute([$saleMap[$it['sale_id']], $mappedProd, $it['product_name'], $it['sku'], (int) $it['quantity'], (float) $it['unit_price'], (float) $it['line_total']]);
            }

            $purMap = [];
            $insPur = $pdo->prepare('INSERT INTO purchases (company_id, reference_number, supplier_id, supplier_name, total_cost, notes, created_by, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['purchases'] ?? [] as $p) {
                $mappedSup = isset($p['supplier_id']) && isset($supMap[$p['supplier_id']]) ? $supMap[$p['supplier_id']] : null;
                $insPur->execute([$cid, $p['reference_number'], $mappedSup, $p['supplier_name'], (float) $p['total_cost'], $p['notes'] ?? '', $user['id'], $p['created_by_name'] ?? $user['fullName'], now_mysql()]);
                $purMap[$p['id']] = (int) $pdo->lastInsertId();
            }

            $insPurItem = $pdo->prepare('INSERT INTO purchase_items (purchase_id, product_id, product_name, sku, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['purchaseItems'] ?? [] as $it) {
                if (!isset($purMap[$it['purchase_id']])) continue;
                $mappedProd = isset($it['product_id']) && isset($prodMap[$it['product_id']]) ? $prodMap[$it['product_id']] : null;
                $insPurItem->execute([$purMap[$it['purchase_id']], $mappedProd, $it['product_name'], $it['sku'], (int) $it['quantity'], (float) $it['unit_cost'], (float) $it['line_total']]);
            }

            $insMov = $pdo->prepare('INSERT INTO stock_movements (company_id, product_id, product_name, sku, movement_type, quantity_change, previous_qty, new_qty, reference, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($data['stockMovements'] ?? [] as $m) {
                $mappedProd = isset($m['product_id']) && isset($prodMap[$m['product_id']]) ? $prodMap[$m['product_id']] : null;
                $insMov->execute([$cid, $mappedProd, $m['product_name'], $m['sku'], $m['movement_type'], (int) $m['quantity_change'], (int) $m['previous_qty'], (int) $m['new_qty'], $m['reference'] ?? '', $m['note'] ?? '', $user['id'], $m['user_name'] ?? $user['fullName'], now_mysql()]);
            }

            log_activity($pdo, $cid, $user, 'Restore Backup', 'backup', 'JSON', "Restored company #{$cid} backup");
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
