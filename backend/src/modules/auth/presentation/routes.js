import express from "express";
import { ROLES } from "../domain/domain.js";
import { UnauthorizedError } from "../../../shared/domain/errors.js";
import { requireObjectBody, requireRouteParam } from "../../../shared/domain/validation.js";

export function createAuthRouter(authUseCases) {
  const router = express.Router();

  router.get("/status", async function getStatus(request, response) {
    const status = await authUseCases.getAuthStatus();
    response.json({ data: status });
  });

  router.post("/setup", async function setup(request, response) {
    const result = await authUseCases.setupInitialOwner(requireObjectBody(request.body));
    response.status(201).json({ data: result });
  });

  router.post("/login", async function login(request, response) {
    const body = requireObjectBody(request.body);
    let ip = "local";
    if (request.ip) {
      ip = request.ip;
    } else if (request.socket && request.socket.remoteAddress) {
      ip = request.socket.remoteAddress;
    }

    let username = "";
    if (typeof body.username === "string") {
      username = body.username.trim().toLowerCase();
    }

    const clientKey = ip + ":" + String(username);
    const payload = Object.assign({}, body, { clientKey: clientKey });
    const result = await authUseCases.login(payload);
    response.json({ data: result });
  });

  router.post("/logout", async function logout(request, response) {
    await authUseCases.logout({ token: request.token });
    response.json({ data: { success: true } });
  });

  router.get("/me", function getMe(request, response) {
    if (!request.user) {
      throw new UnauthorizedError("Authentication required");
    }
    response.json({ data: request.user });
  });

  router.post("/change-pin", async function changePin(request, response) {
    if (!request.user) {
      throw new UnauthorizedError("Authentication required");
    }
    const payload = Object.assign({}, requireObjectBody(request.body), {
      user_id: request.user.user_id
    });
    const result = await authUseCases.changePin(payload);
    response.json({ data: result });
  });

  return router;
}

export function createUsersRouter(dependencies) {
  const router = express.Router();
  const authUseCases = dependencies.useCases;
  const authMiddleware = dependencies.authMiddleware;

  router.use(authMiddleware.requireRole([ROLES.OWNER]));

  router.get("/", async function listUsers(request, response) {
    const users = await authUseCases.listUsers();
    response.json({ data: users });
  });

  router.post("/", async function createUser(request, response) {
    const user = await authUseCases.createUser(requireObjectBody(request.body));
    response.status(201).json({ data: user });
  });

  router.patch("/:userId", async function updateUser(request, response) {
    const user = await authUseCases.updateUser(
      requireRouteParam(request.params, "userId"),
      requireObjectBody(request.body)
    );
    response.json({ data: user });
  });

  return router;
}
