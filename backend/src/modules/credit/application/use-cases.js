import { fromMoneyInt, toMoneyInt } from "../../../shared/domain/decimal.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../shared/domain/errors.js";
import {
  normalizeOptionalText,
  parsePositiveLimit,
  requireNonEmptyText
} from "../../../shared/domain/validation.js";
import {
  CREDIT_TRANSACTION_TYPES,
  createCreditTransactionEntity,
  createCustomerEntity
} from "../domain/domain.js";
import { runInUnitOfWork } from "../../../shared/domain/ports.js";

function normalizeInput(input) {
  if (!input) {
    return {};
  }
  return input;
}

async function findCustomerOrThrow(customerRepository, customerId) {
  const customer = await customerRepository.findById(customerId);
  if (!customer) {
    throw new NotFoundError("Customer not found: " + customerId);
  }
  return customer;
}

function buildCustomerInput(existing, input, now) {
  let fullName = existing.full_name;
  if (input.full_name !== undefined) {
    fullName = requireNonEmptyText(input.full_name, "full_name");
  }

  let phone = existing.phone;
  if (input.phone !== undefined) {
    phone = input.phone;
  }

  let address = existing.address;
  if (input.address !== undefined) {
    address = input.address;
  }

  let creditLimit = existing.credit_limit;
  if (input.credit_limit !== undefined) {
    creditLimit = input.credit_limit;
  }

  let isActive = existing.is_active;
  if (input.is_active !== undefined) {
    isActive = input.is_active;
  }

  return {
    customer_id: existing.customer_id,
    full_name: fullName,
    phone: phone,
    address: address,
    credit_limit: creditLimit,
    current_balance: existing.current_balance,
    is_active: isActive,
    created_at: existing.created_at,
    updated_at: now
  };
}

async function validatePaymentShift(dependencies, input) {
  const shiftId = normalizeOptionalText(input.shift_id, "shift_id");
  if (shiftId === null && dependencies.features && dependencies.features.cashDrawer) {
    throw new ValidationError("Payment activity requires an open shift");
  }

  if (shiftId === null) {
    return shiftId;
  }

  const shift = await dependencies.shiftRepository.findById(shiftId);
  if (!shift || shift.status !== "OPEN") {
    throw new ValidationError("Payment activity requires an open shift");
  }
  if (input.actor_user_id && shift.user_id !== input.actor_user_id) {
    throw new ForbiddenError("You can only record activity on your own shift");
  }
  return shiftId;
}

function validatePaymentAmount(customer, amount) {
  const balanceInt = toMoneyInt(customer.current_balance, "current_balance");
  if (balanceInt <= 0) {
    throw new ValidationError("Customer has no outstanding balance to pay");
  }

  const paymentInt = toMoneyInt(amount, "amount");
  if (paymentInt <= 0) {
    throw new ValidationError("Payment amount must be greater than zero");
  }
  if (paymentInt > balanceInt) {
    throw new ValidationError("Payment amount exceeds outstanding balance");
  }

  return {
    balanceInt: balanceInt,
    paymentInt: paymentInt
  };
}

function updateCustomerBalance(customer, balanceInt, now) {
  return Object.assign({}, customer, {
    current_balance: fromMoneyInt(balanceInt),
    updated_at: now
  });
}

function buildPaymentTransaction(dependencies, input, customerId, shiftId, now) {
  return createCreditTransactionEntity({
    credit_tx_id: dependencies.idGenerator.nextId(),
    customer_id: customerId,
    sale_id: null,
    shift_id: shiftId,
    type: CREDIT_TRANSACTION_TYPES.PAYMENT,
    amount: input.amount,
    remarks: input.remarks,
    created_by: input.created_by,
    created_at: now
  });
}

export function createCreateCustomerUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    const fullName = requireNonEmptyText(safeInput.full_name, "full_name");
    const customerId = dependencies.idGenerator.nextId();
    const now = dependencies.clock.nowIso();

    const customer = createCustomerEntity({
      customer_id: customerId,
      full_name: fullName,
      phone: safeInput.phone,
      address: safeInput.address,
      credit_limit: safeInput.credit_limit,
      current_balance: 0,
      is_active: safeInput.is_active,
      created_at: now,
      updated_at: now
    });

    await dependencies.customerRepository.save(customer);
    return customer;
  };
}

export function createUpdateCustomerUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    const customerId = requireNonEmptyText(safeInput.customer_id, "customer_id");
    const existing = await findCustomerOrThrow(dependencies.customerRepository, customerId);

    const now = dependencies.clock.nowIso();
    const updated = createCustomerEntity(buildCustomerInput(existing, safeInput, now));

    await dependencies.customerRepository.save(updated);
    return updated;
  };
}

export function createGetCustomerUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    const customerId = requireNonEmptyText(safeInput.customer_id, "customer_id");
    return findCustomerOrThrow(dependencies.customerRepository, customerId);
  };
}

export function createListCustomersUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    const query = normalizeOptionalText(safeInput.query, "query");
    if (query !== null) {
      return dependencies.customerRepository.search(query);
    }
    return dependencies.customerRepository.listAll();
  };
}

export function createRecordPaymentUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    return runInUnitOfWork(dependencies.unitOfWork, async function runRecordPayment() {
      const customerId = requireNonEmptyText(safeInput.customer_id, "customer_id");
      requireNonEmptyText(safeInput.created_by, "created_by");
      const shiftId = await validatePaymentShift(dependencies, safeInput);
      const customer = await findCustomerOrThrow(dependencies.customerRepository, customerId);
      if (!customer.is_active) {
        throw new ValidationError("Cannot record payment for inactive customer");
      }

      const payment = validatePaymentAmount(customer, safeInput.amount);
      const nextBalanceInt = payment.balanceInt - payment.paymentInt;
      const now = dependencies.clock.nowIso();
      const updatedCustomer = updateCustomerBalance(customer, nextBalanceInt, now);
      const transaction = buildPaymentTransaction(dependencies, safeInput, customerId, shiftId, now);

      await dependencies.customerRepository.save(updatedCustomer);
      await dependencies.creditTransactionRepository.save(transaction);

      return {
        customer: updatedCustomer,
        credit_transaction: transaction
      };
    });
  };
}

export function createListCreditTransactionsUseCase(dependencies) {
  return async function execute(input) {
    const safeInput = normalizeInput(input);
    const customerId = requireNonEmptyText(safeInput.customer_id, "customer_id");
    const limit = parsePositiveLimit(safeInput.limit, 50, "limit");
    return dependencies.creditTransactionRepository.listByCustomerId(customerId, limit);
  };
}
