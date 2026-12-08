import dns from "node:dns/promises";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { ValidationError } from "../shared/errors.js";
import { MAX_PRODUCT_IMAGE_SIZE_BYTES } from "./image-constants.js";

function isPrivateIpAddress(address) {
  const normalized = address.toLowerCase().split("%")[0];
  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) {
      return true;
    }
    if (parts[0] === 169 && parts[1] === 254) {
      return true;
    }
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
      return true;
    }
    if (parts[0] === 192 && parts[1] === 168) {
      return true;
    }
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) {
      return true;
    }
    return false;
  }

  if (ipVersion === 6) {
    if (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80:")
    ) {
      return true;
    }
    if (normalized.startsWith("::ffff:")) {
      return isPrivateIpAddress(normalized.slice(7));
    }
  }

  return false;
}

async function validateExternalImageUrl(url, dnsLookup) {
  if (typeof url !== "string" || url.trim().length === 0) {
    throw new ValidationError("Image URL is required");
  }
  const trimmed = url.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    throw new ValidationError("Only HTTP and HTTPS image URLs are supported");
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new ValidationError("Invalid image URL provided");
  }

  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw new ValidationError("Private or loopback image URLs are not permitted");
  }

  if (isPrivateIpAddress(hostname)) {
    throw new ValidationError("Private network image URLs are not permitted");
  }

  const lookup = dnsLookup || dns.lookup;
  let addresses;
  try {
    if (net.isIP(hostname)) {
      addresses = [{ address: hostname }];
    } else {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    }
  } catch {
    throw new ValidationError("Image host could not be resolved");
  }
  if (addresses.length === 0) {
    throw new ValidationError("Image host could not be resolved");
  }

  for (let index = 0; index < addresses.length; index = index + 1) {
    if (isPrivateIpAddress(addresses[index].address)) {
      throw new ValidationError("Private network image URLs are not permitted");
    }
  }

  return parsedUrl;
}

function hasSupportedImageSignature(buffer) {
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  const isWebp =
    buffer.toString("latin1", 0, 4) === "RIFF" &&
    buffer.toString("latin1", 8, 12) === "WEBP";
  return isJpeg || isPng || isWebp;
}

async function compressProductImage(buffer) {
  const imageError = "File is not a supported image format. Use a valid JPEG, PNG, or WebP.";
  if (!hasSupportedImageSignature(buffer)) {
    throw new ValidationError(imageError);
  }
  try {
    return await sharp(buffer)
      .autoOrient()
      .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new ValidationError(imageError);
  }
}

async function readResponseBody(response) {
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let totalLength = 0;

    while (true) {
      const result = await reader.read();
      if (result.done) {
        break;
      }
      const chunk = Buffer.from(result.value);
      totalLength = totalLength + chunk.length;
      if (totalLength > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
        await reader.cancel();
        throw new ValidationError("Downloaded image exceeds the maximum 2MB size limit");
      }
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, totalLength);
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const contentLengthNumber = Number(contentLength);
    if (
      Number.isInteger(contentLengthNumber) &&
      contentLengthNumber > MAX_PRODUCT_IMAGE_SIZE_BYTES
    ) {
      throw new ValidationError("Downloaded image exceeds the maximum 2MB size limit");
    }
  }
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length > MAX_PRODUCT_IMAGE_SIZE_BYTES) {
    throw new ValidationError("Downloaded image exceeds the maximum 2MB size limit");
  }
  return buffer;
}

async function downloadProductImageFromUrl(options) {
  let currentUrl = options.url;
  let fetchResponse = null;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount = redirectCount + 1) {
    await validateExternalImageUrl(currentUrl, options.dnsLookup);

    const fetchImpl = options.fetchImpl || globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      throw new ValidationError("Fetch client is not available in the runtime");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(function onTimeout() {
      controller.abort();
    }, 10000);

    try {
      fetchResponse = await fetchImpl(currentUrl, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "image/jpeg,image/png,image/webp,image/*",
          "User-Agent": "RetailManagementSystem-POS/1.0"
        }
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new ValidationError("Image download timed out. Please check the URL.");
      }
      throw new ValidationError("Could not download image from the provided URL");
    } finally {
      clearTimeout(timeoutId);
    }

    if (fetchResponse.status >= 300 && fetchResponse.status < 400) {
      const location = fetchResponse.headers.get("location");
      if (!location) {
        throw new ValidationError("Image URL redirect did not provide a target");
      }
      if (redirectCount === 3) {
        throw new ValidationError("Too many image URL redirects");
      }
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        throw new ValidationError("Image URL redirect target is invalid");
      }
      continue;
    }
    break;
  }

  if (!fetchResponse.ok) {
    throw new ValidationError("Failed to download image from URL (HTTP " + fetchResponse.status + ")");
  }

  return readResponseBody(fetchResponse);
}

export function createProductImageService(dependencies) {
  async function storeProductImage(productId, buffer) {
    const compressed = await compressProductImage(buffer);
    const productsDir = path.join(dependencies.uploadsDir, "products");
    await fs.mkdir(productsDir, { recursive: true });
    const safeId = productId.replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = safeId + "-" + randomUUID() + ".webp";
    const filePath = path.join(productsDir, filename);

    try {
      await fs.writeFile(filePath, compressed);
    } catch (error) {
      await fs.rm(filePath, { force: true });
      throw error;
    }

    let cleanedUp = false;
    return {
      image_url: "/uploads/products/" + filename,
      async cleanup() {
        if (cleanedUp) {
          return;
        }
        cleanedUp = true;
        await fs.rm(filePath, { force: true });
      }
    };
  }

  async function storeRemoteProductImage(productId, url) {
    const buffer = await downloadProductImageFromUrl({
      url: url,
      fetchImpl: dependencies.fetchImpl,
      dnsLookup: dependencies.dnsLookup
    });
    return storeProductImage(productId, buffer);
  }

  return {
    storeProductImage: storeProductImage,
    storeRemoteProductImage: storeRemoteProductImage
  };
}
