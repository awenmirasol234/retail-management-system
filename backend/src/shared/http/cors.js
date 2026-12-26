import { ValidationError } from "../domain/errors.js";

function parseAllowedOrigins(rawOrigins) {
  if (rawOrigins === undefined || rawOrigins === null || rawOrigins === "") {
    return [];
  }
  if (typeof rawOrigins !== "string") {
    throw new ValidationError("CORS_ORIGIN must be a comma-separated list of origins");
  }

  const origins = [];
  const values = rawOrigins.split(",");
  for (let index = 0; index < values.length; index = index + 1) {
    const origin = values[index].trim();
    if (origin) {
      if (origin === "*") {
        throw new ValidationError("CORS_ORIGIN must list explicit origins");
      }
      origins.push(origin);
    }
  }
  return origins;
}

function isAllowedOrigin(origin, allowedOrigins) {
  return allowedOrigins.includes(origin);
}

export function createCorsMiddleware(options) {
  let rawOrigins;
  if (options) {
    rawOrigins = options.origins;
  }
  const allowedOrigins = parseAllowedOrigins(rawOrigins);

  return function corsMiddleware(request, response, next) {
    const origin = request.headers.origin;
    const hasAllowedOrigin = origin && isAllowedOrigin(origin, allowedOrigins);

    if (hasAllowedOrigin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }

    if (request.method === "OPTIONS") {
      if (origin && !hasAllowedOrigin) {
        response.sendStatus(403);
        return;
      }
      response.sendStatus(204);
      return;
    }
    next();
  };
}
