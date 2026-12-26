import express from "express";
import { requireObjectBody } from "../../../shared/domain/validation.js";

export function createSettingsRouter(dependencies) {
  const router = express.Router();
  const useCases = dependencies.useCases;

  router.get("/settings", async function getSettings(request, response) {
    let role = "";
    if (request.user) {
      role = request.user.role;
    }
    const settings = await useCases.getSettings({ role: role });
    response.json({ data: settings });
  });

  router.patch("/settings", async function updateSettings(request, response) {
    const updated = await useCases.updateSettings(requireObjectBody(request.body));
    response.json({ data: updated });
  });

  router.get("/settings/backup", async function downloadBackup(request, response, next) {
    const backup = await useCases.createDatabaseBackup();
    response.download(backup.path, backup.filename, function finishDownload(error) {
      backup.cleanup();
      if (error) {
        next(error);
      }
    });
  });

  router.post("/settings/cloud-sync", async function syncDatabaseToCloud(request, response) {
    const result = await useCases.syncDatabaseToCloud();
    response.json({ data: result });
  });

  return router;
}
