function isApiRequest(request) {
  return request.path === "/api" || request.path.startsWith("/api/");
}

function getIpAddress(request) {
  if (request.ip) {
    return request.ip;
  }
  if (request.socket && request.socket.remoteAddress) {
    return request.socket.remoteAddress;
  }
  return null;
}

export function createAuditMiddleware(dependencies) {
  return function auditRequest(request, response, next) {
    if (!isApiRequest(request) || request.method === "OPTIONS") {
      next();
      return;
    }

    const requestPath = request.path;
    response.on("finish", function recordFinishedRequest() {
      const actor = request.user || {};
      const userAgent = request.headers["user-agent"] || null;
      const log = {
        audit_log_id: dependencies.idGenerator.nextId(),
        actor_user_id: actor.user_id || null,
        actor_username: actor.username || null,
        actor_role: actor.role || null,
        method: request.method,
        path: requestPath,
        status_code: response.statusCode,
        ip_address: getIpAddress(request),
        user_agent: userAgent,
        created_at: dependencies.clock.nowIso()
      };

      // shortcut: audit writes are best effort after the response, capture aborted requests if completeness becomes required.
      dependencies.auditLogRepository.save(log).catch(function reportAuditFailure(error) {
        console.error("Failed to write audit log", error);
      });
    });

    next();
  };
}
