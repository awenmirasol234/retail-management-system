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
   - Resides in `modules/<module>/domain/` (such as `domain.js`).
   - Defines core entities, business validation, domain errors, and repository port contracts.
   - Must remain pure JavaScript: zero imports from Express, SQLite, React, or third-party libraries.
2. **Application Layer**:
   - Resides in `modules/<module>/application/` (such as `use-cases.js` or `<feature>-use-cases.js`).
   - Coordinates business workflows, validates use-case input, orchestrates transactions via `UnitOfWork`.
   - Injects repository ports, system clocks, ID generators, and security adapters; never directly references databases or HTTP code.
3. **Infrastructure Layer**:
   - Resides in `modules/<module>/infrastructure/` (such as `sqlite-repo.js`, `queries.js`, `modules/auth/infrastructure/crypto.js`, `modules/settings/infrastructure/sqlite-backup.js`, and `modules/inventory/infrastructure/image-service.js`) and `db/sqlite.js`.
   - Implements domain repository ports using plain SQL with `node:sqlite`.
   - Manages DDL, pragmas (`PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL` for disk databases), and parameter binding.
   - Exposes all repository and unit-of-work methods as asynchronous (`async`).
4. **Presentation Layer**:
   - Backend routes (`modules/<module>/presentation/routes.js`) translate HTTP requests, parse query/body inputs, and delegate to application use cases.
   - Frontend UI (`frontend/src/pages/` and `frontend/src/components/`) renders views and delegates API operations to `frontend/src/api.js`.
   - Routes and UI components must never execute database queries or implement core business rules.

Each business module lives under `backend/src/modules/<module>/` with `module.js` at the module root and four explicit layer folders: `domain/`, `application/`, `infrastructure/`, and `presentation/`. Shared cross-cutting helpers live under `backend/src/shared/{domain,http,infrastructure}/`.

Authentication use cases and the session repository receive the same auth-crypto adapter from `app.js`. Keep PIN hashing, token creation, and token hashing out of the auth domain module.

---

## 2. Directory & Module Structure

The backend uses a modular monolith with layered architecture:

```text
backend/src/
├── shared/
│   ├── domain/              # Decimal helpers, errors, base validation, features, ID and clock ports
│   ├── http/                # CORS, security headers, HTTP error handler
│   └── infrastructure/      # CSV/XLSX helpers, URL SSRF security
├── db/                      # SQLite connection, schema.sql, UnitOfWork, seed execution, row mapping
├── modules/
│   └── <module>/            # auth, inventory, sales, credit, shifts, expenses, reports, settings
│       ├── module.js        # Module composition (wires repos, use cases, RBAC, and routes)
│       ├── domain/          # Entities, business rules, domain errors, port contracts
│       ├── application/     # Application use cases
│       ├── infrastructure/  # SQLite repositories and external adapters
│       └── presentation/    # Express routes and upload/auth middleware
├── app.js                   # Composition root: registers modules and shared middleware
└── server.js                # Environment configuration, HTTP listener, and graceful shutdown

frontend/src/
├── api.js                   # Single REST API client for all Express endpoints
├── format.js                # Peso (₱), 4-decimal quantity, and Asia/Manila date formatters
├── products.js              # Product search filters and stock-level classifications
├── cart.js                  # Pure cart math (subtotals, discounts, tingi conversions, totals)
├── chart-data.js            # Chart data transformations for dashboard and reports
├── escpos.js                # ESC/POS byte stream builder for 58mm/80mm thermal receipts
├── printer.js               # Web Serial / WebUSB thermal printer transport and preferences
├── export.js                # Client-side CSV generator and print helpers
├── fullscreen.js            # Browser fullscreen toggle helpers
├── navigation.js            # Route keys, path mappings, role visibility definitions
├── printer.js               # Web Serial / WebUSB thermal printer transport and preferences
├── use-delayed-skeleton.js  # Delayed loading skeleton visibility hook
├── use-pos-animation.js     # POS UI transition helpers
├── version.js               # Frontend application version constant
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
