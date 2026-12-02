import express from "express";
import { UnauthorizedError } from "../shared/errors.js";
import { requireObjectBody, requireRouteParam } from "../shared/validation.js";

function requireUser(request) {
  if (!request.user || !request.user.user_id) {
    throw new UnauthorizedError("Authentication required");
  }
  return request.user.user_id;
}

function requireScannerToken(request) {
  const authorization = request.headers.authorization || "";
  if (!authorization.startsWith("Scanner ")) {
    throw new UnauthorizedError("Scanner authentication required");
  }
  return authorization.slice(8).trim();
}

export function createScannerRouter(relay) {
  const router = express.Router();

  router.post("/sessions", function createSession(request, response) {
    response.status(201).json({ data: relay.createSession(requireUser(request)) });
  });

  router.post("/pair", function pairScanner(request, response) {
    const body = requireObjectBody(request.body);
    response.json({ data: relay.pair(body.pairing_code) });
  });

  router.get("/sessions/:sessionId", function getSessionStatus(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    response.json({ data: relay.getStatus(sessionId, requireUser(request)) });
  });

  router.get("/sessions/:sessionId/scans", function takeScans(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    response.json({ data: relay.takeScans(sessionId, requireUser(request)) });
  });

  router.delete("/sessions/:sessionId", function disconnect(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    response.json({ data: relay.disconnect(sessionId, requireUser(request)) });
  });

  router.post("/sessions/:sessionId/heartbeat", function heartbeat(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    response.json({ data: relay.heartbeat(sessionId, requireScannerToken(request)) });
  });

  router.delete("/sessions/:sessionId/connection", function disconnectScanner(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    response.json({ data: relay.disconnectScanner(sessionId, requireScannerToken(request)) });
  });

  router.post("/sessions/:sessionId/scans", function submitScan(request, response) {
    const sessionId = requireRouteParam(request.params, "sessionId");
    const body = requireObjectBody(request.body);
    response.status(202).json({
      data: relay.submitScan(sessionId, requireScannerToken(request), body.barcode)
    });
  });

  return router;
}
