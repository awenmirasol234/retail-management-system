import multer from "multer";
import { DomainError } from "../domain/errors.js";

function sendError(response, statusCode, code, message) {
  response.status(statusCode).json({
    error: {
      code: code,
      message: message
    }
  });
}

export function createErrorHandler() {
  return function handleError(error, request, response, next) {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof DomainError) {
      sendError(response, error.statusCode, error.code, error.message);
      return;
    }

    if (error instanceof multer.MulterError) {
      sendError(response, 400, "UPLOAD_ERROR", error.message);
      return;
    }

    if (error instanceof SyntaxError && error.type === "entity.parse.failed") {
      sendError(response, 400, "VALIDATION_ERROR", "Request body must contain valid JSON");
      return;
    }

    console.error("Unhandled backend error", error);
    sendError(response, 500, "INTERNAL_ERROR", "Internal server error");
  };
}
