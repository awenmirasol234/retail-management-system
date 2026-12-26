import express from "express";
import { parsePositiveLimit, requireObjectBody, requireRouteParam } from "../../../shared/domain/validation.js";
import { getRequestActor } from "../../auth/presentation/middleware.js";

export function createSalesRouter(dependencies) {
  const router = express.Router();

  router.post("/sales/calculate", async function calculateCart(request, response) {
    const preview = await dependencies.useCases.calculateCartTotals(requireObjectBody(request.body));
    response.json({ data: preview });
  });

  router.post("/sales", async function createSale(request, response) {
    const body = requireObjectBody(request.body);
    const actor = getRequestActor(request, body.created_by);
    const result = await dependencies.useCases.processSale(
      Object.assign({}, body, { created_by: actor.created_by, actor_user_id: actor.actor_user_id })
    );
    response.status(201).json({ data: result });
  });

  router.get("/sales", async function listSales(request, response) {
    const sales = await dependencies.useCases.listSales({
      limit: parsePositiveLimit(request.query.limit, undefined, "limit")
    });
    response.json({ data: sales });
  });

  router.get("/sales/:saleId", async function getSale(request, response) {
    const record = await dependencies.useCases.getSale({
      sale_id: requireRouteParam(request.params, "saleId")
    });
    response.json({ data: record });
  });

  router.post("/sales/:saleId/returns", async function createReturn(request, response) {
    const body = requireObjectBody(request.body);
    const actor = getRequestActor(request, body.created_by);
    const payload = Object.assign({}, body, {
      sale_id: requireRouteParam(request.params, "saleId"),
      created_by: actor.created_by,
      actor_user_id: actor.actor_user_id
    });
    const result = await dependencies.useCases.processReturn(payload);
    response.status(201).json({ data: result });
  });

  return router;
}
