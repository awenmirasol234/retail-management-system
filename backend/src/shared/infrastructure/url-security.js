import dns from "node:dns/promises";
import net from "node:net";
import { ValidationError } from "../domain/errors.js";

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

function buildUrlError(options, message) {
  if (options && typeof options.makeError === "function") {
    return options.makeError(message);
  }
  return new ValidationError(message);
}

export async function validatePublicUrl(url, options) {
  if (typeof url !== "string" || url.trim().length === 0) {
    throw buildUrlError(options, "URL is required");
  }
  const trimmed = url.trim();
  const allowedProtocols = (options && options.allowedProtocols) || ["http:", "https:"];
  let parsedUrl;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw buildUrlError(options, "Invalid URL provided");
  }
  if (!allowedProtocols.includes(parsedUrl.protocol)) {
    let protocolMessage;
    if (options && options.protocolErrorMessage) {
      protocolMessage = options.protocolErrorMessage;
    } else {
      protocolMessage = "Only HTTP and HTTPS URLs are supported";
    }
    throw buildUrlError(options, protocolMessage);
  }

  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local")
  ) {
    throw buildUrlError(options, "Private or loopback URLs are not permitted");
  }

  if (isPrivateIpAddress(hostname)) {
    throw buildUrlError(options, "Private network URLs are not permitted");
  }

  const lookup = (options && options.dnsLookup) || dns.lookup;
  let addresses;
  try {
    if (net.isIP(hostname)) {
      addresses = [{ address: hostname }];
    } else {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    }
  } catch {
    throw buildUrlError(options, "URL host could not be resolved");
  }
  if (!addresses || addresses.length === 0) {
    throw buildUrlError(options, "URL host could not be resolved");
  }

  for (let index = 0; index < addresses.length; index = index + 1) {
    if (isPrivateIpAddress(addresses[index].address)) {
      throw buildUrlError(options, "Private network URLs are not permitted");
    }
  }

  return parsedUrl;
}
