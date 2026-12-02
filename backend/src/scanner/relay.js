import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "../shared/errors.js";

const PAIRING_TTL_MS = 2 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const CONNECTION_TIMEOUT_MS = 30 * 1000;
const DUPLICATE_WINDOW_MS = 900;
const MAX_PENDING_SCANS = 100;

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function createSecret(byteCount) {
  return randomBytes(byteCount).toString("base64url");
}

export function createScannerRelay(options) {
  const config = options || {};
  const now = config.now || Date.now;
  const sessions = new Map();

  function getSession(sessionId) {
    const session = sessions.get(sessionId);
    if (!session || session.expiresAt <= now()) {
      sessions.delete(sessionId);
      throw new NotFoundError("Scanner session not found or expired");
    }
    return session;
  }

  function requireOwner(session, userId) {
    if (session.userId !== userId) {
      throw new NotFoundError("Scanner session not found");
    }
  }

  function requireScanner(session, token) {
    if (!token || session.scannerTokenHash !== hash(token)) {
      throw new UnauthorizedError("Scanner authentication required");
    }
  }

  return {
    createSession(userId) {
      if (typeof userId !== "string" || userId.trim().length === 0) {
        throw new UnauthorizedError("Authentication required");
      }
      const code = createSecret(6);
      const sessionId = randomUUID();
      const createdAt = now();
      const session = {
        sessionId: sessionId,
        userId: userId,
        pairingCodeHash: hash(code),
        pairingExpiresAt: createdAt + PAIRING_TTL_MS,
        scannerTokenHash: null,
        expiresAt: createdAt + SESSION_TTL_MS,
        lastSeenAt: null,
        scans: [],
        lastBarcode: null,
        lastBarcodeAt: 0
      };
      sessions.set(sessionId, session);
      return {
        session_id: sessionId,
        pairing_code: code,
        expires_in_seconds: Math.floor(PAIRING_TTL_MS / 1000)
      };
    },

    pair(code) {
      if (typeof code !== "string" || code.trim().length === 0) {
        throw new ValidationError("Pairing code is required");
      }
      const codeHash = hash(code.trim());
      for (const session of sessions.values()) {
        if (session.pairingCodeHash !== codeHash) {
          continue;
        }
        if (session.pairingExpiresAt <= now()) {
          throw new NotFoundError("Pairing code is invalid or expired");
        }
        if (session.scannerTokenHash) {
          throw new ConflictError("This scanner session is already connected");
        }
        const scannerToken = createSecret(32);
        session.scannerTokenHash = hash(scannerToken);
        session.pairingCodeHash = null;
        session.lastSeenAt = now();
        return {
          session_id: session.sessionId,
          scanner_token: scannerToken,
          expires_in_seconds: Math.floor((session.expiresAt - now()) / 1000)
        };
      }
      throw new NotFoundError("Pairing code is invalid or expired");
    },

    getStatus(sessionId, userId) {
      const session = getSession(sessionId);
      requireOwner(session, userId);
      let status = "waiting";
      if (!session.scannerTokenHash && now() >= session.pairingExpiresAt) {
        status = "expired";
      } else if (session.scannerTokenHash) {
        status = "disconnected";
        if (now() - session.lastSeenAt <= CONNECTION_TIMEOUT_MS) {
          status = "connected";
        }
      }
      return { session_id: sessionId, status: status };
    },

    heartbeat(sessionId, token) {
      const session = getSession(sessionId);
      requireScanner(session, token);
      session.lastSeenAt = now();
      return { connected: true };
    },

    disconnectScanner(sessionId, token) {
      const session = getSession(sessionId);
      requireScanner(session, token);
      session.scannerTokenHash = null;
      session.pairingCodeHash = null;
      session.pairingExpiresAt = now();
      session.lastSeenAt = null;
      return { disconnected: true };
    },

    submitScan(sessionId, token, barcode) {
      const session = getSession(sessionId);
      requireScanner(session, token);
      if (typeof barcode !== "string" || barcode.trim().length === 0 || barcode.trim().length > 128) {
        throw new ValidationError("Barcode must contain 1 to 128 characters");
      }
      const normalizedBarcode = barcode.trim();
      const timestamp = now();
      session.lastSeenAt = timestamp;
      if (
        session.lastBarcode === normalizedBarcode &&
        timestamp - session.lastBarcodeAt < DUPLICATE_WINDOW_MS
      ) {
        return { accepted: false, duplicate: true };
      }
      if (session.scans.length >= MAX_PENDING_SCANS) {
        throw new ConflictError("POS has not received pending scans yet");
      }
      session.lastBarcode = normalizedBarcode;
      session.lastBarcodeAt = timestamp;
      session.scans.push({
        scan_id: randomUUID(),
        barcode: normalizedBarcode,
        scanned_at: new Date(timestamp).toISOString()
      });
      return { accepted: true, duplicate: false };
    },

    takeScans(sessionId, userId) {
      const session = getSession(sessionId);
      requireOwner(session, userId);
      const scans = session.scans;
      session.scans = [];
      return scans;
    },

    disconnect(sessionId, userId) {
      const session = getSession(sessionId);
      requireOwner(session, userId);
      sessions.delete(sessionId);
      return { disconnected: true };
    }
  };
}
