import { AlertCircle, ChevronDown, Search, UserPlus, X } from "lucide-react";
import { formatPeso } from "../format.js";
import { Button } from "./Button.jsx";
import { ErrorBanner } from "./ErrorBanner.jsx";
import { Input } from "./Input.jsx";

export function PosCheckoutCustomerPicker(props) {
  const isCreatingCustomer = props.isCreatingCustomer;
  const customerError = props.customerError;
  const newCustomerName = props.newCustomerName;
  const newCustomerPhone = props.newCustomerPhone;
  const newCustomerLimit = props.newCustomerLimit;
  const savingCustomer = props.savingCustomer;
  const customerQuery = props.customerQuery;
  const highlightedIndex = props.highlightedIndex;
  const dropdownOpen = props.dropdownOpen;
  const filteredCustomers = props.filteredCustomers;
  const selectedCustomer = props.selectedCustomer;
  const projectedBalance = props.projectedBalance;
  const limitDisplay = props.limitDisplay;
  const isCreditLimitExceeded = props.isCreditLimitExceeded;
  const limitExcessAmount = props.limitExcessAmount;
  const comboboxId = props.comboboxId;
  const listboxId = props.listboxId;
  const customerInputRef = props.customerInputRef;
  const newCustomerNameRef = props.newCustomerNameRef;
  const comboboxContainerRef = props.comboboxContainerRef;
  const cancelNewCustomer = props.onCancelNewCustomer;
  const handleCreateCustomer = props.onCreateCustomer;
  const handleInlineCustomerKeyDown = props.onInlineCustomerKeyDown;
  const handleComboboxKeyDown = props.onComboboxKeyDown;
  const selectCustomer = props.onSelectCustomer;
  const openInlineCreateCustomer = props.onOpenInlineCreateCustomer;
  const setCustomerError = props.onCustomerErrorChange;
  const setCustomerQuery = props.onCustomerQueryChange;
  const setDropdownOpen = props.onDropdownOpenChange;
  const setHighlightedIndex = props.onHighlightedIndexChange;
  const setNewCustomerName = props.onNewCustomerNameChange;
  const setNewCustomerPhone = props.onNewCustomerPhoneChange;
  const setNewCustomerLimit = props.onNewCustomerLimitChange;

  let paymentBody = null;
  if (isCreatingCustomer) {
    let customerErrorBanner = null;
    if (customerError.length > 0) {
      customerErrorBanner = <ErrorBanner message={customerError} />;
    }

    paymentBody = (
      <div className="flex flex-1 flex-col justify-between gap-3 rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] p-3.5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#171717]">
              New Customer Account
            </span>
          </div>
          {customerErrorBanner}
          <div className="space-y-2.5">
          <Input
            inputRef={newCustomerNameRef}
            label="Full Name *"
            value={newCustomerName}
            onChange={function onNameChange(event) {
              setNewCustomerName(event.target.value);
              if (customerError.length > 0) {
                setCustomerError("");
              }
            }}
            onKeyDown={handleInlineCustomerKeyDown}
            placeholder="e.g. Mang Tomas"
            required={true}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              label="Phone (optional)"
              value={newCustomerPhone}
              onChange={function onPhoneChange(event) {
                setNewCustomerPhone(event.target.value);
              }}
              onKeyDown={handleInlineCustomerKeyDown}
              placeholder="0917..."
            />
            <Input
              label="Credit Limit (₱)"
              type="number"
              step="0.01"
              min="0"
              value={newCustomerLimit}
              onChange={function onLimitChange(event) {
                setNewCustomerLimit(event.target.value);
                if (customerError.length > 0) {
                  setCustomerError("");
                }
              }}
              onKeyDown={handleInlineCustomerKeyDown}
              placeholder="No limit"
            />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={cancelNewCustomer}
            disabled={savingCustomer}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleCreateCustomer}
            disabled={savingCustomer || newCustomerName.trim().length === 0}
            className="font-semibold"
          >
            Create Customer
          </Button>
        </div>
      </div>
    );
  } else {
    let activeDescendant = undefined;
    if (dropdownOpen && highlightedIndex >= 0) {
      if (highlightedIndex < filteredCustomers.length) {
        activeDescendant = comboboxId + "-opt-" + String(highlightedIndex);
      } else {
        activeDescendant = comboboxId + "-opt-new";
      }
    }

    let balanceSummary = null;

    if (selectedCustomer) {
      let projectedRowClass =
        "flex items-center justify-between rounded-lg bg-[#F4FBE9] px-3 py-2 text-xs";
      if (isCreditLimitExceeded) {
        projectedRowClass =
          "flex items-center justify-between rounded-lg bg-rose-50 px-3 py-2 text-xs";
      }

      let limitAlert = null;
      if (isCreditLimitExceeded) {
        limitAlert = (
          <div className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <span className="font-semibold">Exceeds Credit Limit:</span> New balance{" "}
              {formatPeso(projectedBalance)} exceeds {limitDisplay} limit by{" "}
              {formatPeso(limitExcessAmount)}.
            </div>
          </div>
        );
      }

      balanceSummary = (
        <div className="rounded-xl border border-[#E9E9E9] bg-white p-3 space-y-2">
          <div className="flex items-center justify-between px-1 text-xs">
            <span className="text-[#777777]">Current Utang Balance</span>
            <span className="font-mono font-semibold text-[#171717]">
              {formatPeso(selectedCustomer.current_balance)}
            </span>
          </div>
          <div className={projectedRowClass}>
            <span className="font-medium text-[#171717]">New Utang Balance</span>
            <span className="font-mono text-sm font-bold text-[#171717]">
              {formatPeso(projectedBalance)}
            </span>
          </div>
          {limitAlert}
        </div>
      );
    }

    let newOptionClass =
      "mt-1 flex w-full items-center gap-2 rounded-md border-t border-[#E9E9E9] px-3 py-2 text-left text-xs font-semibold text-[#171717] cursor-pointer transition-colors ";
    if (highlightedIndex === filteredCustomers.length) {
      newOptionClass = newOptionClass + "bg-[#EEEEED]";
    } else {
      newOptionClass = newOptionClass + "hover:bg-[#EEEEED]";
    }

    let newOptionLabel = "+ New Customer";
    if (customerQuery.trim().length > 0 && (!selectedCustomer || customerQuery.trim().toLowerCase() !== selectedCustomer.full_name.toLowerCase())) {
      newOptionLabel = '+ New Customer "' + customerQuery.trim() + '"';
    }

    paymentBody = (
      <div className="flex flex-1 flex-col justify-between gap-3.5">
        <div ref={comboboxContainerRef} className="relative">
          <label htmlFor={comboboxId} className="mb-1.5 block text-xs font-medium text-[#171717]">
            Customer (Utang Account)
          </label>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#777777]" />
            <input
              id={comboboxId}
              ref={customerInputRef}
              type="text"
              role="combobox"
              aria-expanded={dropdownOpen}
              aria-controls={listboxId}
              aria-activedescendant={activeDescendant}
              aria-autocomplete="list"
              value={customerQuery}
              placeholder="Search customer or add new..."
              onClick={function onComboClick() {
                if (!dropdownOpen) {
                  setDropdownOpen(true);
                  setHighlightedIndex(0);
                }
              }}
              onChange={function onComboChange(event) {
                const nextVal = event.target.value;
                setCustomerQuery(nextVal);
                setDropdownOpen(true);
                setHighlightedIndex(0);
                if (selectedCustomer && nextVal !== selectedCustomer.full_name && props.onCustomerIdChange) {
                  props.onCustomerIdChange("");
                }
              }}
              onKeyDown={handleComboboxKeyDown}
              className="w-full rounded-xl border border-[#E9E9E9] bg-white py-2.5 pl-9 pr-14 text-sm text-[#171717] placeholder:text-[#777777] focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/10 transition-colors"
            />
            {customerQuery.length > 0 && (
              <button
                type="button"
                aria-label="Clear customer search"
                onClick={function clearCustomerSearch() {
                  setCustomerQuery("");
                  if (props.onCustomerIdChange) {
                    props.onCustomerIdChange("");
                  }
                  setDropdownOpen(true);
                  setHighlightedIndex(0);
                  if (customerInputRef.current) {
                    customerInputRef.current.focus();
                  }
                }}
                className="absolute right-8 flex h-6 w-6 items-center justify-center rounded-md text-[#777777] hover:bg-[#EEEEED] hover:text-[#171717] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle customer list"
              onClick={function toggleComboList() {
                setDropdownOpen(!dropdownOpen);
              }}
              className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-md text-[#777777] hover:text-[#171717] cursor-pointer"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>

          {dropdownOpen && (
            <div
              id={listboxId}
              role="listbox"
              aria-label="Customers"
              className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-52 overflow-y-auto rounded-xl border border-[#E9E9E9] bg-white p-1.5 shadow-xl"
            >
              {filteredCustomers.length === 0 && (
                <div className="px-3 py-2 text-xs text-[#777777]">
                  No matching customers found.
                </div>
              )}
              {filteredCustomers.length > 0 &&
                filteredCustomers.map(function renderCustomerOption(customer, index) {
                  const isHighlighted = index === highlightedIndex;
                  const isSelected = customer.customer_id === props.customerId;
                  let optionClass =
                    "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs transition-colors cursor-pointer ";
                  if (isHighlighted || isSelected) {
                    optionClass = optionClass + "bg-[#EEEEED] font-semibold text-[#171717]";
                  } else {
                    optionClass = optionClass + "text-[#171717] hover:bg-[#EEEEED]";
                  }

                  return (
                    <button
                      key={customer.customer_id}
                      id={comboboxId + "-opt-" + String(index)}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={function onHoverOption() {
                        setHighlightedIndex(index);
                      }}
                      onClick={function onSelectOption() {
                        selectCustomer(customer);
                      }}
                      className={optionClass}
                    >
                      <span className="truncate font-medium">{customer.full_name}</span>
                      <span className="shrink-0 font-mono text-[#777777]">
                        {formatPeso(customer.current_balance)}
                      </span>
                    </button>
                  );
                })}

              <button
                id={comboboxId + "-opt-new"}
                type="button"
                role="option"
                aria-selected={false}
                onMouseEnter={function onHoverNew() {
                  setHighlightedIndex(filteredCustomers.length);
                }}
                onClick={function onClickNew() {
                  openInlineCreateCustomer(customerQuery.trim());
                }}
                className={newOptionClass}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{newOptionLabel}</span>
              </button>
            </div>
          )}
        </div>

        {balanceSummary}
      </div>
    );
  }

  return paymentBody;
}
