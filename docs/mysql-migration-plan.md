# MySQL Migration Plan (Deferred)

Instructions for replacing SQLite with a fresh MySQL database in Docker Compose.

> **Status:** Not implemented. The current application uses SQLite and
> `node:sqlite`; this plan is only for a future migration.

## Objective

Run the backend against MySQL without changing the frontend API or business
rules, while retaining the current domain and application layers.

## Execute

1. Add `mysql2` to the backend dependencies.
2. Create `backend/src/db/mysql.js` for pooling and transactions.
3. Convert all `modules/*/infrastructure/sqlite-repo.js` adapters to MySQL.
4. Convert `backend/src/db/schema.sql` to MySQL syntax, including foreign keys,
   indexes, and the one-open-shift trigger behavior.
5. Update `app.js`, `server.js`, `seed.js`, and `create-admin.js`.
6. Add a MySQL service, health check, and persistent volume to `compose.yaml`.
7. Replace `DATABASE_PATH` with MySQL environment variables.
8. Update `.env.example` and deployment documentation.
9. Seed the fresh MySQL database.
10. Test sales, inventory, credit, shifts, reports, authentication, backup
    behavior, and rollback behavior.

## Preserve

- Existing API responses.
- Domain rules and use cases.
- Product uploads in `/data/uploads`.
- Existing SQLite files as backups.

## Verify

- MySQL starts and becomes healthy.
- The backend connects successfully.
- Seeding and admin creation work.
- All backend tests pass.
- Production code no longer requires SQLite.
- No secrets are committed.

## Risks

- SQLite SQL and triggers need MySQL equivalents.
- Barcode uniqueness needs a MySQL-compatible design.
- Existing SQLite records will not be migrated by this plan. A separate,
  tested data-export/import procedure is required before production use.
