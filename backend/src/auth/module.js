import { createSqliteSessionRepository, createSqliteUserRepository } from "./sqlite-repo.js";
import {
  getAuthStatus,
  getCurrentUser,
  login,
  logout,
  setupInitialOwner
} from "./use-cases.js";
import {
  changePin,
  createUser,
  listUsers,
  updateUser
} from "./user-use-cases.js";
import { createAuthRouter, createUsersRouter } from "./routes.js";

export function createAuthRepositories(database) {
  return {
    userRepository: createSqliteUserRepository(database),
    sessionRepository: createSqliteSessionRepository(database)
  };
}

export function createAuthUseCases(sharedDeps) {
  return {
    getAuthStatus: function () { return getAuthStatus(sharedDeps); },
    setupInitialOwner: function (input) { return setupInitialOwner(sharedDeps, input); },
    login: function (input) { return login(sharedDeps, input); },
    logout: function (input) { return logout(sharedDeps, input); },
    getCurrentUser: function (input) { return getCurrentUser(sharedDeps, input); },
    createUser: function (input) { return createUser(sharedDeps, input); },
    updateUser: function (userId, input) { return updateUser(sharedDeps, userId, input); },
    listUsers: function () { return listUsers(sharedDeps); },
    changePin: function (input) { return changePin(sharedDeps, input); }
  };
}

export function mountAuthRoutes(app, useCases) {
  app.use("/api/auth", createAuthRouter(useCases));
  app.use("/api/users", createUsersRouter(useCases));
}
