import {
  fromMoneyInt,
  fromQuantityInt,
  roundHalfUpBigIntDiv,
  toMoneyInt,
  toQuantityInt
} from "../../../shared/domain/decimal.js";
import {
  FeatureDisabledError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from "../../../shared/domain/errors.js";
import {
  normalizeOptionalText,
  parsePositiveLimit,
  requireNonEmptyText
} from "../../../shared/domain/validation.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  createInventoryTransactionEntity,
  createProductEntity
} from "../../inventory/domain/domain.js";
import {
  SALE_STATUSES,
  calculateSaleLine,
  formatReceiptNumber,
  validatePaymentBreakdown
} from "../domain/domain.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
import { CREDIT_TRANSACTION_TYPES, createCreditTransactionEntity } from "../../credit/domain/domain.js";

async function resolveCartLines(dependencies, cartItems) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    throw new ValidationError("Sale must include at least one item");
  }

  const resolvedLines = [];
  const productCache = new Map();
  let subtotalInt = 0;

  for (let index = 0; index < cartItems.length; index++) {
    const rawItem = cartItems[index];
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      throw new ValidationError("Each sale item must be an object");
    }
    const productId = requireNonEmptyText(rawItem.product_id, "product_id");
    if (
      rawItem.custom_amount !== undefined &&
      rawItem.custom_amount !== null &&
      dependencies.features &&
      !dependencies.features.customAmountSales
    ) {
      throw new FeatureDisabledError("custom_amount_sales");
    }
    if (
      rawItem.option_id &&
      dependencies.features &&
      !dependencies.features.sellingOptions
    ) {
      throw new FeatureDisabledError("selling_options");
    }
    let product = productCache.get(productId);
    if (!product) {
      product = await dependencies.productRepository.findById(productId);
      if (!product || product.deleted_at !== null) {
        throw new NotFoundError("Product not found: " + productId);
      }
      productCache.set(product.product_id, product);
    }

    let option = null;
    if (rawItem.option_id) {
      option = await dependencies.sellingOptionRepository.findById(rawItem.option_id);
      if (!option) {
        throw new NotFoundError("Selling option not found: " + rawItem.option_id);
      }
    }

    const line = calculateSaleLine({
      product: product,
      option: option,
      quantity: rawItem.quantity,
      custom_amount: rawItem.custom_amount,
      discount_amount: rawItem.discount_amount
    });

    subtotalInt = subtotalInt + toMoneyInt(line.subtotal, "subtotal");
    resolvedLines.push(line);
  }

  return {
    lines: resolvedLines,
    productsById: productCache,
    subtotal_int: subtotalInt
  };
}

export async function validateActivityShift(dependencies, shiftId, actorUserId) {
  if (!shiftId) {
    if (dependencies.features && dependencies.features.cashDrawer) {
      throw new ValidationError("Sales activity requires an open shift");
    }
    return;
  }
  const shift = await dependencies.shiftRepository.findById(shiftId);
  if (!shift || shift.status !== "OPEN") {
    throw new ValidationError("Sales activity requires an open shift");
  }
  if (actorUserId && shift.user_id !== actorUserId) {
    throw new ForbiddenError("You can only record activity on your own shift");
  }
}

function applyOrderDiscount(subtotalInt, orderDiscountRaw) {
  let rawDiscount = orderDiscountRaw;
  if (rawDiscount === undefined || rawDiscount === null) {
    rawDiscount = 0;
  }
  const discountInt = toMoneyInt(rawDiscount, "discount_amount");
  if (discountInt < 0) {
    throw new ValidationError("Order discount_amount cannot be negative");
  }
  if (discountInt > subtotalInt) {
    throw new ValidationError("Order discount_amount cannot exceed subtotal_amount");
  }
  return {
    discount_int: discountInt,
    total_int: subtotalInt - discountInt
  };
}

function applyOrderDiscountToLines(lines, discountInt) {
  let remainingSubtotalInt = 0;
  for (let index = 0; index < lines.length; index++) {
    remainingSubtotalInt = remainingSubtotalInt + toMoneyInt(lines[index].subtotal, "subtotal");
  }

  let remainingDiscountInt = discountInt;
  const discountedLines = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const lineSubtotalInt = toMoneyInt(line.subtotal, "subtotal");
    let lineDiscountInt = 0;

    if (lineSubtotalInt > 0 && remainingDiscountInt > 0) {
      lineDiscountInt = Number(
        roundHalfUpBigIntDiv(
          BigInt(remainingDiscountInt) * BigInt(lineSubtotalInt),
          BigInt(remainingSubtotalInt)
        )
      );
      remainingDiscountInt = remainingDiscountInt - lineDiscountInt;
      remainingSubtotalInt = remainingSubtotalInt - lineSubtotalInt;
    }

    discountedLines.push(
      Object.assign({}, line, {
        discount_amount: fromMoneyInt(
          toMoneyInt(line.discount_amount, "discount_amount") + lineDiscountInt
        ),
        subtotal: fromMoneyInt(lineSubtotalInt - lineDiscountInt)
      })
    );
  }

  return discountedLines;
}

function aggregateRequiredStockByProduct(lines) {
  const requiredByProduct = new Map();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const lineBaseInt = toQuantityInt(line.base_quantity, "base_quantity");
    let currentRequired = requiredByProduct.get(line.product_id);
    if (currentRequired === undefined) {
      currentRequired = 0;
    }
    requiredByProduct.set(line.product_id, currentRequired + lineBaseInt);
  }
  return requiredByProduct;
}

function validateRequiredStock(productsById, requiredByProduct) {
  for (const [productId, requiredInt] of requiredByProduct.entries()) {
    const product = productsById.get(productId);
    const availableInt = toQuantityInt(product.current_stock, "current_stock");
    if (availableInt <= 0) {
      throw new ValidationError("Product is out of stock: " + product.product_name);
    }
    if (requiredInt > availableInt) {
      throw new ValidationError("Insufficient stock for product: " + product.product_name);
    }
  }
}

async function createSaleRecord(dependencies, resolved, totals, payment, shiftId, createdBy) {
  const now = dependencies.clock.nowIso();
  const compactDate = dependencies.clock.todayManilaCompact();
  const sequence = await dependencies.salesRepository.nextReceiptSequence(compactDate);
  const saleId = dependencies.idGenerator.nextId();
  const sale = {
    sale_id: saleId,
    receipt_number: formatReceiptNumber(compactDate, sequence),
    shift_id: shiftId,
    customer_id: payment.customer_id,
    payment_method: payment.payment_method,
    subtotal_amount: fromMoneyInt(resolved.subtotal_int),
    discount_amount: fromMoneyInt(totals.discount_int),
    total_amount: fromMoneyInt(totals.total_int),
    cash_amount: payment.cash_amount,
    credit_amount: payment.credit_amount,
    amount_paid: payment.amount_paid,
    change_amount: payment.change_amount,
    status: SALE_STATUSES.COMPLETED,
    created_by: createdBy,
    created_at: now
  };
  return { sale: sale, now: now };
}

function createSaleItems(dependencies, saleId, lines) {
  const items = [];
  for (let index = 0; index < lines.length; index++) {
    items.push(
      Object.assign(
        {
          sale_item_id: dependencies.idGenerator.nextId(),
          sale_id: saleId
        },
        lines[index]
      )
    );
  }
  return items;
}

async function deductSaleStock(dependencies, productsById, requiredByProduct, receiptNumber, createdBy, now) {
  for (const [productId, requiredInt] of requiredByProduct.entries()) {
    const product = productsById.get(productId);
    const availableInt = toQuantityInt(product.current_stock, "current_stock");
    const updatedProduct = createProductEntity(
      Object.assign({}, product, {
        current_stock: fromQuantityInt(availableInt - requiredInt),
        updated_at: now
      })
    );
    await dependencies.productRepository.save(updatedProduct);

    await dependencies.inventoryTransactionRepository.save(
      createInventoryTransactionEntity({
        transaction_id: dependencies.idGenerator.nextId(),
        product_id: productId,
        supplier_id: null,
        option_id: null,
        transaction_type: INVENTORY_TRANSACTION_TYPES.SALE,
        quantity: fromQuantityInt(-requiredInt),
        unit_cost: product.cost_price,
        reference_number: receiptNumber,
        remarks: null,
        created_by: createdBy,
        created_at: now
      })
    );
  }
}

async function priceCart(dependencies, safeInput) {
  const resolved = await resolveCartLines(dependencies, safeInput.items);
  const totals = applyOrderDiscount(resolved.subtotal_int, safeInput.discount_amount);
  resolved.lines = applyOrderDiscountToLines(resolved.lines, totals.discount_int);
  const requiredByProduct = aggregateRequiredStockByProduct(resolved.lines);
  return {
    resolved: resolved,
    totals: totals,
    requiredByProduct: requiredByProduct
  };
}

export function createCalculateCartTotalsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const priced = await priceCart(dependencies, safeInput);
    const resolved = priced.resolved;
    const totals = priced.totals;
    const requiredByProduct = priced.requiredByProduct;

    const stockWarnings = [];
    for (const [productId, requiredInt] of requiredByProduct.entries()) {
      const product = resolved.productsById.get(productId);
      const availableInt = toQuantityInt(product.current_stock, "current_stock");
      if (requiredInt > availableInt) {
        stockWarnings.push({
          product_id: productId,
          product_name: product.product_name,
          available_stock: product.current_stock,
          required_stock: fromQuantityInt(requiredInt)
        });
      }
    }

    return {
      lines: resolved.lines,
      subtotal_amount: fromMoneyInt(resolved.subtotal_int),
      discount_amount: fromMoneyInt(totals.discount_int),
      total_amount: fromMoneyInt(totals.total_int),
      stock_warnings: stockWarnings
    };
  };
}

async function validateCustomerCredit(dependencies, payment) {
  if (payment.credit_amount <= 0) {
    return null;
  }
  if (!dependencies.customerRepository || !dependencies.creditTransactionRepository) {
    throw new ValidationError("Credit sales are not configured");
  }

  const customer = await dependencies.customerRepository.findById(payment.customer_id);
  if (!customer || !customer.is_active) {
    throw new NotFoundError("Active customer not found: " + payment.customer_id);
  }

  const currentBalanceInt = toMoneyInt(customer.current_balance, "current_balance");
  const chargeInt = toMoneyInt(payment.credit_amount, "credit_amount");
  const nextBalanceInt = currentBalanceInt + chargeInt;

  if (customer.credit_limit !== null && customer.credit_limit !== undefined) {
    const creditLimitInt = toMoneyInt(customer.credit_limit, "credit_limit");
    if (nextBalanceInt > creditLimitInt) {
      throw new ValidationError("Sale exceeds customer credit_limit");
    }
  }

  return {
    customer: customer,
    next_balance: fromMoneyInt(nextBalanceInt)
  };
}

async function recordCustomerCreditCharge(dependencies, creditContext, chargeInput) {
  if (!creditContext) {
    return null;
  }
  const { customerRepository, creditTransactionRepository, idGenerator } = dependencies;

  const updatedCustomer = Object.assign({}, creditContext.customer, {
    current_balance: creditContext.next_balance,
    updated_at: chargeInput.created_at
  });
  const creditTransaction = createCreditTransactionEntity({
    credit_tx_id: idGenerator.nextId(),
    customer_id: creditContext.customer.customer_id,
    sale_id: chargeInput.sale_id,
    shift_id: chargeInput.shift_id,
    type: CREDIT_TRANSACTION_TYPES.CHARGE,
    amount: chargeInput.credit_amount,
    remarks: "POS Credit Sale",
    created_by: chargeInput.created_by,
    created_at: chargeInput.created_at
  });

  await customerRepository.save(updatedCustomer);
  await creditTransactionRepository.save(creditTransaction);
  return creditTransaction;
}

export function createProcessSaleUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function runProcessSale() {
      const createdBy = requireNonEmptyText(safeInput.created_by, "created_by");
      const shiftId = normalizeOptionalText(safeInput.shift_id, "shift_id");
      await validateActivityShift(dependencies, shiftId, safeInput.actor_user_id);
      const priced = await priceCart(dependencies, safeInput);
      const resolved = priced.resolved;
      const totals = priced.totals;
      const requiredByProduct = priced.requiredByProduct;
      validateRequiredStock(resolved.productsById, requiredByProduct);

      const payment = validatePaymentBreakdown({
        payment_method: safeInput.payment_method,
        total_amount: fromMoneyInt(totals.total_int),
        cash_amount: safeInput.cash_amount,
        credit_amount: safeInput.credit_amount,
        amount_paid: safeInput.amount_paid,
        customer_id: safeInput.customer_id
      });

      if (
        payment.credit_amount > 0 &&
        dependencies.features &&
        !dependencies.features.customerCredit
      ) {
        throw new FeatureDisabledError("customer_credit");
      }
      const creditContext = await validateCustomerCredit(dependencies, payment);
      const saleContext = await createSaleRecord(
        dependencies,
        resolved,
        totals,
        payment,
        shiftId,
        createdBy
      );
      const sale = saleContext.sale;
      const now = saleContext.now;
      const salesItems = createSaleItems(dependencies, sale.sale_id, resolved.lines);

      await dependencies.salesRepository.saveSale(sale, salesItems);
      await deductSaleStock(
        dependencies,
        resolved.productsById,
        requiredByProduct,
        sale.receipt_number,
        createdBy,
        now
      );

      const creditTransaction = await recordCustomerCreditCharge(
        dependencies,
        creditContext,
        {
          sale_id: sale.sale_id,
          shift_id: shiftId,
          credit_amount: payment.credit_amount,
          created_by: createdBy,
          created_at: now
        }
      );

      return {
        sale: sale,
        items: salesItems,
        credit_transaction: creditTransaction
      };
    });
  };
}

export function createListSalesUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const limit = parsePositiveLimit(safeInput.limit, 50, "limit");
    return dependencies.salesRepository.listRecentSales(limit);
  };
}

export function createGetSaleUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    const saleId = requireNonEmptyText(safeInput.sale_id, "sale_id");
    const record = await dependencies.salesRepository.findSaleById(saleId);
    if (!record) {
      throw new NotFoundError("Sale not found: " + saleId);
    }
    return record;
  };
}
