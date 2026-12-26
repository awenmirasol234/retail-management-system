import path from "node:path";
import express from "express";
import { createSecurityHeadersMiddleware } from "./shared/http/security-headers.js";
import { createErrorHandler } from "./shared/http/http-error-handler.js";
import { createCorsMiddleware } from "./shared/http/cors.js";
import { createDefaultIdGenerator, createSystemClock } from "./shared/domain/ports.js";
import { createFeatureConfig, getFeatureCapabilities } from "./shared/domain/features.js";
import { NotFoundError } from "./shared/domain/errors.js";
import { createSqliteUnitOfWork, openSqliteDatabase } from "./db/sqlite.js";
import { createAuthCrypto } from "./modules/auth/infrastructure/crypto.js";
import { createAuthMiddleware } from "./modules/auth/presentation/middleware.js";
import { createInMemoryRateLimiter } from "./modules/auth/infrastructure/rate-limiter.js";
import { createProductImageService } from "./modules/inventory/infrastructure/image-service.js";
import { createSqliteBackupService } from "./modules/settings/infrastructure/sqlite-backup.js";
import {
  createCloudSyncScheduler,
  createHttpCloudSyncUploader
} from "./modules/settings/infrastructure/cloud-sync.js";
import { authModule } from "./modules/auth/module.js";
import { inventoryModule } from "./modules/inventory/module.js";
import { salesModule } from "./modules/sales/module.js";
import { reportsModule } from "./modules/reports/module.js";
import { creditModule } from "./modules/credit/module.js";
import { shiftsModule } from "./modules/shifts/module.js";
import { settingsModule } from "./modules/settings/module.js";
import { expensesModule } from "./modules/expenses/module.js";

const MODULES = [
  authModule,
  inventoryModule,
  salesModule,
  reportsModule,
  creditModule,
  shiftsModule,
  settingsModule,
  expensesModule
];

function resolveCorsOrigin(config) {
  if (config.corsOrigin !== undefined) {
    return config.corsOrigin;
  }
  return process.env.CORS_ORIGIN;
}

function buildRepositories(database, services) {
  const repositories = {};
  for (let index = 0; index < MODULES.length; index = index + 1) {
    Object.assign(repositories, MODULES[index].createRepositories(database, services));
  }
  return repositories;
}

function buildUseCases(sharedDeps, services) {
  const useCases = {};
  for (let index = 0; index < MODULES.length; index = index + 1) {
    const mod = MODULES[index];
    useCases[mod.key] = mod.createUseCases(sharedDeps, services);
  }
  return useCases;
}

function mountModules(app, useCases, authMiddleware, config, features) {
  for (let index = 0; index < MODULES.length; index = index + 1) {
    const mod = MODULES[index];
    mod.mount(app, {
      useCases: useCases[mod.key],
      authMiddleware: authMiddleware,
      config: config,
      features: features
    });
  }
}

export function createApp(options) {
  let config = options;
  if (!config) {
    config = {};
  }

  const database = config.database || openSqliteDatabase(config.databasePath);
  const features = createFeatureConfig(config);
  const backendRoot = path.resolve(import.meta.dirname, "..");
  const uploadsDir = config.uploadsDir || path.join(backendRoot, "uploads");
  const idGenerator = config.idGenerator || createDefaultIdGenerator();
  const clock = config.clock || createSystemClock();
  const authCrypto = config.authCrypto || createAuthCrypto();

  const repositories = buildRepositories(database, {
    authCrypto: authCrypto,
    clock: clock
  });

  const databaseBackupService = createSqliteBackupService({
    database: database,
    databasePath: config.databasePath,
    idGenerator: idGenerator
  });
  const productImageService = createProductImageService({
    uploadsDir: uploadsDir,
    fetchImpl: config.fetch,
    dnsLookup: config.dnsLookup
  });
  const cloudSyncUploader =
    config.cloudSyncUploader || createHttpCloudSyncUploader({ dnsLookup: config.dnsLookup });

  const sharedDeps = Object.assign(
    {
      idGenerator: idGenerator,
      clock: clock,
      authCrypto: authCrypto,
      unitOfWork: createSqliteUnitOfWork(database),
      databaseBackupService: databaseBackupService,
      rateLimiter: createInMemoryRateLimiter({ nowMilliseconds: clock.nowMilliseconds }),
      features: features,
      setupToken: config.setupToken || process.env.SETUP_TOKEN || ""
    },
    repositories
  );

  const useCases = buildUseCases(sharedDeps, {
    productImageService: productImageService,
    cloudSyncUploader: cloudSyncUploader
  });

  const cloudSyncScheduler = createCloudSyncScheduler({
    settingsRepository: repositories.settingsRepository,
    syncDatabaseToCloud: useCases.settings.syncDatabaseToCloud,
    clock: clock
  });
  if (config.databasePath && config.databasePath !== ":memory:") {
    cloudSyncScheduler.start();
  }

  const authMiddleware = createAuthMiddleware(useCases.auth);
  const app = express();
  app.set("trust proxy", 1);
  app.use(createSecurityHeadersMiddleware());
  app.use(createCorsMiddleware({ origins: resolveCorsOrigin(config) }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/uploads", express.static(uploadsDir));
  app.use(authMiddleware.authenticate);

  app.get("/api/health", function healthCheck(request, response) {
    response.json({ data: { status: "ok" } });
  });
  app.get("/api/capabilities", function capabilities(request, response) {
    response.json({ data: getFeatureCapabilities(features) });
  });

  mountModules(app, useCases, authMiddleware, config, features);

  app.use(function handleNotFound(request, response, next) {
    next(new NotFoundError("Route not found"));
  });
  app.use(createErrorHandler());

  return {
    app: app,
    database: database,
    repositories: repositories,
    useCases: Object.assign({}, useCases, {
      features: features,
      cloudSyncScheduler: cloudSyncScheduler
    }),
    close() {
      cloudSyncScheduler.stop();
      if (!config.database && typeof database.close === "function") {
        database.close();
      }
    }
  };
}
