import {
  fromMoneyInt,
  fromQuantityInt,
  roundHalfUpBigIntDiv,
  toMoneyInt,
  toQuantityInt
} from "../../../shared/domain/decimal.js";
import { NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import { normalizeOptionalText, requireNonEmptyText } from "../../../shared/domain/validation.js";
import {
  INVENTORY_TRANSACTION_TYPES,
  createInventoryTransactionEntity,
  createProductEntity
} from "../../inventory/domain/domain.js";
import { SALE_STATUSES, calculateReturnRefundSplit } from "../domain/domain.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";
import { validateActivityShift } from "./sale-use-cases.js";
import { CREDIT_TRANSACTION_TYPES, createCreditTransactionEntity } from "../../credit/domain/domain.js";

function calculateProportionalInt(totalInt, partQuantityInt, wholeQuantityInt) {
  if (partQuantityInt === wholeQuantityInt) {
    return totalInt;
  }
  const numerator = BigInt(totalInt) * BigInt(partQuantityInt);
  return Number(roundHalfUpBigIntDiv(numerator, BigInt(wholeQuantityInt)));
}

async function restoreReturnedItem(
  dependencies,
  requestItem,
  saleItem,
  returnedSoFar,
  sale,
  remarks,
  createdBy,
  now
) {
  const returnQtyInt = toQuantityInt(requestItem.quantity, "quantity");
  if (returnQtyInt <= 0) {
    throw new ValidationError("Return quantity must be greater than zero");
  }

  const soldQtyInt = toQuantityInt(saleItem.quantity, "sold_quantity");
  let alreadyReturnedRaw = returnedSoFar.get(saleItem.sale_item_id);
  if (alreadyReturnedRaw === undefined) {
    alreadyReturnedRaw = 0;
  }
  const alreadyReturnedInt = toQuantityInt(alreadyReturnedRaw, "already_returned");
  if (alreadyReturnedInt + returnQtyInt > soldQtyInt) {
    throw new ValidationError("Return quantity exceeds remaining sold quantity");
  }

  const soldBaseQtyInt = toQuantityInt(saleItem.base_quantity, "base_quantity");
  const restoreBaseQtyInt = calculateProportionalInt(
    soldBaseQtyInt,
    returnQtyInt,
    soldQtyInt
  );
  const soldSubtotalInt = toMoneyInt(saleItem.subtotal, "subtotal");
  const lineRefundInt = calculateProportionalInt(soldSubtotalInt, returnQtyInt, soldQtyInt);
  const product = await dependencies.productRepository.findById(saleItem.product_id);
  if (!product) {
    throw new NotFoundError("Product not found: " + saleItem.product_id);
  }

  const currentStockInt = toQuantityInt(product.current_stock, "current_stock");
  await dependencies.productRepository.save(
    createProductEntity(
      Object.assign({}, product, {
        current_stock: fromQuantityInt(currentStockInt + restoreBaseQtyInt),
        updated_at: now
      })
    )
  );
  await dependencies.inventoryTransactionRepository.save(
    createInventoryTransactionEntity({
      transaction_id: dependencies.idGenerator.nextId(),
      product_id: product.product_id,
      supplier_id: null,
      option_id: saleItem.option_id,
      transaction_type: INVENTORY_TRANSACTION_TYPES.RETURN,
      quantity: fromQuantityInt(restoreBaseQtyInt),
      unit_cost: saleItem.unit_cost,
      reference_number: sale.receipt_number,
      remarks: remarks,
      created_by: createdBy,
      created_at: now
    })
  );

  return {
    returnItem: {
      return_item_id: dependencies.idGenerator.nextId(),
      sale_item_id: saleItem.sale_item_id,
      product_id: saleItem.product_id,
      quantity: fromQuantityInt(returnQtyInt),
      base_quantity: fromQuantityInt(restoreBaseQtyInt),
      refund_amount: fromMoneyInt(lineRefundInt)
    },
    refundInt: lineRefundInt
  };
}

async function resolveReturnSale(dependencies, saleId) {
  const existingSaleRecord = await dependencies.salesRepository.findSaleById(saleId);
  if (!existingSaleRecord) {
    throw new NotFoundError("Sale not found: " + saleId);
  }
  if (existingSaleRecord.sale.status !== SALE_STATUSES.COMPLETED) {
    throw new ValidationError("Only completed sales can be returned");
  }
  const itemsById = new Map();
  for (let index = 0; index < existingSaleRecord.items.length; index++) {
    const saleItem = existingSaleRecord.items[index];
    itemsById.set(saleItem.sale_item_id, saleItem);
  }
  return { sale: existingSaleRecord.sale, itemsById: itemsById };
}

async function recordRefundCreditAdjustment(
  dependencies,
  refundCustomer,
  creditRefundAmount,
  saleId,
  shiftId,
  remarks,
  createdBy,
  now
) {
  if (creditRefundAmount <= 0 || !refundCustomer) {
    return null;
  }

  const currentBalanceInt = toMoneyInt(refundCustomer.current_balance, "current_balance");
  const adjustInt = toMoneyInt(creditRefundAmount, "credit_refund_amount");
  const nextBalanceInt = currentBalanceInt - adjustInt;
  await dependencies.customerRepository.save(
    Object.assign({}, refundCustomer, {
      current_balance: fromMoneyInt(nextBalanceInt),
      updated_at: now
    })
  );
  const creditAdjustment = createCreditTransactionEntity({
    credit_tx_id: dependencies.idGenerator.nextId(),
    customer_id: refundCustomer.customer_id,
    sale_id: saleId,
    shift_id: shiftId,
    type: CREDIT_TRANSACTION_TYPES.RETURN_ADJUSTMENT,
    amount: creditRefundAmount,
    remarks: remarks,
    created_by: createdBy,
    created_at: now
  });
  await dependencies.creditTransactionRepository.save(creditAdjustment);
  return creditAdjustment;
}

export function createProcessReturnUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = input || {};
    return runInUnitOfWork(dependencies.unitOfWork, async function runProcessReturn() {
      const createdBy = requireNonEmptyText(safeInput.created_by, "created_by");
      const remarks = requireNonEmptyText(safeInput.remarks, "remarks");
      const saleId = requireNonEmptyText(safeInput.sale_id, "sale_id");
      const shiftId = normalizeOptionalText(safeInput.shift_id, "shift_id");
      await validateActivityShift(dependencies, shiftId, safeInput.actor_user_id);

      if (!Array.isArray(safeInput.items) || safeInput.items.length === 0) {
        throw new ValidationError("Return must include at least one item");
      }

      const returnSale = await resolveReturnSale(dependencies, saleId);
      const sale = returnSale.sale;
      const itemsById = returnSale.itemsById;

      const returnedSoFar = await dependencies.salesRepository.getReturnedQuantitiesBySaleId(
        sale.sale_id
      );

      const now = dependencies.clock.nowIso();
      let totalRefundInt = 0;
      const returnItems = [];

      for (let index = 0; index < safeInput.items.length; index++) {
        const requestItem = safeInput.items[index];
        if (!requestItem || typeof requestItem !== "object" || Array.isArray(requestItem)) {
          throw new ValidationError("Each return item must be an object");
        }
        const saleItemId = requireNonEmptyText(requestItem.sale_item_id, "sale_item_id");
        for (let previousIndex = 0; previousIndex < index; previousIndex++) {
          if (safeInput.items[previousIndex].sale_item_id === saleItemId) {
            throw new ValidationError("Each sale item can appear only once in a return");
          }
        }
        const saleItem = itemsById.get(saleItemId);
        if (!saleItem) {
          throw new NotFoundError("Sale item not found in sale: " + saleItemId);
        }

        const restored = await restoreReturnedItem(
          dependencies,
          requestItem,
          saleItem,
          returnedSoFar,
          sale,
          remarks,
          createdBy,
          now
        );
        totalRefundInt = totalRefundInt + restored.refundInt;
        returnItems.push(restored.returnItem);
      }

      const previouslyRefundedCredit = await dependencies.salesRepository.getRefundedCreditBySaleId(
        sale.sale_id
      );
      let remainingCreditInt =
        toMoneyInt(sale.credit_amount, "credit_amount") -
        toMoneyInt(previouslyRefundedCredit, "previously_refunded_credit");
      if (remainingCreditInt < 0) {
        remainingCreditInt = 0;
      }

      let refundCustomer = null;
      if (sale.customer_id !== null && remainingCreditInt > 0) {
        if (!dependencies.customerRepository || !dependencies.creditTransactionRepository) {
          throw new ValidationError("Credit refunds are not configured");
        }
        refundCustomer = await dependencies.customerRepository.findById(sale.customer_id);
        if (!refundCustomer) {
          throw new NotFoundError("Customer not found: " + sale.customer_id);
        }
        const currentBalanceInt = toMoneyInt(refundCustomer.current_balance, "current_balance");
        if (remainingCreditInt > currentBalanceInt) {
          remainingCreditInt = currentBalanceInt;
        }
      }

      const refundSplit = calculateReturnRefundSplit(
        fromMoneyInt(totalRefundInt),
        fromMoneyInt(remainingCreditInt)
      );

      const creditAdjustment = await recordRefundCreditAdjustment(
        dependencies,
        refundCustomer,
        refundSplit.credit_refund_amount,
        sale.sale_id,
        shiftId,
        remarks,
        createdBy,
        now
      );

      const returnRecord = {
        return_id: dependencies.idGenerator.nextId(),
        sale_id: sale.sale_id,
        shift_id: shiftId,
        total_refund_amount: fromMoneyInt(totalRefundInt),
        credit_refund_amount: refundSplit.credit_refund_amount,
        cash_refund_amount: refundSplit.cash_refund_amount,
        remarks: remarks,
        created_by: createdBy,
        created_at: now,
        items: returnItems
      };

      await dependencies.salesRepository.saveReturn(returnRecord);

      return {
        return_record: returnRecord,
        credit_transaction: creditAdjustment
      };
    });
  };
}
