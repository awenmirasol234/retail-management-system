import {
  parseNonNegativeOffset,
  parsePositiveLimit
} from "../shared/validation.js";

export async function listAuditLogs(dependencies, input) {
  const safeInput = input || {};
  const limit = parsePositiveLimit(safeInput.limit, 25, "limit");
  const offset = parseNonNegativeOffset(safeInput.offset, 0, "offset");
  return dependencies.auditLogRepository.list({
    limit: limit,
    offset: offset
  });
}
