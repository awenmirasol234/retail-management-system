import { ROLES } from "../auth/domain.js";
import { requireRole } from "../auth/middleware.js";
import { createAuditRouter } from "./routes.js";
import { listAuditLogs } from "./use-cases.js";
import { createSqliteAuditLogRepository } from "./sqlite-repo.js";

export function createAuditRepositories(database) {
  return {
    auditLogRepository: createSqliteAuditLogRepository(database)
  };
}

export function createAuditUseCases(sharedDeps) {
  return {
    listAuditLogs: function (input) {
      return listAuditLogs(sharedDeps, input);
    }
  };
}

export function mountAuditRoutes(app, useCases) {
  app.use("/api/audit-logs", requireRole([ROLES.OWNER]));
  app.use("/api/audit-logs", createAuditRouter({ useCases: useCases }));
}
