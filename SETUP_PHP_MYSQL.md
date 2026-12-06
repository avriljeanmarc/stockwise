# Running StockLedger with PHP & MySQL

This project includes a complete **PHP 8+ & MySQL** backend (`schema.sql`, `config.php`, `api.php`, `.htaccess`) paired with the vanilla **HTML, CSS, and JavaScript** frontend (`index.html`, `styles.css`, `i18n.js`, `app.js`).

## 1. Create the MySQL Database

Import `schema.sql` into MySQL (via phpMyAdmin, MySQL Workbench, or CLI):

```bash
mysql -u root -p < schema.sql
```

## 2. Configure Database Credentials

Edit `config.php` (or set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` environment variables):

```php
define('DB_HOST', '127.0.0.1');
define('DB_PORT', '3306');
define('DB_NAME', 'stockledger');
define('DB_USER', 'root');
define('DB_PASS', '');
```

## 3. Run Locally

- **XAMPP / WAMP / Laragon / Apache**: Copy all project files (`index.html`, `styles.css`, `i18n.js`, `app.js`, `api.php`, `config.php`, `.htaccess`) into your web root (e.g. `htdocs/stockledger/`) and visit `http://localhost/stockledger/`.
- **PHP Built-in Server**:
  ```bash
  php -S localhost:8000
  ```
  Then open `http://localhost:8000` (the frontend automatically detects `api.php?route=...` even without Apache `mod_rewrite`).

## Default Accounts (Seeded Automatically)

- **Master Administrator (Platform-Wide)**: `master` / `master123` — Manage all companies, suspend/activate workspaces, create company admins, and switch into any company workspace.
- **Apex Retail & Hardware (`APEX`)**:
  - **Company Administrator**: `admin` / `admin123`
  - **Company Cashier**: `cashier` / `cashier123`
- **BlueWave Pharmacy & Care (`BLUEWAVE`)**:
  - **Company Administrator**: `blueadmin` / `blue123`
  - **Company Cashier**: `bluecashier` / `blue123`

