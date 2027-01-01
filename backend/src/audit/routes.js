import express from "express";

export function createAuditRouter(dependencies) {
  const router = express.Router();

  router.get("/", async function listAuditLogs(request, response) {
    const result = await dependencies.useCases.listAuditLogs({
      limit: request.query.limit,
      offset: request.query.offset
    });
    response.json({ data: result });
  });

  return router;
}
