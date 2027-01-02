import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { evaluateCashTendered, getSmartCashPresets } from "../cart.js";
import { formatPeso, formatQuantity } from "../format.js";
import { Button } from "./Button.jsx";
import { saveCustomerRecord } from "./CustomerModal.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { Modal } from "./Modal.jsx";
import { PaymentMethodToggle } from "./PaymentMethodToggle.jsx";
import { PosCheckoutCustomerPicker } from "./PosCheckoutCustomerPicker.jsx";

export function PosCheckoutModal(props) {
  const formId = useId();
  const comboboxId = useId();
  const listboxId = comboboxId + "-listbox";

  const [customerQuery, setCustomerQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerLimit, setNewCustomerLimit] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerError, setCustomerError] = useState("");

  const customerInputRef = useRef(null);
  const newCustomerNameRef = useRef(null);
  const confirmButtonRef = useRef(null);
  const comboboxContainerRef = useRef(null);
  const prevMethodRef = useRef(props.paymentMethod);

  const customerList = props.customers || [];
  let selectedCustomer = null;
  for (let index = 0; index < customerList.length; index++) {
    if (customerList[index].customer_id === props.customerId) {
      selectedCustomer = customerList[index];
      break;
    }
  }

  useEffect(
    function resetOnOpenChange() {
      if (!props.open) {
        setDropdownOpen(false);
        setCustomerQuery("");
        setHighlightedIndex(0);
        setIsCreatingCustomer(false);
        setCustomerError("");
        setNewCustomerName("");
        setNewCustomerPhone("");
        setNewCustomerLimit("");
      }
      prevMethodRef.current = props.paymentMethod;
    },
    [props.open]
  );

  useEffect(
    function syncQueryToSelectedCustomer() {
      if (selectedCustomer && !dropdownOpen && !isCreatingCustomer) {
        setCustomerQuery(selectedCustomer.full_name);
      } else if (!props.customerId && !dropdownOpen && !isCreatingCustomer) {
        setCustomerQuery("");
      }
    },
    [props.customerId, selectedCustomer, dropdownOpen, isCreatingCustomer]
  );

  useEffect(
    function resetOnMethodChange() {
      if (!props.open) {
        return;
      }
      if (prevMethodRef.current === props.paymentMethod) {
        return;
      }
      prevMethodRef.current = props.paymentMethod;
      setIsCreatingCustomer(false);
      setCustomerError("");
      setDropdownOpen(false);
    },
    [props.open, props.paymentMethod, props.customerId]
  );

  useEffect(
    function focusInlineCustomerName() {
      if (props.open && isCreatingCustomer && newCustomerNameRef.current) {
        newCustomerNameRef.current.focus();
      }
    },
    [props.open, isCreatingCustomer]
  );

  useEffect(
    function bindComboboxOutsideClick() {
      if (!dropdownOpen) {
        return;
      }
      function handlePointerDown(event) {
        if (comboboxContainerRef.current && !comboboxContainerRef.current.contains(event.target)) {
          setDropdownOpen(false);
          if (selectedCustomer) {
            setCustomerQuery(selectedCustomer.full_name);
          }
        }
      }
      document.addEventListener("mousedown", handlePointerDown);
      document.addEventListener("touchstart", handlePointerDown);
      return function cleanup() {
        document.removeEventListener("mousedown", handlePointerDown);
        document.removeEventListener("touchstart", handlePointerDown);
      };
    },
    [dropdownOpen, selectedCustomer]
  );

  const itemList = props.items || [];
  let totalUnitsCount = 0;
  for (let index = 0; index < itemList.length; index++) {
    const qty = Number(itemList[index].quantity);
    if (Number.isFinite(qty) && qty > 0) {
      totalUnitsCount = totalUnitsCount + qty;
    } else {
      totalUnitsCount = totalUnitsCount + 1;
    }
  }

  let itemCountLabel = formatQuantity(totalUnitsCount) + " items";
  if (totalUnitsCount === 1) {
    itemCountLabel = "1 item";
  }

  const discountNumber = Number(props.discount);
  const subtotalNumber = Number(props.subtotal);
  const hasDiscount = Number.isFinite(discountNumber) && discountNumber > 0 && Number.isFinite(subtotalNumber);

  const cashEvaluation = evaluateCashTendered(props.amountPaid, props.total);
  const cashPresets = getSmartCashPresets(props.total);

  const normalizedCustomerQuery = customerQuery.trim().toLowerCase();
  const filteredCustomers = [];
  for (let index = 0; index < customerList.length; index++) {
    const customer = customerList[index];
    if (normalizedCustomerQuery.length === 0) {
      filteredCustomers.push(customer);
    } else {
      const matchesName = String(customer.full_name || "").toLowerCase().includes(normalizedCustomerQuery);
      const matchesPhone = String(customer.phone || "").toLowerCase().includes(normalizedCustomerQuery);
      if (matchesName || matchesPhone) {
        filteredCustomers.push(customer);
      }
    }
  }

  let projectedBalance = 0;
  let isCreditLimitExceeded = false;
  let limitExcessAmount = 0;
  let limitDisplay = "No limit";
  if (selectedCustomer) {
    projectedBalance = Math.round((selectedCustomer.current_balance + props.total) * 100) / 100;
    if (selectedCustomer.credit_limit !== null && selectedCustomer.credit_limit !== undefined) {
      limitDisplay = formatPeso(selectedCustomer.credit_limit);
      if (projectedBalance > selectedCustomer.credit_limit) {
        isCreditLimitExceeded = true;
        limitExcessAmount = Math.round((projectedBalance - selectedCustomer.credit_limit) * 100) / 100;
      }
    }
  }

  const hasCustomerSelected = Boolean(props.customerId && props.customerId.trim().length > 0);

  let submitDisabled = false;
  if (props.submitting || savingCustomer || isCreatingCustomer) {
    submitDisabled = true;
  } else if (props.paymentMethod === "CASH") {
    if (cashEvaluation.status !== "sufficient") {
      submitDisabled = true;
    }
  } else if (!hasCustomerSelected || isCreditLimitExceeded) {
    submitDisabled = true;
  }

  function openInlineCreateCustomer(prefillName) {
    setDropdownOpen(false);
    setCustomerError("");
    let initialName = "";
    if (prefillName && (!selectedCustomer || prefillName.toLowerCase() !== selectedCustomer.full_name.toLowerCase())) {
      initialName = prefillName;
    }
    setNewCustomerName(initialName);
    setNewCustomerPhone("");
    setNewCustomerLimit("");
    setIsCreatingCustomer(true);
  }

  function cancelNewCustomer() {
    setIsCreatingCustomer(false);
    setCustomerError("");
    setNewCustomerName("");
    setNewCustomerPhone("");
    setNewCustomerLimit("");
    if (customerInputRef.current) {
      customerInputRef.current.focus();
    }
  }

  async function handleCreateCustomer(event) {
    if (event) {
      event.preventDefault();
    }
    if (savingCustomer) {
      return;
    }
    setSavingCustomer(true);
    setCustomerError("");
    try {
      const created = await saveCustomerRecord({
        fullName: newCustomerName,
        phone: newCustomerPhone,
        creditLimit: newCustomerLimit
      });
      if (props.onCustomerCreated) {
        props.onCustomerCreated(created);
      }
      if (props.onCustomerIdChange) {
        props.onCustomerIdChange(created.customer_id);
      }
      setCustomerQuery(created.full_name);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setNewCustomerLimit("");
      setIsCreatingCustomer(false);
      setTimeout(function focusConfirm() {
        if (confirmButtonRef.current && !confirmButtonRef.current.disabled) {
          confirmButtonRef.current.focus();
        }
      }, 0);
    } catch (error) {
      setCustomerError(error.message);
    } finally {
      setSavingCustomer(false);
    }
  }

  function handleInlineCustomerKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      if (!savingCustomer && newCustomerName.trim().length > 0) {
        handleCreateCustomer(null);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelNewCustomer();
    }
  }

  function selectCustomer(customer) {
    if (props.onCustomerIdChange) {
      props.onCustomerIdChange(customer.customer_id);
    }
    setCustomerQuery(customer.full_name);
    setDropdownOpen(false);
    const nextProjected = Math.round((customer.current_balance + props.total) * 100) / 100;
    const overLimit =
      customer.credit_limit !== null &&
      customer.credit_limit !== undefined &&
      nextProjected > customer.credit_limit;
    if (!overLimit) {
      setTimeout(function focusConfirm() {
        if (confirmButtonRef.current && !confirmButtonRef.current.disabled) {
          confirmButtonRef.current.focus();
        }
      }, 0);
    }
  }

  const totalComboboxOptions = filteredCustomers.length + 1;

  function handleComboboxKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIndex(0);
        return;
      }
      setHighlightedIndex((highlightedIndex + 1) % totalComboboxOptions);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIndex(totalComboboxOptions - 1);
        return;
      }
      setHighlightedIndex((highlightedIndex - 1 + totalComboboxOptions) % totalComboboxOptions);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (dropdownOpen) {
        if (highlightedIndex >= 0 && highlightedIndex < filteredCustomers.length) {
          selectCustomer(filteredCustomers[highlightedIndex]);
        } else {
          openInlineCreateCustomer(customerQuery.trim());
        }
      } else if (hasCustomerSelected && !submitDisabled && confirmButtonRef.current) {
        confirmButtonRef.current.focus();
      } else {
        setDropdownOpen(true);
      }
    } else if (event.key === "Escape") {
      if (dropdownOpen) {
        event.preventDefault();
        event.stopPropagation();
        setDropdownOpen(false);
        if (selectedCustomer) {
          setCustomerQuery(selectedCustomer.full_name);
        }
      }
    }
  }

  function handleCashKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (cashEvaluation.status === "sufficient" && confirmButtonRef.current && !confirmButtonRef.current.disabled) {
        confirmButtonRef.current.focus();
      }
    }
  }

  function handleFormSubmit(event) {
    if (submitDisabled) {
      event.preventDefault();
      return;
    }
    if (props.onSubmit) {
      props.onSubmit(event);
    }
  }

  const productListClass =
    "divide-y divide-[#E9E9E9] max-h-48 md:max-h-none md:flex-1 md:min-h-0 overflow-y-auto pr-1";

  let discountRows = null;
  if (hasDiscount) {
    discountRows = (
      <div className="space-y-1 border-t border-[#E9E9E9] pt-2.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#777777]">Subtotal</span>
          <span className="font-mono text-[#171717]">{formatPeso(subtotalNumber)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#777777]">Discount</span>
          <span className="font-mono font-medium text-[#171717]">
            {"-" + formatPeso(discountNumber)}
          </span>
        </div>
      </div>
    );
  }

  let orderItemsContent = <p className="py-4 text-xs text-[#777777]">No items in current sale.</p>;
  if (itemList.length > 0) {
    orderItemsContent = (
      <div className={productListClass}>
        {itemList.map(function renderItem(item, index) {
          let itemKey = String(index);
          if (item.key) {
            itemKey = item.key;
          } else if (item.product_id) {
            itemKey = item.product_id + "-" + String(index);
          }
          const qty = Number(item.quantity) || 1;
          const unitPrice = Number(item.unit_price) || 0;
          const lineTotal = Math.round(unitPrice * qty * 100) / 100;

          let rowTitle = formatQuantity(qty) + " × " + item.product_name;
          if (item.custom_amount !== null && item.custom_amount !== undefined) {
            rowTitle = item.product_name;
          }

          return (
            <div key={itemKey} className="flex items-start justify-between gap-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-[#171717]">{rowTitle}</div>
                {item.option_label && (item.option_id || item.custom_amount !== null) && (
                  <div className="truncate text-2xs text-[#777777]">{item.option_label}</div>
                )}
              </div>
              <span className="shrink-0 font-mono font-semibold text-[#171717]">
                {formatPeso(lineTotal)}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  const leftOrderSummary = (
    <section
      aria-label="Order Summary"
      className="flex min-h-0 flex-col justify-between gap-3 rounded-2xl border border-[#E9E9E9] bg-[#FAFAFA] p-4"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-[#E9E9E9] pb-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717]">
            Order Summary
          </h3>
          <span className="font-mono text-xs text-[#777777]">{itemCountLabel}</span>
        </div>

        {orderItemsContent}
      </div>

      <div className="mt-auto space-y-2.5">
        {discountRows}
        <div className="flex items-center justify-between rounded-xl bg-[#F2F2F2] px-3.5 py-3">
          <span className="text-sm font-semibold text-[#171717]">Total Due</span>
          <span className="font-mono text-2xl font-bold text-[#171717]">
            {formatPeso(props.total)}
          </span>
        </div>
      </div>
    </section>
  );

  let paymentBody = null;
  if (props.paymentMethod === "CASH") {
    let cashSummaryBox = null;

    if (cashEvaluation.status === "invalid") {
      cashSummaryBox = (
        <div
          role="status"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          {cashEvaluation.errorMessage}
        </div>
      );
    } else if (cashEvaluation.status === "short") {
      cashSummaryBox = (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Amount Short
          </span>
          <span className="font-mono text-lg font-bold text-amber-800">
            {formatPeso(cashEvaluation.shortAmount)}
          </span>
        </div>
      );
    } else if (cashEvaluation.status === "sufficient") {
      cashSummaryBox = (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-[#B9F36B] bg-[#F4FBE9] px-4 py-3"
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-[#171717]">
            Change
          </span>
          <span className="font-mono text-xl font-bold text-[#171717]">
            {formatPeso(cashEvaluation.changeAmount)}
          </span>
        </div>
      );
    }

    let inputBorderClass = "border-[#E9E9E9] focus:border-[#171717] focus:ring-[#171717]/10";
    if (cashEvaluation.status === "invalid") {
      inputBorderClass = "border-[#E0533C] focus:border-[#E0533C] focus:ring-[#E0533C]/20";
    }

    const cashInputId = formId + "-cash-received";

    paymentBody = (
      <div className="flex flex-1 flex-col justify-between gap-3.5">
        <div className="space-y-3.5">
          <div>
            <label htmlFor={cashInputId} className="mb-1.5 block text-xs font-medium text-[#171717]">
              Cash Received
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-lg font-semibold text-[#777777]">
                ₱
              </span>
              <input
                id={cashInputId}
                type="text"
                inputMode="decimal"
                aria-invalid={cashEvaluation.status === "invalid"}
                value={props.amountPaid}
                onChange={function onAmountChange(event) {
                  props.onAmountPaidChange(event.target.value);
                }}
                onKeyDown={handleCashKeyDown}
                placeholder="0.00"
                className={
                  "w-full rounded-xl border bg-white py-2.5 pl-8 pr-3.5 font-mono text-lg font-semibold text-[#171717] placeholder:text-[#777777] focus:outline-none focus:ring-2 transition-colors " +
                  inputBorderClass
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick cash presets">
            {cashPresets.map(function renderPreset(preset) {
              const isMatching =
                cashEvaluation.amount !== null &&
                Math.abs(cashEvaluation.amount - preset.amount) < 0.005;
              let presetClass =
                "flex-1 min-w-[72px] min-h-[44px] rounded-xl border px-3 py-3 font-mono text-xs transition-colors cursor-pointer ";
              if (isMatching) {
                presetClass =
                  presetClass + "border-[#171717] bg-[#171717] text-white font-semibold shadow-xs";
              } else {
                presetClass =
                  presetClass +
                  "btn-glossy btn-glossy-secondary border-[#E9E9E9] bg-white text-[#171717] font-medium hover:bg-[#EEEEED]";
              }
              return (
                <button
                  key={preset.key}
                  type="button"
                  aria-pressed={isMatching}
                  onClick={function applyPreset() {
                    props.onAmountPaidChange(preset.amount.toFixed(2));
                  }}
                  className={presetClass}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {cashSummaryBox}
      </div>
    );
  } else {
    paymentBody = (
      <PosCheckoutCustomerPicker
        isCreatingCustomer={isCreatingCustomer}
        customerError={customerError}
        newCustomerName={newCustomerName}
        newCustomerPhone={newCustomerPhone}
        newCustomerLimit={newCustomerLimit}
        savingCustomer={savingCustomer}
        customerQuery={customerQuery}
        highlightedIndex={highlightedIndex}
        dropdownOpen={dropdownOpen}
        filteredCustomers={filteredCustomers}
        selectedCustomer={selectedCustomer}
        projectedBalance={projectedBalance}
        limitDisplay={limitDisplay}
        isCreditLimitExceeded={isCreditLimitExceeded}
        limitExcessAmount={limitExcessAmount}
        comboboxId={comboboxId}
        listboxId={listboxId}
        customerId={props.customerId}
        onCustomerIdChange={props.onCustomerIdChange}
        customerInputRef={customerInputRef}
        newCustomerNameRef={newCustomerNameRef}
        comboboxContainerRef={comboboxContainerRef}
        onCancelNewCustomer={cancelNewCustomer}
        onCreateCustomer={handleCreateCustomer}
        onInlineCustomerKeyDown={handleInlineCustomerKeyDown}
        onComboboxKeyDown={handleComboboxKeyDown}
        onSelectCustomer={selectCustomer}
        onOpenInlineCreateCustomer={openInlineCreateCustomer}
        onCustomerErrorChange={setCustomerError}
        onCustomerQueryChange={setCustomerQuery}
        onDropdownOpenChange={setDropdownOpen}
        onHighlightedIndexChange={setHighlightedIndex}
        onNewCustomerNameChange={setNewCustomerName}
        onNewCustomerPhoneChange={setNewCustomerPhone}
        onNewCustomerLimitChange={setNewCustomerLimit}
      />
    );
  }

  let confirmLabel = "Confirm Cash Payment";
  if (props.paymentMethod !== "CASH") {
    confirmLabel = "Add " + formatPeso(props.total) + " to Utang";
  }
  if (props.submitting) {
    confirmLabel = "Processing...";
  }

  let paymentStage = "idle";
  if (props.paymentStage === "processing" || props.paymentStage === "success") {
    paymentStage = props.paymentStage;
  } else if (props.submitting) {
    paymentStage = "processing";
  }

  const isCreditPayment = props.paymentMethod === "CREDIT";
  let modalTitle = "Complete Checkout";
  if (paymentStage === "processing") {
    if (isCreditPayment) {
      modalTitle = "Recording Utang";
    } else {
      modalTitle = "Processing Payment";
    }
  } else if (paymentStage === "success") {
    const confirmedSale = props.confirmedSale || {};
    let confirmedMethod = props.paymentMethod;
    if (confirmedSale.payment_method) {
      confirmedMethod = confirmedSale.payment_method;
    }
    if (confirmedMethod === "CREDIT") {
      modalTitle = "Utang Recorded";
    } else {
      modalTitle = "Payment Confirmed";
    }
  }

  let modalBody = (
    <form id={formId} onSubmit={handleFormSubmit} className="flex flex-1 min-h-0 flex-col gap-4">
      <ErrorBanner message={props.errorMessage} />

      <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] gap-4 md:gap-5 items-stretch">
        {leftOrderSummary}

        <section
          aria-label="Payment Details"
          className="flex min-h-0 flex-col justify-between gap-4"
        >
          <div className="flex flex-1 min-h-0 flex-col gap-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717]">
              Payment Details
            </h3>

            <PaymentMethodToggle
              paymentMethod={props.paymentMethod}
              onChange={props.onPaymentMethodChange}
              allowCredit={props.allowCredit}
            />

            {paymentBody}
          </div>

          <div className="mt-auto flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-[#E9E9E9] pt-3">
            <Button
              type="button"
              variant="secondary"
              onClick={props.onClose}
              disabled={props.submitting}
              className="flex-1 sm:flex-initial"
            >
              Cancel
            </Button>
            <Button
              buttonRef={confirmButtonRef}
              type="submit"
              variant="primary"
              disabled={submitDisabled}
              className="flex-1 sm:flex-initial font-semibold"
            >
              {confirmLabel}
            </Button>
          </div>
        </section>
      </div>
    </form>
  );

  if (paymentStage === "processing") {
    let processingHeading = "Processing payment...";
    let processingSubtext = "Finalizing sale and updating inventory";
    if (isCreditPayment) {
      processingHeading = "Recording utang...";
      processingSubtext = "Updating customer credit ledger and inventory";
    }

    modalBody = (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-1 min-h-[280px] flex-col items-center justify-center gap-4 py-8 text-center"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-full border border-[#E9E9E9] bg-[#F5F5F4]">
          <Loader2 className="h-9 w-9 animate-spin text-[#171717]" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <p className="text-base font-semibold text-[#171717]">{processingHeading}</p>
          <p className="text-xs text-[#777777]">{processingSubtext}</p>
        </div>
      </div>
    );
  } else if (paymentStage === "success") {
    const confirmedSale = props.confirmedSale || {};
    let confirmedTotal = props.total;
    if (confirmedSale.total_amount !== undefined) {
      confirmedTotal = confirmedSale.total_amount;
    }
    let confirmedMethod = props.paymentMethod;
    if (confirmedSale.payment_method) {
      confirmedMethod = confirmedSale.payment_method;
    }
    let confirmedChange = props.changePreview;
    if (confirmedSale.change_amount !== undefined) {
      confirmedChange = confirmedSale.change_amount;
    }

    let successHeading = "Payment Confirmed";
    let secondarySummary = null;
    if (confirmedMethod === "CREDIT") {
      successHeading = "Utang Recorded";
      secondarySummary = (
        <p className="text-sm font-medium text-[#777777]">Added to customer ledger</p>
      );
    } else if (confirmedMethod === "CASH" && Number(confirmedChange) > 0) {
      secondarySummary = (
        <p className="text-sm font-medium text-[#777777]">
          Change due:{" "}
          <span className="font-mono font-semibold text-[#171717]">
            {formatPeso(confirmedChange)}
          </span>
        </p>
      );
    }

    let successActions = null;
    if (typeof props.onViewReceipt === "function") {
      successActions = (
        <div className="payment-fade-up flex items-center justify-center gap-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={props.onViewReceipt}
          >
            View Receipt
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={props.onClose}
          >
            Done
          </Button>
        </div>
      );
    }

    modalBody = (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-1 min-h-[280px] flex-col items-center justify-center gap-4 py-8 text-center"
      >
        <div className="relative flex h-24 w-24 items-center justify-center">
          <span
            aria-hidden="true"
            className="payment-ring-pulse absolute inset-0 rounded-full bg-[#B9F36B]"
          />
          <div className="payment-pop-in relative flex h-20 w-20 items-center justify-center rounded-full bg-[#B9F36B] text-[#171717] shadow-sm">
            <svg
              viewBox="0 0 40 40"
              className="h-11 w-11"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M11 20.5L17.5 27L29.5 14"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="payment-check-draw"
              />
            </svg>
          </div>
        </div>

        <div className="payment-fade-up space-y-1">
          <p className="text-lg font-bold text-[#171717]">{successHeading}</p>
          <p className="font-mono text-base font-semibold text-[#171717]">
            {formatPeso(confirmedTotal)}
          </p>
          {secondarySummary}
        </div>

        {successActions}
      </div>
    );
  }

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      title={modalTitle}
      maxWidth="max-w-[820px]"
      panelClassName="rounded-[18px] md:h-[min(580px,88dvh)]"
      dismissDisabled={Boolean(props.submitting || savingCustomer || paymentStage === "processing")}
    >
      {modalBody}
    </Modal>
  );
}
