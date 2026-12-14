import multer from "multer";
import { DomainError } from "./errors.js";

export function createErrorHandler() {
  return function handleError(error, request, response, next) {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof DomainError) {
      response.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message
        }
      });
      return;
    }

    if (error instanceof multer.MulterError) {
      response.status(400).json({
        error: {
          code: "UPLOAD_ERROR",
          message: error.message
        }
      });
      return;
    }

    if (error instanceof SyntaxError && error.type === "entity.parse.failed") {
      response.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request body must contain valid JSON"
        }
      });
      return;
    }

    console.error("Unhandled backend error", error);
    response.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error"
      }
    });
  };
}
