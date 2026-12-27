import { ROLES } from "./domain.js";
import { ForbiddenError, UnauthorizedError } from "../shared/errors.js";

export function getRequestActor(request, fallbackCreatedBy) {
  let createdBy = fallbackCreatedBy;
  let actorUserId = null;
  if (request.user && request.user.username) {
    createdBy = request.user.username;
    actorUserId = request.user.user_id;
  }
  return {
    created_by: createdBy,
    actor_user_id: actorUserId
  };
}

export function requireAuth(request, response, next) {
  if (!request.user) {
    throw new UnauthorizedError("Authentication required");
  }
  next();
}

export function requireRole(allowedRoles) {
  return function checkRole(request, response, next) {
    if (!request.user) {
      throw new UnauthorizedError("Authentication required");
    }
    if (!allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError("Insufficient permissions");
    }
    next();
  };
}

export function requireAuthOrOwnerForWrite(request, response, next) {
  if (request.method === "GET") {
    requireAuth(request, response, next);
  } else {
    requireRole([ROLES.OWNER])(request, response, next);
  }
}

export function requireOwnerForProductTransactions(request, response, next) {
  let isTransactionsPath = false;
  if (request.method === "GET") {
    if (/^\/[^/]+\/transactions\/?$/.test(request.path)) {
      isTransactionsPath = true;
    }
  }
  if (!isTransactionsPath) {
    next();
    return;
  }
  requireRole([ROLES.OWNER])(request, response, next);
}

export function createAuthenticateMiddleware(getCurrentUser) {
  return async function authenticate(request, response, next) {
    try {
      const authHeader = request.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice(7).trim();
        if (token) {
          const user = await getCurrentUser({ token: token });
          if (user) {
            request.user = user;
            request.token = token;
          }
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
