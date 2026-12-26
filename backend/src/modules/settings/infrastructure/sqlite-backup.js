import fs from "node:fs";
import path from "node:path";
import { DatabaseBackupUnavailableError } from "../domain/domain.js";
import { buildVacuumIntoSql } from "./queries.js";

export function createSqliteBackupService(dependencies) {
  return {
    async createBackup() {
      const databasePath = dependencies.databasePath;
      if (!databasePath || databasePath === ":memory:" || !fs.existsSync(databasePath)) {
        throw new DatabaseBackupUnavailableError();
      }

      const backupPath = path.join(
        path.dirname(databasePath),
        "backup-" + dependencies.idGenerator.nextId() + ".db"
      );
      const safeSqlPath = backupPath
        .replace(/\\/g, "/")
        .replace(/'/g, "''");
      dependencies.database.exec(buildVacuumIntoSql(safeSqlPath));

      return {
        path: backupPath,
        cleanup() {
          fs.unlink(backupPath, function onUnlink() {});
        }
      };
    }
  };
}
