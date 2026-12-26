import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createExpenseEntity, EXPENSE_CATEGORIES } from "../src/modules/expenses/domain/domain.js";

let activeServer = null;
let activeDatabase = null;
let ownerToken = null;

afterEach(async function closeTestResources() {
  if (activeServer) {
    await new Promise(function closeServer(resolve) {
      activeServer.close(resolve);
    });
    activeServer = null;
  }
  if (activeDatabase) {
    activeDatabase.close();
    activeDatabase = null;
  }
});

async function startServer() {
  const runtime = createApp({
    databasePath: ":memory:",
    features: { cashDrawer: true },
    clock: {
      nowIso() {
        return "2026-12-04T10:00:00.000Z";
      }
    }
  });
  activeDatabase = runtime.database;
  await new Promise(function listen(resolve) {
    activeServer = runtime.app.listen(0, "127.0.0.1", resolve);
  });
  const setupResult = await runtime.useCases.auth.setupInitialOwner({
    username: "expenses_owner",
    full_name: "Test Owner",
    pin: "123456"
  });
  ownerToken = setupResult.token;
  return "http://127.0.0.1:" + String(activeServer.address().port);
}

async function requestJson(baseUrl, method, routePath, body) {
  const options = { method: method, headers: { Authorization: "Bearer " + ownerToken } };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(baseUrl + routePath, options);
  return { status: response.status, body: await response.json() };
}

describe("Expense management", function () {
  it("validates expense entities", function () {
    const expense = createExpenseEntity({
      expense_id: "expense-1",
      amount: 125.5,
      category: "meals",
      description: "Staff lunch",
      expense_date: "2026-12-04",
      created_by: "owner",
      created_at: "2026-12-04T10:00:00.000Z",
      updated_at: "2026-12-04T10:00:00.000Z"
    });
    expect(expense.category).toBe(EXPENSE_CATEGORIES.MEALS);
    expect(expense.amount).toBe(125.5);
    expect(function invalidAmount() {
      createExpenseEntity({
        expense_id: "expense-2",
        amount: 0,
        category: "OTHER",
        description: "Invalid",
        expense_date: "2026-12-04",
        created_by: "owner",
        created_at: "now",
        updated_at: "now"
      });
    }).toThrow();
  });

  it("creates, filters, retrieves, updates, and deletes expenses through the API", async function () {
    const baseUrl = await startServer();
    const categories = await requestJson(baseUrl, "GET", "/api/expenses/categories");
    expect(categories.status).toBe(200);
    expect(categories.body.data).toEqual([
      "TRANSPORTATION",
      "ALLOWANCE",
      "MEALS",
      "SUPPLIES",
      "OTHER"
    ]);

    const missingShift = await requestJson(baseUrl, "POST", "/api/expenses", {
      amount: 25,
      category: "transportation",
      description: "Missing shift",
      expense_date: "2026-12-04",
      payment_method: "CASH"
    });
    expect(missingShift.status).toBe(400);
    expect(missingShift.body.error.message).toBe("shift_id is required for cash expenses");

    activeDatabase.prepare(`
      INSERT INTO users (
        user_id, username, full_name, role, pin_hash, pin_salt, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "user-1",
      "owner",
      "Owner",
      "OWNER",
      "hash",
      "salt",
      "2026-12-04T10:00:00.000Z",
      "2026-12-04T10:00:00.000Z"
    );
    const openedShift = await requestJson(baseUrl, "POST", "/api/shifts/open", {
      user_id: "user-1",
      opening_cash: 500
    });
    expect(openedShift.status).toBe(201);
    const shiftId = openedShift.body.data.shift_id;

    const cashExpense = await requestJson(baseUrl, "POST", "/api/expenses", {
      amount: 25,
      category: "transportation",
      description: "Delivery fare",
      expense_date: "2026-12-04",
      payment_method: "CASH",
      shift_id: shiftId,
      created_by: "owner"
    });
    expect(cashExpense.status).toBe(201);
    expect(cashExpense.body.data.cash_movement_id).toBeDefined();

    let shift = await requestJson(baseUrl, "GET", "/api/shifts/" + shiftId);
    expect(shift.body.data.summary.cash_out).toBe(25);
    expect(shift.body.data.summary.expected_cash).toBe(475);

    const updatedCashExpense = await requestJson(
      baseUrl,
      "PATCH",
      "/api/expenses/" + cashExpense.body.data.expense_id,
      { amount: 30, description: "Updated delivery fare" }
    );
    expect(updatedCashExpense.status).toBe(200);
    shift = await requestJson(baseUrl, "GET", "/api/shifts/" + shiftId);
    expect(shift.body.data.summary.cash_out).toBe(30);
    expect(shift.body.data.summary.expected_cash).toBe(470);

    const deletedCashExpense = await requestJson(
      baseUrl,
      "DELETE",
      "/api/expenses/" + cashExpense.body.data.expense_id
    );
    expect(deletedCashExpense.status).toBe(200);
    shift = await requestJson(baseUrl, "GET", "/api/shifts/" + shiftId);
    expect(shift.body.data.summary.cash_out).toBe(0);
    expect(shift.body.data.summary.expected_cash).toBe(500);

    const first = await requestJson(baseUrl, "POST", "/api/expenses", {
      amount: 120,
      category: "meals",
      description: "Team lunch",
      expense_date: "2026-12-03",
      created_by: "owner"
    });
    expect(first.status).toBe(201);
    const expenseId = first.body.data.expense_id;

    const second = await requestJson(baseUrl, "POST", "/api/expenses", {
      amount: 80,
      category: "supplies",
      description: "Receipt paper",
      expense_date: "2026-12-04",
      created_by: "cashier"
    });
    expect(second.status).toBe(201);

    const filtered = await requestJson(
      baseUrl,
      "GET",
      "/api/expenses?category=MEALS&from_date=2026-12-03&to_date=2026-12-03"
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].expense_id).toBe(expenseId);

    const fetched = await requestJson(baseUrl, "GET", "/api/expenses/" + expenseId);
    expect(fetched.body.data.description).toBe("Team lunch");

    const updated = await requestJson(baseUrl, "PATCH", "/api/expenses/" + expenseId, {
      amount: 135,
      category: "other",
      description: "Updated lunch",
      expense_date: "2026-12-04"
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.amount).toBe(135);
    expect(updated.body.data.category).toBe("OTHER");

    const deleted = await requestJson(baseUrl, "DELETE", "/api/expenses/" + expenseId);
    expect(deleted.status).toBe(200);
    const missing = await requestJson(baseUrl, "GET", "/api/expenses/" + expenseId);
    expect(missing.status).toBe(404);

    const invalid = await requestJson(baseUrl, "POST", "/api/expenses", {
      amount: -1,
      category: "invalid",
      description: "Bad",
      expense_date: "2026-02-30"
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });
});
