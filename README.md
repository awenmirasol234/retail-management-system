# Store Management System

Retail Management System is a local-first point-of-sale (POS) and inventory management system
for Philippine retail stores such as sari-sari stores and mini-groceries.

Use this README for prerequisites, local setup, seeding, deployment entry points, and verification commands. Detailed rules belong in the linked architecture and domain documents.

- **Currency**: Philippine Peso (`₱`), stored as scaled integer centavos (`× 100`).
- **Timezone**: `Asia/Manila` (`UTC+8`) for business-day calculations and receipt sequencing.
- **Backend**: Node.js 24, Express, plain SQL via `node:sqlite`, Vitest.
- **Frontend**: React 19, Vite, Tailwind CSS v4, Vitest.
- **Deployment**: Docker Compose with Nginx reverse proxy and a persistent SQLite volume.

---

## 1. Prerequisites

- Node.js 24 or compatible
- npm 10+
- Docker and Docker Compose (for containerized execution)

---

## 2. Local Development Setup

### Step 1: Install Dependencies

```bash
cd backend && npm ci
cd ../frontend && npm ci
```

### Step 2: Start the Backend API Server

The backend requires `PORT`, `DATABASE_PATH`, and `UPLOADS_DIR`. Default port is `3001`.

**PowerShell (Windows):**

```powershell
cd backend
$env:PORT="3001"
$env:DATABASE_PATH="./data/store.db"
$env:UPLOADS_DIR="./uploads"
npm start
```

**Bash (Linux / macOS):**

```bash
cd backend
PORT=3001 DATABASE_PATH=./data/store.db UPLOADS_DIR=./uploads npm start
```

### Step 3: Start the Frontend Application

In a separate terminal:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/uploads` requests to `http://localhost:3001`.

For a development start of both services, run `python dev.py` from the repository root.

To test a production frontend build locally or over a LAN, run `python prod.py`
from the repository root. It builds the frontend, starts the backend on port
`3001`, and serves the Vite preview on port `4173`.

### Step 4: First-Time Setup & Authentication

1. Open `http://localhost:5173` in a browser.
2. Complete the setup wizard to create the initial `OWNER` account and PIN.
3. Use the created PIN to sign in.
4. Route-level authentication and role checks are always enforced.

---

## 3. Feature Configuration

Staff management and roles are always enabled. Optional features such as cash
drawer management, customer credit, and selling options can be configured with
environment variables. See
[docs/feature-configuration.md](docs/feature-configuration.md) for the short
beginner guide and examples.

---

## 4. Database Seeding & Reset

Run all seed commands from `backend/`:

- **Seed Reference Data**:
  ```bash
  npm run seed
  ```
  Applies base units and product categories only.

- **Seed Demo Data**:
  ```bash
  npm run seed:demo
  ```
  Applies reference data plus suppliers, 50 sample products, selling options, initial inventory movements, and sample sales transactions.

- **Reset Reference Data**:
  ```bash
  npm run seed:reset
  ```

- **Reset and Seed Demo Data**:
  ```bash
  npm run seed:reset:demo
  ```
  > [!WARNING]
  > Reset commands remove all products, selling options, inventory transactions, sales, returns, customer accounts, credit records, cashier shifts, and user accounts. `store_settings` are retained.

---

## 5. Docker Deployment

Deploy the entire stack (Nginx frontend proxy on port `8080` + private Express backend) with Docker Compose:

### Start Services

```bash
docker compose up -d --build
docker compose exec backend node src/db/seed.js
```

Use `docker compose exec backend node src/db/seed.js --demo` when a demo catalog and sample sales are needed.

Open `http://localhost:8080`.

The GitHub Actions workflow at `.github/workflows/ci.yml` runs backend and
frontend tests on pushes to `main`. After tests pass, it builds and publishes
the backend and frontend images to GitHub Container Registry. The separate
`.github/workflows/cd.yml` workflow then triggers the deployment webhook after
CI succeeds.

Set the `RMS_DEPLOY_TOKEN` GitHub Actions secret to the same token used by the
deployment server.

### Update Published Services

From the repository root, run:

```bash
python deploy.py
```

The helper pulls the published images, then starts the services and removes
orphaned containers.

To trigger an update from a deployment webhook, set `RMS_DEPLOY_TOKEN` to a
random 32-character-or-longer secret and run:

```bash
python deploy/deploy-webhook.py
```

Send an authenticated `POST /rms` request to port `18743`. Keep this endpoint
behind HTTPS or a private network.

### Operational Commands

- **Check service status**: `docker compose ps`
- **Follow backend logs**: `docker compose logs -f backend`
- **Stop containers**: `docker compose down`
- **Purge volume and data**: `docker compose down -v` *(Deletes database and image uploads)*

For production image tags, updates, and rollbacks, see [docs/docker-deployment.md](docs/docker-deployment.md).

---

## 6. Verification & Testing

Run test suites before every commit:

- **Backend Tests (Unit & SQLite Integration)**:
  ```bash
  cd backend && npm test
  ```

- **Frontend Tests (Components, Cart & POS)**:
  ```bash
  cd frontend && npm test
  ```

- **Frontend Production Build**:
  ```bash
  cd frontend && npm run build
  ```

- **Diff & Whitespace Check**:
  ```bash
  git diff --check
  ```

---

## 7. Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md): Clean Architecture layers, module layout, data scaling, and API contracts.
- [CONTRIBUTING.md](CONTRIBUTING.md): Pre-change requirements, development constraints, and verification procedures.
- [AGENTS.md](AGENTS.md): Mandatory rules, code conventions, and execution boundaries for coding agents.
- [docs/product-inventory-and-selling-options.md](docs/product-inventory-and-selling-options.md): Core domain specifications, selling modes, and inventory calculation formulas.
- [docs/store-management-system-plan.md](docs/store-management-system-plan.md): Architectural roadmap and current implementation status.
- [docs/design-system.md](docs/design-system.md): Tailwind v4 design tokens, POS cockpit layout, and UI component specifications.
- [docs/docker-deployment.md](docs/docker-deployment.md): Container architecture, image publishing, and volume maintenance.
- [docs/feature-configuration.md](docs/feature-configuration.md): Beginner guide to optional feature flags and store modes.
- [.github/workflows/ci.yml](.github/workflows/ci.yml): Continuous integration, tests, and container image publishing.
