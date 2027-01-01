import path from "node:path";
import express from "express";
import { securityHeaders } from "./shared/security-headers.js";
import { errorHandler } from "./shared/http-error-handler.js";
import { createCorsMiddleware } from "./shared/cors.js";
import { createDefaultIdGenerator, createSystemClock } from "./shared/ports.js";
import { createFeatureConfig, getFeatureCapabilities } from "./shared/features.js";
import { NotFoundError } from "./shared/errors.js";
import { createSqliteUnitOfWork, openSqliteDatabase } from "./db/sqlite.js";
import { createAuthenticateMiddleware } from "./auth/middleware.js";
import { createInMemoryRateLimiter } from "./auth/rate-limiter.js";
import { createProductImageService } from "./inventory/image-service.js";
import { createSqliteBackupService } from "./settings/sqlite-backup.js";
import {
  createCloudSyncScheduler,
  createHttpCloudSyncUploader
} from "./settings/cloud-sync.js";
import { createAuthRepositories, createAuthUseCases, mountAuthRoutes } from "./auth/module.js";
import { createInventoryRepositories, createInventoryUseCases, mountInventoryRoutes } from "./inventory/module.js";
import { createSalesRepositories, createSalesUseCases, mountSalesRoutes } from "./sales/module.js";
import { createReportsRepositories, createReportsUseCases, mountReportsRoutes } from "./reports/module.js";
import { createCreditRepositories, createCreditUseCases, mountCreditRoutes } from "./credit/module.js";
import { createShiftsRepositories, createShiftsUseCases, mountShiftsRoutes } from "./shifts/module.js";
import { createSettingsRepositories, createSettingsUseCases, mountSettingsRoutes } from "./settings/module.js";
import { createExpensesRepositories, createExpensesUseCases, mountExpensesRoutes } from "./expenses/module.js";
import {
  createAuditRepositories,
  createAuditUseCases,
  mountAuditRoutes
} from "./audit/module.js";
import { createAuditMiddleware } from "./audit/middleware.js";

function resolveCorsOrigin(config) {
  if (config.corsOrigin !== undefined) {
    return config.corsOrigin;
  }
  return process.env.CORS_ORIGIN;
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

  const repositories = Object.assign(
    {},
    createAuthRepositories(database),
    createInventoryRepositories(database),
    createSalesRepositories(database),
    createReportsRepositories(database),
    createCreditRepositories(database),
    createShiftsRepositories(database),
    createSettingsRepositories(database, clock),
    createExpensesRepositories(database),
    createAuditRepositories(database)
  );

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
      unitOfWork: createSqliteUnitOfWork(database),
      databaseBackupService: databaseBackupService,
      rateLimiter: createInMemoryRateLimiter({ nowMilliseconds: clock.nowMilliseconds }),
      features: features
    },
    repositories
  );

  const useCases = {
    auth: createAuthUseCases(sharedDeps),
    inventory: createInventoryUseCases(sharedDeps, productImageService),
    sales: createSalesUseCases(sharedDeps),
    reports: createReportsUseCases(sharedDeps),
    credit: createCreditUseCases(sharedDeps),
    shifts: createShiftsUseCases(sharedDeps),
    settings: createSettingsUseCases(sharedDeps, cloudSyncUploader),
    expenses: createExpensesUseCases(sharedDeps),
    audit: createAuditUseCases(sharedDeps)
  };

  const cloudSyncScheduler = createCloudSyncScheduler({
    settingsRepository: repositories.settingsRepository,
    syncDatabaseToCloud: useCases.settings.syncDatabaseToCloud,
    clock: clock
  });
  if (config.databasePath && config.databasePath !== ":memory:") {
    cloudSyncScheduler.start();
  }

  const authenticate = createAuthenticateMiddleware(useCases.auth.getCurrentUser);
  const app = express();
  app.set("trust proxy", 1);
  app.use(securityHeaders);
  app.use(createCorsMiddleware({ origins: resolveCorsOrigin(config) }));
  app.use(createAuditMiddleware({
    auditLogRepository: repositories.auditLogRepository,
    idGenerator: idGenerator,
    clock: clock
  }));
  app.use(express.json({ limit: "1mb" }));
  app.use("/uploads", express.static(uploadsDir));
  app.use(authenticate);

  app.get("/api/health", function healthCheck(request, response) {
    response.json({ data: { status: "ok" } });
  });
  app.get("/api/capabilities", function capabilities(request, response) {
    response.json({ data: getFeatureCapabilities(features) });
  });

  mountAuthRoutes(app, useCases.auth);
  mountInventoryRoutes(app, { useCases: useCases.inventory, config: config, features: features });
  mountSalesRoutes(app, useCases.sales);
  mountReportsRoutes(app, useCases.reports);
  mountCreditRoutes(app, { useCases: useCases.credit, features: features });
  mountShiftsRoutes(app, { useCases: useCases.shifts, features: features });
  mountSettingsRoutes(app, { useCases: useCases.settings, features: features });
  mountExpensesRoutes(app, useCases.expenses);
  mountAuditRoutes(app, useCases.audit);

  app.use(function handleNotFound(request, response, next) {
    next(new NotFoundError("Route not found"));
  });
  app.use(errorHandler);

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
