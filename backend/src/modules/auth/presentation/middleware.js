import { ROLES } from "../domain/domain.js";
import { ForbiddenError, UnauthorizedError } from "../../../shared/domain/errors.js";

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

export function createRequireAuthOrOwnerForWrite(authMiddleware) {
  return function checkAuth(request, response, next) {
    if (request.method === "GET") {
      authMiddleware.requireAuth(request, response, next);
    } else {
      authMiddleware.requireRole([ROLES.OWNER])(request, response, next);
    }
  };
}

export function createRequireOwnerForProductTransactions(authMiddleware) {
  return function checkProductTransactions(request, response, next) {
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
    authMiddleware.requireRole([ROLES.OWNER])(request, response, next);
  };
}

export function createAuthMiddleware(authUseCases) {
  return {
    async authenticate(request, response, next) {
      try {
        const authHeader = request.headers.authorization;
        if (authHeader && authHeader.startsWith("Bearer ")) {
          const token = authHeader.slice(7).trim();
          if (token) {
            const user = await authUseCases.getCurrentUser({ token: token });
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
    },

    requireAuth(request, response, next) {
      if (!request.user) {
        throw new UnauthorizedError("Authentication required");
      }
      next();
    },

    requireRole(allowedRoles) {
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
  };
}
