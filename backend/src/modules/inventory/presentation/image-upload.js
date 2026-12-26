import multer from "multer";
import { ValidationError } from "../../../shared/domain/errors.js";
import { MAX_PRODUCT_IMAGE_SIZE_BYTES } from "../domain/image-constants.js";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function createProductImageUpload() {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PRODUCT_IMAGE_SIZE_BYTES },
    fileFilter(request, file, callback) {
      if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        callback(new ValidationError("Only JPEG, PNG, and WebP images are allowed"));
        return;
      }
      callback(null, true);
    }
  });
}
