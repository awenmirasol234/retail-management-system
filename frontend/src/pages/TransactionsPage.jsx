import { useEffect, useState } from "react";
import { RotateCcw, Receipt } from "lucide-react";
import {
  getSale,
  listSales,
  processReturn
} from "../api.js";
import { formatPeso, formatQuantity, formatSmartDateTime } from "../format.js";
import { getPageDescription } from "../navigation.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { DataTable } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterPill } from "../components/FilterPill.jsx";
import { FilterToolbar } from "../components/FilterToolbar.jsx";
import { Input } from "../components/Input.jsx";
import { Modal } from "../components/Modal.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination, paginateItems } from "../components/Pagination.jsx";
import { ReceiptView } from "../components/ReceiptView.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { Select } from "../components/Select.jsx";
import { TableEmptyRow } from "../components/TableEmptyRow.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

function getPaymentTone(method) {
  if (method === "CASH") {
    return "green";
  }
  if (method === "CREDIT") {
    return "amber";
  }
  return "blue";
}

function getPaymentLabel(method) {
  if (method === "CASH") {
    return "Cash";
  }
  if (method === "CREDIT") {
    return "Utang";
  }
  return method || "Other";
}

function getStatusTone(status) {
  if (status === "RETURNED") {
    return "red";
  }
  if (status === "PARTIALLY_RETURNED") {
    return "amber";
  }
  return "green";
}

function getStatusLabel(status) {
  if (status === "RETURNED") {
    return "Returned";
  }
  if (status === "PARTIALLY_RETURNED") {
    return "Partial Return";
  }
  return "Completed";
}

export function filterSales(salesList, query) {
  if (!salesList || !Array.isArray(salesList)) {
    return [];
  }
  let cleanQuery = "";
  if (typeof query === "string") {
    cleanQuery = query.trim().toLowerCase();
    if (cleanQuery.startsWith("or #")) {
      cleanQuery = cleanQuery.slice(4).trim();
    } else if (cleanQuery.startsWith("or ")) {
      cleanQuery = cleanQuery.slice(3).trim();
    } else if (cleanQuery.startsWith("#")) {
      cleanQuery = cleanQuery.slice(1).trim();
    }
  }

  if (cleanQuery.length === 0) {
    return salesList;
  }

  const matches = [];
  for (let index = 0; index < salesList.length; index++) {
    const sale = salesList[index];
    if (!sale) {
      continue;
    }
    const receiptStr = String(sale.receipt_number).toLowerCase();
    if (receiptStr.includes(cleanQuery)) {
      matches.push(sale);
    }
  }
  return matches;
}

export function TransactionsPage(props) {
  const [sales, setSales] = useState([]);
  const [loadingSales, setLoadingSales] = useState(true);
  const [hasLoadedSales, setHasLoadedSales] = useState(false);
  const [salesLoadFailed, setSalesLoadFailed] = useState(false);
  const salesAreLoading = loadingSales && !hasLoadedSales && !salesLoadFailed;
  const showSalesSkeleton = useDelayedSkeleton(salesAreLoading) && salesAreLoading;
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [errorBanner, setErrorBanner] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnRemarks, setReturnRemarks] = useState("");
  const [returnMessage, setReturnMessage] = useState("");
  const [returnError, setReturnError] = useState("");
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState("details");

  async function loadSales() {
    setErrorBanner("");
    setSalesLoadFailed(false);
    setLoadingSales(true);
    try {
      const list = await listSales(50);
      setSales(list);
      setHasLoadedSales(true);
    } catch (error) {
      if (!hasLoadedSales) {
        setSalesLoadFailed(true);
      }
      setErrorBanner(error.message);
    } finally {
      setLoadingSales(false);
    }
  }

  useEffect(function init() {
    loadSales();
  }, []);

  async function openOrderDetails(saleId) {
    setErrorBanner("");
    setReturnMessage("");
    setReturnError("");
    setReturnQuantities({});
    setReturnRemarks("");
    setActiveModalTab("details");
    try {
      const details = await getSale(saleId);
      setSelectedOrder(details);
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  function updateReturnQty(saleItemId, rawValue) {
    setReturnQuantities(function update(previous) {
      const copy = Object.assign({}, previous);
      copy[saleItemId] = rawValue;
      return copy;
    });
  }

  async function handleProcessReturn(event) {
    event.preventDefault();
    if (!selectedOrder) {
      return;
    }

    const itemsToReturn = [];
    const saleItems = selectedOrder.items;
    for (let index = 0; index < saleItems.length; index++) {
      const item = saleItems[index];
      const raw = returnQuantities[item.sale_item_id];
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        itemsToReturn.push({
          sale_item_id: item.sale_item_id,
          quantity: parsed
        });
      }
    }

    if (itemsToReturn.length === 0) {
      setReturnError("Enter at least one return quantity.");
      return;
    }
    if (returnRemarks.trim().length === 0) {
      setReturnError("Please enter a reason or remarks for the return.");
      return;
    }

    setSubmittingReturn(true);
    setReturnMessage("");
    setReturnError("");
    try {
      let createdBy = "owner";
      if (props && props.currentUser && props.currentUser.username) {
        createdBy = props.currentUser.username;
      }

      const result = await processReturn(selectedOrder.sale.sale_id, {
        items: itemsToReturn,
        remarks: returnRemarks,
        created_by: createdBy
      });
      setReturnMessage(
        "Return processed. Refund: " +
          formatPeso(result.return_record.total_refund_amount) +
          " (Cash: " +
          formatPeso(result.return_record.cash_refund_amount) +
          ", Utang Credit: " +
          formatPeso(result.return_record.credit_refund_amount) +
          ")"
      );
      setReturnQuantities({});
      setReturnRemarks("");
      const updatedDetails = await getSale(selectedOrder.sale.sale_id);
      setSelectedOrder(updatedDetails);
      await loadSales();
    } catch (error) {
      setReturnError(error.message);
    } finally {
      setSubmittingReturn(false);
    }
  }

  let cashCount = 0;
  let creditCount = 0;
  for (let i = 0; i < sales.length; i = i + 1) {
    const s = sales[i];
    if (s) {
      if (s.payment_method === "CASH") {
        cashCount = cashCount + 1;
      } else if (s.payment_method === "CREDIT") {
        creditCount = creditCount + 1;
      }
    }
  }

  const searchFilteredSales = filterSales(sales, searchQuery);
  const filteredSales = [];
  for (let i = 0; i < searchFilteredSales.length; i = i + 1) {
    const item = searchFilteredSales[i];
    if (paymentFilter !== "ALL" && item.payment_method !== paymentFilter) {
      continue;
    }
    if (statusFilter === "COMPLETED" && item.status && item.status !== "COMPLETED") {
      continue;
    }
    if (
      statusFilter === "RETURNED" &&
      item.status !== "RETURNED" &&
      item.status !== "PARTIALLY_RETURNED"
    ) {
      continue;
    }
    filteredSales.push(item);
  }
  const paginatedSales = paginateItems(filteredSales, currentPage, 25);
  const visibleSales = paginatedSales.items;

  let errorElement = <ErrorBanner message={errorBanner} className="relative z-[60] mb-4 sm:mb-5" />;

  let emptyFilterMessage = "No matching transactions found.";
  if (searchQuery.trim().length > 0) {
    emptyFilterMessage = 'No transactions matching "' + searchQuery + '".';
  }

  let emptySalesAction = null;
  if (props && typeof props.onNavigate === "function") {
    emptySalesAction = {
      label: "Go to POS",
      onClick: function goToPos() {
        props.onNavigate("pos");
      }
    };
  }

  let clearSalesFilterLabel = "Clear Filters";
  if (searchQuery.trim().length > 0 && paymentFilter === "ALL" && statusFilter === "ALL") {
    clearSalesFilterLabel = "Clear Search";
  }
  const clearSalesFilterAction = {
    label: clearSalesFilterLabel,
    variant: "secondary",
    onClick: function clearSalesFilters() {
      setSearchQuery("");
      setPaymentFilter("ALL");
      setStatusFilter("ALL");
      setCurrentPage(1);
    }
  };

  let tableBody = (
    <TableEmptyRow
      colSpan="7"
      message="No completed sales yet."
      action={emptySalesAction}
    />
  );
  let mobileSalesList = (
    <EmptyState
      message="No transactions recorded yet."
      action={emptySalesAction}
    />
  );
  if (!hasLoadedSales) {
    if (salesLoadFailed) {
      tableBody = <TableEmptyRow colSpan="7" message="Could not load transactions." />;
      mobileSalesList = <EmptyState message="Could not load transactions." />;
    } else if (showSalesSkeleton) {
      const tableRows = [];
      const mobileCards = [];
      for (let rowIndex = 0; rowIndex < 6; rowIndex++) {
        tableRows.push(
          <tr key={rowIndex}>
            <td className="px-5 py-3.5"><Skeleton className="h-4 w-20" /></td>
            <td className="px-5 py-3.5"><Skeleton className="h-4 w-32" /></td>
            <td className="px-5 py-3.5"><Skeleton className="h-6 w-16 rounded-full" /></td>
            <td className="px-5 py-3.5"><Skeleton className="h-6 w-20 rounded-full" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-20" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-20" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-8 w-28" /></td>
          </tr>
        );
        mobileCards.push(
          <div key={rowIndex} className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-2 h-3 w-32" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
            <div className="flex items-center justify-between border-t border-[#E9E9E9] pt-2.5">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-28" />
            </div>
          </div>
        );
      }
      tableBody = tableRows;
      mobileSalesList = mobileCards;
    } else {
      tableBody = null;
      mobileSalesList = null;
    }
  } else if (sales.length > 0 && visibleSales.length === 0) {
    tableBody = (
      <TableEmptyRow
        colSpan="7"
        message={emptyFilterMessage}
        action={clearSalesFilterAction}
      />
    );
  } else if (visibleSales.length > 0) {
    tableBody = visibleSales.map(function renderSaleRow(sale) {
      return (
        <tr key={sale.sale_id} className="hover:bg-[#EEEEED]/50 transition-colors">
          <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-[#171717] lg:px-5">
            #{sale.receipt_number}
          </td>
          <td className="px-3.5 py-3.5 font-mono text-xs text-[#777777] lg:px-5">
            {formatSmartDateTime(sale.created_at)}
          </td>
          <td className="px-3.5 py-3.5 lg:px-5">
            <Badge tone={getPaymentTone(sale.payment_method)}>
              {getPaymentLabel(sale.payment_method)}
            </Badge>
          </td>
          <td className="px-3.5 py-3.5 lg:px-5">
            <Badge tone={getStatusTone(sale.status)}>
              {getStatusLabel(sale.status)}
            </Badge>
          </td>
          <td className="px-3.5 py-3.5 font-mono text-sm font-bold text-[#171717] text-right lg:px-5">
            {formatPeso(sale.total_amount)}
          </td>
          <td className="hidden px-3.5 py-3.5 font-mono text-xs text-[#777777] text-right lg:table-cell lg:px-5">
            {formatPeso(sale.change_amount)}
          </td>
          <td className="px-3.5 py-3.5 text-right lg:px-5">
            <Button
              variant="secondary"
              size="sm"
              onClick={function open() {
                openOrderDetails(sale.sale_id);
              }}
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>Receipt / Return</span>
            </Button>
          </td>
        </tr>
      );
    });
  }

  if (hasLoadedSales && sales.length > 0 && visibleSales.length === 0) {
    mobileSalesList = (
      <EmptyState
        message={emptyFilterMessage}
        action={clearSalesFilterAction}
      />
    );
  } else if (hasLoadedSales && visibleSales.length > 0) {
    mobileSalesList = visibleSales.map(function renderSaleCard(sale) {
      return (
        <div
          key={sale.sale_id}
          className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono text-sm font-bold text-[#171717]">
                #{sale.receipt_number}
              </div>
              <div className="font-mono text-xs text-[#777777] mt-0.5">
                {formatSmartDateTime(sale.created_at)}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Badge tone={getPaymentTone(sale.payment_method)}>
                {getPaymentLabel(sale.payment_method)}
              </Badge>
              <Badge tone={getStatusTone(sale.status)}>
                {getStatusLabel(sale.status)}
              </Badge>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#E9E9E9] pt-2.5">
            <div>
              <div className="text-tiny text-[#777777]">Total Amount</div>
              <div className="font-mono text-base font-bold text-[#171717]">
                {formatPeso(sale.total_amount)}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={function open() {
                openOrderDetails(sale.sale_id);
              }}
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>Receipt / Return</span>
            </Button>
          </div>
        </div>
      );
    });
  }

  let modalTitle = "Order Details";
  let modalBody = null;
  if (selectedOrder) {
    modalTitle = "Receipt #" + selectedOrder.sale.receipt_number;
    let returnStatusBanner = null;
    if (returnError) {
      returnStatusBanner = (
        <ErrorBanner
          message={returnError}
          onDismiss={function dismissReturnError() {
            setReturnError("");
          }}
        />
      );
    } else if (returnMessage) {
      returnStatusBanner = (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
        >
          {returnMessage}
        </div>
      );
    }

    const orderItems = selectedOrder.items || [];
    const sale = selectedOrder.sale;

    function getTabClass(tabKey) {
      let cls =
        "flex-1 rounded-lg px-2 py-2 text-2xs sm:px-3 sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ";
      if (activeModalTab === tabKey) {
        cls = cls + "bg-[#171717] text-white font-semibold shadow-2xs";
      } else {
        cls = cls + "text-[#777777] hover:text-[#171717]";
      }
      return cls;
    }

    let estimatedRefund = 0;
    for (let i = 0; i < orderItems.length; i = i + 1) {
      const item = orderItems[i];
      const qty = Number(returnQuantities[item.sale_item_id]);
      const soldQty = Number(item.quantity);
      if (Number.isFinite(qty) && qty > 0 && Number.isFinite(soldQty) && soldQty > 0) {
        const lineRate = Number(item.subtotal) / soldQty;
        estimatedRefund = estimatedRefund + lineRate * Math.min(qty, soldQty);
      }
    }
    estimatedRefund = Math.round(estimatedRefund * 100) / 100;

    let cashierDisplay = "Staff";
    if (sale.cashier_name) {
      cashierDisplay = sale.cashier_name;
    } else if (sale.created_by) {
      cashierDisplay = sale.created_by;
    }

    let tabContent = null;
    if (activeModalTab === "details") {
      let discountSummaryRow = null;
      if (Number(sale.discount_amount) > 0) {
        discountSummaryRow = (
          <div className="flex justify-between text-xs text-[#777777]">
            <span>Order Discount</span>
            <span className="font-mono text-rose-600">-{formatPeso(sale.discount_amount)}</span>
          </div>
        );
      }

      let creditSummaryRow = null;
      if (Number(sale.credit_amount) > 0) {
        creditSummaryRow = (
          <div className="flex justify-between text-xs text-[#777777]">
            <span>Credit (Utang) Charged</span>
            <span className="font-mono font-semibold text-amber-700">
              {formatPeso(sale.credit_amount)}
            </span>
          </div>
        );
      }

      let changeSummaryRow = null;
      if (sale.payment_method === "CASH" || Number(sale.amount_paid) > 0) {
        changeSummaryRow = (
          <div className="flex justify-between text-xs text-[#777777]">
            <span>Cash Paid / Change</span>
            <span className="font-mono text-[#171717]">
              {formatPeso(sale.amount_paid)} / {formatPeso(sale.change_amount)}
            </span>
          </div>
        );
      }

      tabContent = (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-[#E9E9E9] bg-[#FAFAFA] p-3.5 text-xs sm:grid-cols-3">
            <div>
              <div className="text-2xs text-[#777777]">Status</div>
              <div className="mt-0.5">
                <Badge tone={getStatusTone(sale.status)}>{getStatusLabel(sale.status)}</Badge>
              </div>
            </div>
            <div>
              <div className="text-2xs text-[#777777]">Date & Time</div>
              <div className="mt-0.5 font-medium text-[#171717]">{formatSmartDateTime(sale.created_at)}</div>
            </div>
            <div>
              <div className="text-2xs text-[#777777]">Payment</div>
              <div className="mt-0.5">
                <Badge tone={getPaymentTone(sale.payment_method)}>{getPaymentLabel(sale.payment_method)}</Badge>
              </div>
            </div>
            <div>
              <div className="text-2xs text-[#777777]">Cashier</div>
              <div className="mt-0.5 font-medium text-[#171717]">{cashierDisplay}</div>
            </div>
            <div>
              <div className="text-2xs text-[#777777]">Line Items</div>
              <div className="mt-0.5 font-mono font-semibold text-[#171717]">
                {String(orderItems.length)} item(s)
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E9E9E9] bg-white">
            <div className="border-b border-[#E9E9E9] bg-[#FAFAFA] px-4 py-2.5 text-xs font-semibold text-[#171717]">
              Products Transacted
            </div>
            <div className="divide-y divide-[#E9E9E9]">
              {orderItems.map(function renderDetailItem(item) {
                let itemTitle = item.option_name_snapshot;
                let unitBadge = null;
                if (item.product_name) {
                  itemTitle = item.product_name;
                  if (item.option_name_snapshot) {
                    unitBadge = (
                      <span className="ml-2 rounded-md border border-[#E9E9E9] bg-[#F5F5F4] px-1.5 py-0.5 text-3xs font-medium text-[#777777]">
                        {item.option_name_snapshot}
                      </span>
                    );
                  }
                }

                let baseStockNote = null;
                if (item.base_quantity !== undefined && item.base_quantity !== null) {
                  let baseUnitText = "";
                  if (item.base_unit) {
                    baseUnitText = " " + item.base_unit;
                  }
                  baseStockNote = (
                    <span className="ml-2 text-[#777777]">
                      {"· Stock deducted: " + formatQuantity(item.base_quantity) + baseUnitText}
                    </span>
                  );
                }

                let discountNote = null;
                if (Number(item.discount_amount) > 0) {
                  discountNote = (
                    <span className="ml-2 text-rose-600">
                      (-{formatPeso(item.discount_amount)} disc)
                    </span>
                  );
                }

                return (
                  <div
                    key={item.sale_item_id}
                    className="flex items-center justify-between gap-4 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center">
                        <span className="font-semibold text-[#171717]">{itemTitle}</span>
                        {unitBadge}
                      </div>
                      <div className="mt-0.5 font-mono text-tiny text-[#777777]">
                        {formatQuantity(item.quantity)} × {formatPeso(item.unit_price)}
                        {baseStockNote}
                        {discountNote}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-sm font-semibold text-[#171717]">
                      {formatPeso(item.subtotal)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#E9E9E9] bg-[#FAFAFA] p-4 space-y-2">
            <div className="flex justify-between text-xs text-[#777777]">
              <span>Subtotal</span>
              <span className="font-mono text-[#171717]">{formatPeso(sale.subtotal_amount)}</span>
            </div>
            {discountSummaryRow}
            <div className="flex justify-between border-t border-[#E9E9E9] pt-2 text-sm font-bold text-[#171717]">
              <span>Total</span>
              <span className="font-mono">{formatPeso(sale.total_amount)}</span>
            </div>
            {creditSummaryRow}
            {changeSummaryRow}
          </div>
        </div>
      );
    } else if (activeModalTab === "receipt") {
      tabContent = <ReceiptView sale={sale} items={orderItems} />;
    } else {
      tabContent = (
        <form onSubmit={handleProcessReturn} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#171717]">
              <RotateCcw className="h-4 w-4 text-[#171717]" />
              <span>Select items to return</span>
            </div>
            <span className="font-mono text-xs text-[#777777]">
              {String(orderItems.length) + " item(s)"}
            </span>
          </div>

          {returnStatusBanner}

          <div className="space-y-2.5">
            {orderItems.map(function renderItemReturn(item) {
              let value = returnQuantities[item.sale_item_id];
              if (value === undefined) {
                value = "";
              }
              const currentQty = Number(value) || 0;
              const maxQty = Number(item.quantity) || 0;
              const isMaxSelected = maxQty > 0 && Math.abs(currentQty - maxQty) < 0.0001;
              let allButtonLabel = "All";
              if (isMaxSelected) {
                allButtonLabel = "Clear";
              }

              let returnTitle = item.option_name_snapshot;
              let returnOptionNote = "";
              if (item.product_name) {
                returnTitle = item.product_name;
                if (item.option_name_snapshot) {
                  returnOptionNote = item.option_name_snapshot + " · ";
                }
              }

              return (
                <div
                  key={item.sale_item_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E9E9E9] bg-white p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-xs text-[#171717]">
                      {returnTitle}
                    </div>
                    <div className="mt-0.5 font-mono text-tiny text-[#777777]">
                      {returnOptionNote}Sold: {formatQuantity(item.quantity)} · {formatPeso(item.subtotal)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={"Decrease return quantity for " + item.option_name_snapshot}
                      onClick={function stepDown() {
                        const next = Math.max(0, currentQty - 1);
                        if (next <= 0) {
                          updateReturnQty(item.sale_item_id, "");
                        } else {
                          updateReturnQty(item.sale_item_id, String(next));
                        }
                      }}
                      disabled={currentQty <= 0}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-sm font-semibold text-[#171717] hover:bg-[#EEEEED] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      step="0.0001"
                      min="0"
                      max={item.quantity}
                      value={value}
                      aria-label={"Return quantity for " + item.option_name_snapshot}
                      onChange={function onChange(event) {
                        updateReturnQty(item.sale_item_id, event.target.value);
                      }}
                      placeholder="0"
                      className="h-8 w-16 rounded-lg border border-[#E9E9E9] bg-white px-2 text-center font-mono text-xs text-[#171717] focus:border-[#171717] focus:outline-none focus:ring-2 focus:ring-[#171717]/10"
                    />
                    <button
                      type="button"
                      aria-label={"Increase return quantity for " + item.option_name_snapshot}
                      onClick={function stepUp() {
                        const next = Math.min(maxQty, currentQty + 1);
                        updateReturnQty(item.sale_item_id, String(next));
                      }}
                      disabled={currentQty >= maxQty}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E9E9E9] bg-white text-sm font-semibold text-[#171717] hover:bg-[#EEEEED] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={function toggleAll() {
                        if (isMaxSelected) {
                          updateReturnQty(item.sale_item_id, "");
                        } else {
                          updateReturnQty(item.sale_item_id, String(maxQty));
                        }
                      }}
                      className="h-8 rounded-lg border border-[#E9E9E9] bg-[#F5F5F4] px-2.5 text-2xs font-semibold text-[#171717] hover:bg-[#EEEEED] cursor-pointer"
                    >
                      {allButtonLabel}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E9E9E9] bg-[#FAFAFA] px-4 py-3 text-xs">
            <span className="font-medium text-[#777777]">Estimated Refund</span>
            <span className="font-mono text-sm font-bold text-[#171717]">
              {formatPeso(estimatedRefund)}
            </span>
          </div>

          <Input
            label="Reason / Remarks"
            value={returnRemarks}
            onChange={function onChange(event) {
              setReturnRemarks(event.target.value);
            }}
            placeholder="e.g. Damaged pack"
            required={true}
          />

          <Button
            type="submit"
            variant="danger"
            loading={submittingReturn}
            disabled={submittingReturn || estimatedRefund <= 0 || returnRemarks.trim().length === 0}
            className="w-full"
          >
            Process Return
          </Button>
        </form>
      );
    }

    modalBody = (
      <div className="space-y-5">
        <div
          role="tablist"
          aria-label="Transaction sections"
          className="flex items-center gap-1 rounded-xl border border-[#E9E9E9] bg-[#F5F5F4] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeModalTab === "details"}
            onClick={function showDetailsTab() {
              setActiveModalTab("details");
            }}
            className={getTabClass("details")}
          >
            {"Order Details (" + String(orderItems.length) + ")"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeModalTab === "receipt"}
            onClick={function showReceiptTab() {
              setActiveModalTab("receipt");
            }}
            className={getTabClass("receipt")}
          >
            Receipt
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeModalTab === "return"}
            onClick={function showReturnTab() {
              setActiveModalTab("return");
            }}
            className={getTabClass("return")}
          >
            Return Items
          </button>
        </div>

        {tabContent}
      </div>
    );
  }

  return (
    <PageLayout scroll="mobile">
      <PageHeader
        title="Transactions"
        subtitle={getPageDescription("transactions")}
        stackOnMobile={true}
      />

      {/* Search & Payment Method Filter Toolbar */}
      <FilterToolbar
        search={
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <SearchInput
              value={searchQuery}
              onChange={function onSearchChange(val) {
                setSearchQuery(val);
                setCurrentPage(1);
              }}
              placeholder="Search receipt #..."
              className="w-full sm:w-auto sm:flex-1 sm:min-w-48"
            />
            <Select
              size="sm"
              ariaLabel="Filter by transaction status"
              value={statusFilter}
              onChange={function onStatusChange(event) {
                setStatusFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-40"
            >
              <option value="ALL">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="RETURNED">Returned / Partial</option>
            </Select>
          </div>
        }
      >
        <FilterPill
          label="All"
          count={sales.length}
          active={paymentFilter === "ALL"}
          onClick={function selectAll() {
            setPaymentFilter("ALL");
            setCurrentPage(1);
          }}
        />
        <FilterPill
          label="Cash"
          count={cashCount}
          active={paymentFilter === "CASH"}
          onClick={function selectCash() {
            setPaymentFilter("CASH");
            setCurrentPage(1);
          }}
        />
        <FilterPill
          label="Utang"
          count={creditCount}
          active={paymentFilter === "CREDIT"}
          onClick={function selectCredit() {
            setPaymentFilter("CREDIT");
            setCurrentPage(1);
          }}
        />
      </FilterToolbar>

      {errorElement}

      {showSalesSkeleton && <span role="status" aria-label="Loading transaction list" className="sr-only">Loading transactions</span>}

      {/* Mobile Card List (< md) */}
      <div className="space-y-3 md:hidden" aria-busy={!hasLoadedSales && !salesLoadFailed}>
        {mobileSalesList}
        <Pagination
          totalItems={filteredSales.length}
          pageSize={25}
          currentPage={paginatedSales.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="transactions"
        />
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:flex md:flex-col flex-1 overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white" aria-busy={!hasLoadedSales && !salesLoadFailed}>
        <div className="flex-1 overflow-auto">
          <DataTable
            stickyHead={true}
            headRow={
              <tr>
                <th className="px-3.5 py-3 lg:px-5">Receipt</th>
                <th className="px-3.5 py-3 lg:px-5">Date</th>
                <th className="px-3.5 py-3 lg:px-5">Payment</th>
                <th className="px-3.5 py-3 lg:px-5">Status</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Total</th>
                <th className="hidden px-3.5 py-3 text-right lg:table-cell lg:px-5">Change</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Action</th>
              </tr>
            }
          >
            {tableBody}
          </DataTable>
        </div>
        <Pagination
          totalItems={filteredSales.length}
          pageSize={25}
          currentPage={paginatedSales.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="transactions"
        />
      </div>

      <Modal
        open={selectedOrder !== null}
        onClose={function close() {
          setSelectedOrder(null);
        }}
        title={modalTitle}
        size="xl"
      >
        {modalBody}
      </Modal>
    </PageLayout>
  );
}
