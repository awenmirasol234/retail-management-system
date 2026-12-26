import { createSqliteSessionRepository, createSqliteUserRepository } from "./infrastructure/sqlite-repo.js";
import {
  createGetAuthStatusUseCase,
  createGetCurrentUserUseCase,
  createLoginUseCase,
  createLogoutUseCase,
  createSetupInitialOwnerUseCase
} from "./application/use-cases.js";
import {
  createChangePinUseCase,
  createCreateUserUseCase,
  createListUsersUseCase,
  createUpdateUserUseCase
} from "./application/user-use-cases.js";
import { createAuthRouter, createUsersRouter } from "./presentation/routes.js";

export const authModule = {
  key: "auth",

  createRepositories(database, services) {
    return {
      userRepository: createSqliteUserRepository(database),
      sessionRepository: createSqliteSessionRepository(database, services.authCrypto)
    };
  },

  createUseCases(sharedDeps) {
    return {
      getAuthStatus: createGetAuthStatusUseCase(sharedDeps),
      setupInitialOwner: createSetupInitialOwnerUseCase(sharedDeps),
      login: createLoginUseCase(sharedDeps),
      logout: createLogoutUseCase(sharedDeps),
      getCurrentUser: createGetCurrentUserUseCase(sharedDeps),
      createUser: createCreateUserUseCase(sharedDeps),
      updateUser: createUpdateUserUseCase(sharedDeps),
      listUsers: createListUsersUseCase(sharedDeps),
      changePin: createChangePinUseCase(sharedDeps)
    };
  },

  mount(app, context) {
    app.use("/api/auth", createAuthRouter(context.useCases));
    app.use(
      "/api/users",
      createUsersRouter({
        useCases: context.useCases,
        authMiddleware: context.authMiddleware
      })
    );
  }
};
