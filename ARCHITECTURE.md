# Architecture Specification

Clean Architecture rules, module responsibilities, persistence boundaries, and API contracts.

Use this document when changing module boundaries, data access, API contracts, or application composition. Domain-specific inventory rules are defined in [the inventory specification](docs/product-inventory-and-selling-options.md).

---

## 1. Core Architectural Rules

Dependencies must strictly point inward:

```
[ Presentation (Routes, Pages) ]
            ↓
  [ Application (Use Cases) ]
            ↓
       [ Domain (Rules, Ports) ]
            ↑
[ Infrastructure (SQLite Adapters) ]
```

1. **Domain Layer**:
   - Resides in `<module>/domain.js`.
   - Defines core entities, business validation, domain errors, and repository port contracts.
   - Must remain pure JavaScript: zero imports from Express, SQLite, React, or third-party libraries.
2. **Application Layer**:
   - Resides in `<module>/use-cases.js`.
   - Coordinates business workflows, validates use-case input, orchestrates transactions via `UnitOfWork`.
   - Injects repository ports, system clocks, ID generators, and security adapters; never directly references databases or HTTP code.
3. **Infrastructure Layer**:
   - Resides in `<module>/sqlite-repo.js`, `db/sqlite.js`, and adapters such as `auth/crypto.js` and `settings/sqlite-backup.js`.
   - Implements domain repository ports using plain SQL with `node:sqlite`.
   - Manages DDL, pragmas (`PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL` for disk databases), and parameter binding.
   - Exposes all repository and unit-of-work methods as asynchronous (`async`).
4. **Presentation Layer**:
   - Backend routes (`<module>/routes.js`) translate HTTP requests, parse query/body inputs, and delegate to application use cases.
   - Frontend UI (`frontend/src/pages/` and `frontend/src/components/`) renders views and delegates API operations to `frontend/src/api.js`.
   - Routes and UI components must never execute database queries or implement core business rules.

Oversized modules use flat sibling files by responsibility, not subfolders. `inventory/` splits use cases into `product-use-cases.js`, `stock-use-cases.js`, `catalog-use-cases.js`, `import-export-use-cases.js`, and `export-use-cases.js`; CSV row/header validation lives in `csv-import-domain.js`; the product image upload factory lives in `image-upload.js`. `auth/` splits user management factories into `user-use-cases.js` with shared credential/user-field helpers in `user-helpers.js`.

Authentication use cases and the session repository receive the same auth-crypto adapter from `app.js`. Keep PIN hashing, token creation, and token hashing out of the auth domain module.

---

## 2. Directory & Module Structure

The project uses a flat, single-level module structure:

```text
backend/src/
├── shared/                  # Decimal helpers, errors, base validation, ID and clock ports, HTTP error handler
├── db/                      # SQLite connection, schema.sql, UnitOfWork, seed execution, shared row-mapping helpers
├── auth/                    # PIN hashing (scrypt), sessions, RBAC middleware, user routes, user management use cases
├── inventory/               # Products, selling options, categories, suppliers, stock movements, CSV/XLSX import-export
├── sales/                   # POS checkout (`sale-use-cases.js`), returns (`return-use-cases.js`), receipt sequencing
├── credit/                  # Customers, credit limit enforcement, utang ledgers
├── shifts/                  # Cashier shifts, cash movements, drawer reconciliation
├── expenses/                # Expense records and linked cash movements
├── reports/                 # Daily/monthly sales summaries, inventory valuation, profit metrics
├── settings/                # Store settings, receipt config, SQLite backup, cloud sync
├── app.js                   # Composition root: wires repos, use cases, middleware, routers
└── server.js                # Environment configuration and HTTP listener entry point

frontend/src/
├── api.js                   # Single REST API client for all Express endpoints
├── format.js                # Peso (₱), 4-decimal quantity, and Asia/Manila date formatters
├── products.js              # Product search filters and stock-level classifications
├── cart.js                  # Pure cart math (subtotals, discounts, tingi conversions, totals)
├── chart-data.js            # Chart data transformations for dashboard and reports
├── escpos.js                # ESC/POS byte stream builder for 58mm/80mm thermal receipts
├── printer.js               # Web Serial / WebUSB thermal printer transport and preferences
├── export.js                # Client-side CSV generator and print helpers
├── navigation.js            # Route keys, path mappings, role visibility definitions
├── components/              # Shared UI primitives (buttons, inputs, modals, layout, stat cards)
├── pages/                   # Page screens (POS, Inventory, Customers, Shifts, Reports, etc.)
├── App.jsx                  # Root state orchestration (auth check, page router, debug overlay)
└── main.jsx                 # Vite application mount
```

The frontend uses React state and a small pathname-based navigator in
`App.jsx`; it does not use React Router or an external state-management library.
The POS cart and order discount are persisted in browser local storage so an
unfinished sale can survive a page refresh or session expiry.

---

## 3. Data Scaling & Persistence Rules

All financial and inventory metrics are stored in SQLite as scaled integers to avoid floating-point drift:

| Metric | Business Unit | Database Storage Representation | Conversion Helper |
| :--- | :--- | :--- | :--- |
| **Monetary Values** | Philippine Peso (`₱`), 2 decimals | Scaled integer centavos (`× 100`) | `toMoneyInt(val)` / `fromMoneyInt(int)` |
| **Quantities** | Base units, up to 4 decimals | Scaled integer ten-thousandths (`× 10,000`) | `toQuantityInt(val)` / `fromQuantityInt(int)` |

### Persistence Invariants

1. **Base Unit Canonical Inventory**: Stock is stored exclusively on `products.current_stock_int`. `product_selling_options` represent packaging or unit presets and never maintain independent stock.
2. **Snapshot Invariants**: Every `sales_items` row snapshots `unit_price_int`, `unit_cost_int`, `base_quantity_int`, and `option_name_snapshot` at the time of sale. Historical profit calculations remain immutable.
3. **Atomic Unit of Work**: Sales, inventory deductions, return adjustments, and shift cash transactions must execute inside a `unitOfWork.run()` transaction block.
4. **Soft Deletions**: Products are deactivated via `deleted_at`. Deleted products are excluded from POS catalog queries and inventory calculations while preserving historical relational integrity.
5. **Single-process SQLite writes**: `createSqliteUnitOfWork` serializes writes in one Node.js process and uses SQLite transactions/savepoints. Running multiple backend instances against the same SQLite file requires an external locking or single-writer strategy.

---

## 4. API & Security Contracts

### Standard REST Response Envelope

- **Success (`200 OK`, `201 Created`)**:
  ```json
  {
    "data": { ... }
  }
  ```
- **Failure (`400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `500 Internal`)**:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable safe explanation"
    }
  }
  ```

### Authentication & RBAC Rules

1. Route-level security is always enforced. There is no opt-out.
2. `OWNER` role is required for user administration, product and catalog changes, manual stock changes, and financial reports.
3. `CASHIER` role allows POS checkout, inventory browsing, recording customer utang payments, and opening/closing own shifts. The cashier dashboard shows inventory alerts.
4. Session bearer tokens are hashed before storage in `user_sessions`; raw tokens are returned only in login or setup responses.
5. At least one active `OWNER` account must remain. Internal stack traces, SQL syntax errors, database file paths, and PIN hashes must never leak in API response payloads.
6. JSON request bodies are limited to 1 MB, and list/report pagination inputs are bounded at the validation boundary.
7. Cross-origin access is disabled by default. Set `CORS_ORIGIN` to a comma-separated allowlist before exposing the Express port directly; production Compose keeps the backend private behind the frontend Nginx proxy.

### Health and Capability Endpoints

- `GET /api/health` returns `{ "data": { "status": "ok" } }`.
- `GET /api/capabilities` returns the active feature flags.
- Disabled feature routes return a `FEATURE_DISABLED` error rather than disappearing from the backend.

### Backup and Cloud Sync

The settings module can create a disk-based SQLite backup and optionally upload
that snapshot to an HTTP endpoint. Cloud sync is disabled by default, supports
`OFF`, `HOURLY`, and `DAILY` intervals, and is polled by the backend scheduler
when a file-backed database is in use. In-memory databases cannot create
downloadable backups.
