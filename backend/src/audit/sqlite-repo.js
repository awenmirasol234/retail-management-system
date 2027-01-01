import { mapRows } from "../db/sqlite-mapping.js";
import { AUDIT_QUERIES } from "./queries.js";

function mapAuditLogRow(row) {
  if (!row) {
    return null;
  }
  return {
    audit_log_id: row.audit_log_id,
    actor_user_id: row.actor_user_id,
    actor_username: row.actor_username,
    actor_role: row.actor_role,
    method: row.method,
    path: row.path,
    status_code: row.status_code,
    ip_address: row.ip_address,
    user_agent: row.user_agent,
    created_at: row.created_at
  };
}

export function createSqliteAuditLogRepository(database) {
  const insertStmt = database.prepare(AUDIT_QUERIES.INSERT);
  const listStmt = database.prepare(AUDIT_QUERIES.LIST);
  const countStmt = database.prepare(AUDIT_QUERIES.COUNT);

  return {
    async save(log) {
      insertStmt.run({
        audit_log_id: log.audit_log_id,
        actor_user_id: log.actor_user_id,
        actor_username: log.actor_username,
        actor_role: log.actor_role,
        method: log.method,
        path: log.path,
        status_code: log.status_code,
        ip_address: log.ip_address,
        user_agent: log.user_agent,
        created_at: log.created_at
      });
      return log;
    },
    async list(filters) {
      const safeFilters = filters || {};
      const rows = listStmt.all(safeFilters.limit, safeFilters.offset);
      const countRow = countStmt.get();
      return {
        items: mapRows(rows, mapAuditLogRow),
        total: Number(countRow.total),
        limit: safeFilters.limit,
        offset: safeFilters.offset
      };
    }
  };
}
