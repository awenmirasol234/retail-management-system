# Retail Management System — Architecture & Implementation Status

Authoritative status, architectural contracts, implemented capabilities, and remaining deployment notes.

Use this document to understand project scope, reported implementation status, and deferred work. It is a planning reference; use [ARCHITECTURE.md](../ARCHITECTURE.md) for detailed layer contracts and the domain specifications for business rules.

---

## 1. System Scope & Architecture

Retail Management System is a local-first retail point-of-sale (POS) and inventory management system designed for Philippine retail stores (Sari-Sari stores, mini-groceries).

### Core Standards
- **Currency**: Philippine Peso (`₱`), stored in database as integer centavos (`× 100`).
- **Timezone**: `Asia/Manila` (`UTC+8`) for business-day calculations and receipt sequencing (`YYYYMMDD-####`).
- **Architecture**: Module-first Clean Architecture. Inward dependency rule: Presentation $\to$ Application $\to$ Domain $\leftarrow$ Infrastructure.
- **Transactions**: All multi-table updates (sales checkout, returns, restock) execute inside an atomic `UnitOfWork`.

---

## 2. Technology Stack & Storage Standards

| Component | Technology | Role & Storage Pattern |
| :--- | :--- | :--- |
| **Backend API** | Node.js 24, Express, ESM | REST API server, Clean Architecture modules, centralized error handling |
| **Persistence** | SQLite (`node:sqlite`) | Synchronous WAL-mode database with scaled integer storage (`PRAGMA foreign_keys = ON`) |
| **Frontend UI** | React 19, Vite, Tailwind v4 | Desktop POS cockpit, admin management screens, responsive mobile layout |
| **Frontend State** | React built-in (`useState`) | Component state; no external state management libraries |
| **Containerization** | Docker Compose + Nginx | Reverse proxy (`:8080`) routing to private backend (`:3001`) with persistent volume |
| **Testing** | Vitest | In-memory unit tests, SQLite integration tests, route contract tests |

---

## 3. Implemented Modules & Capabilities

### 3.1 Inventory Management (`backend/src/inventory/`)
- Product catalog CRUD with soft delete (`deleted_at`) and temporary disablement (`is_active = 0`).
- Category and supplier management.
- Selling options (packs, bundles, promos, weight/volume presets).
- Global barcode uniqueness across `products` and `product_selling_options`.
- Image attachments stored in `uploads/products/` with static serving.
- Initial stock is recorded in the inventory audit ledger, alongside bulk stock-in with pack multiplier, stock adjustments (`ADJUSTMENT`, `DAMAGED`, `EXPIRED`), and low-stock alerts.
- Bulk product setup and export via RFC 4180 CSV and Excel (`.xlsx`) import, template download, and export with barcode conflict protection, auto-categorization, unit alias normalization, and stock adjustment auditing.

### 3.2 Sales & POS Checkout (`backend/src/sales/`)
- Fast POS checkout supporting default base units, preset selling options, and ad-hoc custom peso ("tingi") sales.
- Atomic stock deduction and sales item snapshots (`unit_price`, `unit_cost`, `base_quantity`, `option_name_snapshot`).
- Daily sequential receipt generation (`YYYYMMDD-0001`).
- Line-item and order-level discount handling.
- Sales returns restoring inventory and processing cash or credit refunds.

### 3.3 Customer Credit / Utang Ledger (`backend/src/credit/`)
- Customer profile management with credit limits and running balance tracking.
- Payment breakdown support: `CASH` or `CREDIT`.
- Credit transactions audit ledger (`CHARGE`, `PAYMENT`, `RETURN_ADJUSTMENT`).

### 3.4 User Roles & Cashier Shifts (`backend/src/auth/` & `backend/src/shifts/`)
- Role-Based Access Control: `OWNER` (full administrative rights) and `CASHIER` (POS and shift duties).
- First-time wizard creating the initial `OWNER` account; scrypt PIN hashing; hashed session-token storage; and protection against removing the last active owner.
- Cashier shift tracking: opening cash, cash movements (`CASH_IN`, `CASH_OUT`), expected cash calculation, variance reconciliation, shift closing, and shift validation for drawer-related activity.

### 3.5 Reports & Analytics (`backend/src/reports/`)
- Daily sales, gross revenue, net profit (`SUM(subtotal - base_quantity * unit_cost)`).
- Product sales performance rankings.
- Inventory valuation and stock movement audit logs.
- Client-side CSV export, browser receipt print layout, and direct ESC/POS thermal printing (`frontend/src/escpos.js`, `frontend/src/printer.js`) over Web Serial and WebUSB.

### 3.6 Store Settings, Backups & Cloud Sync (`backend/src/settings/`)
- Store profile and receipt header/footer customization.
- Downloadable SQLite backup snapshots (`/api/settings/backup`).
- Manual and scheduled HTTP cloud backup sync (`cloud-sync.js`) using `OFF`, `HOURLY`, or `DAILY` intervals.
- Sound, receipt cashier display, and low-stock threshold settings.

### 3.7 Expense Tracking (`backend/src/expenses/`)
- Store expense recording with categories, amounts, and notes.
- Expense history listing and filtering for daily and monthly operational tracking.

### 3.8 Audit Logs (`backend/src/audit/`)
- Owner-only request audit history for API activity, including actor, route, response status, IP address, and timestamp.

---

## 4. Verification & Testing

Execute tests before every commit:

1. **Backend Tests**:
   ```bash
   cd backend && npm test
   ```
   *Verifies domain rules, in-memory use-case fakes, SQLite transactions, rollback integrity, and REST routes.*

2. **Frontend Tests & Build**:
   ```bash
   cd frontend && npm test
   cd frontend && npm run build
   ```
   *Verifies component rendering, POS cart math, responsive navigation, and Vite production bundle compilation.*

3. **Code Style & Diff Checks**:
   ```bash
   git diff --check
   ```

4. **Continuous Integration**:
   `.github/workflows/ci.yml` runs backend and frontend tests on pushes to
   `main`. Successful runs build and publish the two Docker images to GHCR.
   The workflow does not deploy to a server.

---

## 5. Implemented Capabilities

- **Direct Hardware ESC/POS Printer Adapter**: Implemented in `frontend/src/escpos.js` and `frontend/src/printer.js` using Web Serial and WebUSB for 58mm/80mm thermal printers, alongside `@media print` browser printing.
- **Automated Cloud Sync**: Implemented in `backend/src/settings/cloud-sync.js` and `backend/src/settings/sqlite-backup.js` with configurable HTTP snapshot uploads (`HOURLY` / `DAILY`) and manual sync triggers.

## 6. Operational Constraints

- SQLite writes are serialized within one backend process. Do not run multiple
  API instances against the same database file without an external locking
  strategy.
- Docker persists both the SQLite database and uploaded product images in the
  `rms-data` volume.
- The backend must remain private behind the frontend proxy unless CORS and
  network exposure are explicitly reviewed.
