import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart2,
  Calendar,
  Download,
  Package,
  Printer,
  TrendingUp
} from "lucide-react";
import {
  getCategorySalesReport,
  getDailyReport,
  getReportsSummary,
  getStockMovementsReport,
  getTopProducts,
  getTransactionsReport
} from "../api.js";
import { formatPeso, formatQuantity, formatQuantityWithUnit, formatSmartDate, formatSmartDateTime, getManilaIsoDateOffset } from "../format.js";
import { exportToCsv, triggerPrintReport } from "../export.js";
import { getPageDescription } from "../navigation.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { DataTable } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FormActions } from "../components/FormActions.jsx";
import { Input } from "../components/Input.jsx";
import { Modal } from "../components/Modal.jsx";
import { ProductThumb } from "../components/ProductThumb.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination, paginateItems } from "../components/Pagination.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { Select } from "../components/Select.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { TableEmptyRow } from "../components/TableEmptyRow.jsx";
import { MultiTrendBarChart } from "../components/TrendBarChart.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

function getMovementTypeLabel(type) {
  if (type === "STOCK_IN") {
    return "Stock In";
  }
  if (type === "SALE") {
    return "Sale";
  }
  if (type === "RETURN") {
    return "Return";
  }
  if (type === "ADJUSTMENT") {
    return "Adjustment";
  }
  if (type === "DAMAGED") {
    return "Damaged";
  }
  if (type === "EXPIRED") {
    return "Expired";
  }
  return type || "Other";
}

function getPaymentMethodLabel(method) {
  if (method === "CASH") {
    return "Cash";
  }
  if (method === "CREDIT") {
    return "Utang";
  }
  return method || "Other";
}

const TABS = [
  { id: "SALES", label: "Sales Report" },
  { id: "PRODUCTS", label: "Product Sales" },
  { id: "CATEGORIES", label: "Category Sales" },
  { id: "PROFIT", label: "Profit & COGS" },
  { id: "INVENTORY", label: "Inventory Health" },
  { id: "MOVEMENTS", label: "Stock Movement" },
  { id: "TRANSACTIONS", label: "Transactions" }
];

function ReportsSkeleton(props) {
  let statCount = 0;
  let showChart = false;
  let showTable = true;
  if (props.activeTab === "SALES") {
    statCount = 4;
    showChart = true;
  } else if (props.activeTab === "PROFIT") {
    statCount = 3;
    showChart = true;
    showTable = false;
  } else if (props.activeTab === "INVENTORY") {
    statCount = 4;
    showTable = false;
  }

  const statCards = [];
  for (let index = 0; index < statCount; index++) {
    statCards.push(
      <div key={index} className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-7 w-32" />
        <Skeleton className="mt-3 h-3 w-40 max-w-full" />
      </div>
    );
  }

  const rows = [];
  for (let index = 0; index < 6; index++) {
    rows.push(
      <div key={index} className="flex items-center gap-4 border-b border-[#E9E9E9] px-5 py-3.5">
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-4 w-1/5" />
        <Skeleton className="ml-auto h-4 w-20" />
        <Skeleton className="h-4 w-16" />
      </div>
    );
  }

  return (
    <div role="status" aria-label="Loading reports" className="space-y-4">
      {statCards.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {statCards}
        </div>
      )}
      {showChart && (
        <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-2 h-3 w-56 max-w-full" />
          <Skeleton className="mt-5 h-64 w-full rounded-xl" />
        </div>
      )}
      {showTable && <div className="rounded-2xl border border-[#E9E9E9] bg-white py-2">{rows}</div>}
    </div>
  );
}

export function ReportsPage(props) {
  const [activeTab, setActiveTab] = useState("SALES");
  const [range, setRange] = useState(function initRange() {
    const today = getManilaIsoDateOffset(0);
    return { fromDate: today, toDate: today };
  });
  const { fromDate, toDate } = range;
  const [activePreset, setActivePreset] = useState("TODAY");

  // Custom Range Modal state
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(fromDate);
  const [draftTo, setDraftTo] = useState(toDate);
  const [customRangeError, setCustomRangeError] = useState("");

  // Filter, Search & Pagination states
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [report, setReport] = useState(null);
  const hasCurrentReport = Boolean(report && report.range === range);
  const reportsAreLoading = !hasCurrentReport;
  const showReportsSkeleton =
    useDelayedSkeleton(reportsAreLoading) && reportsAreLoading;

  useEffect(
    function fetchOnDateChange() {
      let isCancelled = false;

      async function loadReports() {
        const { fromDate: start, toDate: end } = range;
        try {
          const results = await Promise.all([
            getReportsSummary(start, end),
            getDailyReport(start, end),
            getTopProducts(start, end, 50),
            getCategorySalesReport(start, end),
            getStockMovementsReport(start, end),
            getTransactionsReport(start, end)
          ]);
          if (!isCancelled) {
            setReport({ range: range, results: results });
          }
        } catch (error) {
          if (!isCancelled) {
            setReport({ range: range, error: error.message || "Could not load reports." });
          }
        }
      }

      loadReports();
      return function cleanup() {
        isCancelled = true;
      };
    },
    [range]
  );

  let results = [];
  let errorBanner = "";
  if (hasCurrentReport) {
    results = report.results || [];
    errorBanner = report.error || "";
  }
  const reportReady = hasCurrentReport && !errorBanner;
  const summary = results[0];
  const dailyRows = results[1] || [];
  const topProducts = results[2] || [];
  const categorySales = results[3] || [];
  const stockMovements = results[4] || [];
  const transactions = results[5] || [];

  function selectRange(start, end) {
    if (start !== fromDate || end !== toDate || errorBanner) {
      setRange({ fromDate: start, toDate: end });
      setCurrentPage(1);
    }
  }

  function selectPreset(presetKey) {
    setActivePreset(presetKey);
    const end = getManilaIsoDateOffset(0);
    let start = end;

    if (presetKey === "TODAY") {
      start = end;
    } else if (presetKey === "WEEK") {
      start = getManilaIsoDateOffset(-6);
    } else if (presetKey === "MONTH") {
      start = getManilaIsoDateOffset(-29);
    }
    selectRange(start, end);
  }

  // Export handlers
  function handleExportCsv() {
    if (!reportReady) {
      return;
    }
    let filenameDate = fromDate;
    if (fromDate !== toDate) {
      filenameDate = fromDate + "_to_" + toDate;
    }

    if (activeTab === "SALES" || activeTab === "PROFIT") {
      exportToCsv("sales_profit_report_" + filenameDate, [
        { key: "date", label: "Date" },
        { key: "sale_count", label: "Orders" },
        { key: "gross_sales", label: "Gross Sales (PHP)" },
        { key: "profit", label: "Profit (PHP)" }
      ], dailyRows);
    } else if (activeTab === "PRODUCTS") {
      exportToCsv("product_sales_report_" + filenameDate, [
        { key: "product_name", label: "Product" },
        { key: "base_unit", label: "Unit" },
        { key: "quantity_sold", label: "Qty Sold" },
        { key: "revenue", label: "Revenue (PHP)" },
        { key: "profit", label: "Profit (PHP)" }
      ], topProducts);
    } else if (activeTab === "CATEGORIES") {
      exportToCsv("category_sales_report_" + filenameDate, [
        { key: "category_name", label: "Category" },
        { key: "quantity_sold", label: "Qty Sold" },
        { key: "revenue", label: "Revenue (PHP)" },
        { key: "profit", label: "Profit (PHP)" }
      ], categorySales);
    } else if (activeTab === "INVENTORY") {
      let activeProductCountVal = 0;
      let lowStockCountVal = 0;
      let outOfStockCountVal = 0;
      let valuationVal = 0;
      if (summary) {
        activeProductCountVal = summary.active_product_count;
        lowStockCountVal = summary.low_stock_count;
        outOfStockCountVal = summary.out_of_stock_count;
        valuationVal = summary.inventory_valuation;
      }
      exportToCsv("inventory_valuation_" + filenameDate, [
        { key: "metric", label: "Metric" },
        { key: "value", label: "Value" }
      ], [
        { metric: "Active Products", value: activeProductCountVal },
        { metric: "Low Stock Items", value: lowStockCountVal },
        { metric: "Out of Stock Items", value: outOfStockCountVal },
        { metric: "Inventory Valuation", value: valuationVal }
      ]);
    } else if (activeTab === "MOVEMENTS") {
      exportToCsv("stock_movements_" + filenameDate, [
        { key: "created_at", label: "Date" },
        { key: "product_name", label: "Product" },
        { key: "transaction_type", label: "Type" },
        { key: "quantity", label: "Quantity" },
        { key: "unit_cost", label: "Unit Cost" },
        { key: "reference_number", label: "Reference" },
        { key: "remarks", label: "Remarks" },
        { key: "created_by", label: "User" }
      ], stockMovements);
    } else if (activeTab === "TRANSACTIONS") {
      exportToCsv("transactions_report_" + filenameDate, [
        { key: "created_at", label: "Date" },
        { key: "receipt_number", label: "Receipt #" },
        { key: "payment_method", label: "Payment Method" },
        { key: "subtotal_amount", label: "Subtotal" },
        { key: "discount_amount", label: "Discount" },
        { key: "total_amount", label: "Total Amount" },
        { key: "status", label: "Status" },
        { key: "created_by", label: "Cashier" }
      ], transactions);
    }
  }

  // Summary Card Metrics
  let grossSales = "₱0.00";
  let netSales = "₱0.00";
  let netProfit = "₱0.00";
  let cogs = "₱0.00";
  let totalDiscounts = "₱0.00";
  let totalRefunds = "₱0.00";
  let totalOrders = "0";
  let inventoryValue = "₱0.00";
  let lowStockCount = "0";
  let outOfStockCount = "0";
  let activeProductCount = "0";
  let grossSalesValue = 0;
  let netSalesValue = 0;
  let netProfitValue = 0;
  let cogsValue = 0;
  let totalDiscountsValue = 0;
  let totalRefundsValue = 0;
  let inventoryValueAmount = 0;
  let lowStockCountValue = 0;
  let outOfStockCountValue = 0;
  let activeProductCountValue = 0;

  if (summary) {
    grossSalesValue = summary.gross_sales;
    netSalesValue = summary.net_sales || summary.gross_sales - summary.total_refunds;
    netProfitValue = summary.net_profit;
    cogsValue = summary.cogs;
    totalDiscountsValue = summary.total_discount;
    totalRefundsValue = summary.total_refunds;
    inventoryValueAmount = summary.inventory_valuation;
    lowStockCountValue = summary.low_stock_count;
    outOfStockCountValue = summary.out_of_stock_count || 0;
    activeProductCountValue = summary.active_product_count || 0;
    grossSales = formatPeso(summary.gross_sales);
    netSales = formatPeso(netSalesValue);
    netProfit = formatPeso(summary.net_profit);
    cogs = formatPeso(summary.cogs);
    totalDiscounts = formatPeso(summary.total_discount);
    totalRefunds = formatPeso(summary.total_refunds);
    totalOrders = String(summary.sale_count);
    inventoryValue = formatPeso(summary.inventory_valuation);
    lowStockCount = String(summary.low_stock_count);
    outOfStockCount = String(summary.out_of_stock_count || 0);
    activeProductCount = String(summary.active_product_count || 0);
  }

  // Chart Data
  const trendChartData = (dailyRows || [])
    .slice()
    .reverse()
    .map(function (row) {
      let shortLabel = "";
      if (row.date) {
        shortLabel = row.date.slice(5);
      }
      return {
        label: formatSmartDate(row.date),
        shortLabel: shortLabel,
        sales: row.gross_sales,
        profit: row.profit
      };
    });

  function getPresetButtonClass(presetKey) {
    let basePresetClass = "rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ";
    if (presetKey === "CUSTOM") {
      basePresetClass = "flex items-center gap-1.5 " + basePresetClass;
    }
    if (activePreset === presetKey) {
      return basePresetClass + "bg-[#171717] text-white";
    }
    return basePresetClass + "text-[#777777] hover:text-[#171717] hover:bg-[#EEEEED]";
  }

  let customPresetLabel = "Custom";
  if (activePreset === "CUSTOM") {
    customPresetLabel = formatSmartDate(fromDate) + " – " + formatSmartDate(toDate);
  }

  function getTabButtonClass(tabId) {
    if (activeTab === tabId) {
      return "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold bg-[#171717] text-white cursor-pointer transition-colors";
    }
    return "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#777777] hover:text-[#171717] hover:bg-[#EEEEED] cursor-pointer transition-colors";
  }

  let expandDateRangeAction = null;
  if (activePreset !== "MONTH") {
    expandDateRangeAction = {
      label: "Expand to 30 Days",
      variant: "secondary",
      onClick: function expandToMonth() {
        selectPreset("MONTH");
      }
    };
  }

  let goToPosAction = null;
  if (props && typeof props.onNavigate === "function") {
    goToPosAction = {
      label: "Go to POS",
      onClick: function goToPos() {
        props.onNavigate("pos");
      }
    };
  }

  let dateEmptyPrimaryAction = goToPosAction;
  let dateEmptySecondaryAction = null;
  if (expandDateRangeAction) {
    dateEmptyPrimaryAction = expandDateRangeAction;
    dateEmptySecondaryAction = goToPosAction;
  }

  let activeTabContent = null;

  if (activeTab === "SALES") {
    const paginatedDaily = paginateItems(dailyRows, currentPage, 25);
    const visibleDailyRows = paginatedDaily.items;
    let dailyRowsContent = null;
    let dailyMobileContent = null;
    if (visibleDailyRows.length === 0) {
      dailyRowsContent = (
        <TableEmptyRow
          colSpan="4"
          message="No sales in this date range."
          action={dateEmptyPrimaryAction}
          secondaryAction={dateEmptySecondaryAction}
        />
      );
      dailyMobileContent = (
        <EmptyState
          message="No sales in this date range."
          action={dateEmptyPrimaryAction}
          secondaryAction={dateEmptySecondaryAction}
        />
      );
    } else {
      dailyRowsContent = visibleDailyRows.map(function (row) {
        return (
          <tr key={row.date} className="hover:bg-[#EEEEED]/40 transition-colors">
            <td className="px-3.5 py-3.5 font-mono text-sm font-medium text-[#171717] lg:px-5">{formatSmartDate(row.date)}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:px-5">{row.sale_count}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-[#171717] text-right lg:px-5">{formatPeso(row.gross_sales)}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-emerald-700 text-right lg:px-5">{formatPeso(row.profit)}</td>
          </tr>
        );
      });
      dailyMobileContent = visibleDailyRows.map(function renderDailyCard(row) {
        return (
          <div key={row.date} className="px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-[#171717]">{formatSmartDate(row.date)}</span>
              <span className="font-mono text-xs text-[#777777]">{String(row.sale_count) + " orders"}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="text-2xs text-[#777777]">Gross Sales</div>
                <div className="font-mono font-semibold text-[#171717]">{formatPeso(row.gross_sales)}</div>
              </div>
              <div className="text-right">
                <div className="text-2xs text-[#777777]">Profit</div>
                <div className="font-mono font-semibold text-emerald-700">{formatPeso(row.profit)}</div>
              </div>
            </div>
          </div>
        );
      });
    }

    activeTabContent = (
      <div className="flex flex-col gap-4 sm:gap-5">
        <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Gross Sales" value={grossSales} countUpValue={grossSalesValue} formatCountUp={formatPeso} meta={totalOrders + " orders"} icon={Banknote} />
          <StatCard label="Discounts" value={totalDiscounts} countUpValue={totalDiscountsValue} formatCountUp={formatPeso} meta="Total markdown" icon={ArrowDownRight} />
          <StatCard label="Refunds / Returns" value={totalRefunds} countUpValue={totalRefundsValue} formatCountUp={formatPeso} meta="Processed refunds" icon={ArrowUpRight} />
          <StatCard label="Net Sales" value={netSales} countUpValue={netSalesValue} formatCountUp={formatPeso} meta="Gross - Discounts & Refunds" icon={TrendingUp} />
        </div>

        <section className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <div className="mb-2">
            <h3 className="text-base font-semibold text-[#171717]">Sales & Profit Trend</h3>
            <p className="text-xs text-[#777777]">Comparing daily gross sales against gross profit</p>
          </div>
          <MultiTrendBarChart data={trendChartData} />
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
          <div className="border-b border-[#E9E9E9] px-4 py-3.5 text-sm font-semibold text-[#171717] sm:px-5">
            Daily Sales Breakdown
          </div>
          <div className="divide-y divide-[#E9E9E9] md:hidden">
            {dailyMobileContent}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <DataTable
              headRow={
                <tr>
                  <th className="px-3.5 py-3 lg:px-5">Date</th>
                  <th className="px-3.5 py-3 text-right lg:px-5">Orders</th>
                  <th className="px-3.5 py-3 text-right lg:px-5">Gross Sales</th>
                  <th className="px-3.5 py-3 text-right lg:px-5">Profit</th>
                </tr>
              }
            >
              {dailyRowsContent}
            </DataTable>
          </div>
          <Pagination
            totalItems={dailyRows.length}
            pageSize={25}
            currentPage={paginatedDaily.currentPage}
            onPageChange={setCurrentPage}
            itemLabel="days"
          />
        </section>
      </div>
    );
  } else if (activeTab === "PRODUCTS") {
    const filteredTopProducts = topProducts.filter(function (p) {
      return p.product_name.toLowerCase().includes(searchTerm.toLowerCase());
    });
    const paginatedTopProducts = paginateItems(filteredTopProducts, currentPage, 25);
    const visibleTopProducts = paginatedTopProducts.items;

    let productRowsContent = null;
    let productMobileContent = null;
    if (visibleTopProducts.length === 0) {
      let productEmptyMsg = "No product sales in this date range.";
      let productEmptyAction = expandDateRangeAction;
      if (searchTerm.trim().length > 0) {
        productEmptyMsg = 'No product sales matching "' + searchTerm.trim() + '".';
        productEmptyAction = {
          label: "Clear Search",
          variant: "secondary",
          onClick: function clearProductSearch() {
            setSearchTerm("");
            setCurrentPage(1);
          }
        };
      }
      productRowsContent = (
        <TableEmptyRow
          colSpan="4"
          message={productEmptyMsg}
          action={productEmptyAction}
        />
      );
      productMobileContent = (
        <EmptyState
          message={productEmptyMsg}
          action={productEmptyAction}
        />
      );
    } else {
      productRowsContent = visibleTopProducts.map(function (item) {
        return (
          <tr key={item.product_id} className="hover:bg-[#EEEEED]/40 transition-colors">
            <td className="px-3.5 py-3.5 text-sm font-medium text-[#171717] lg:px-5">
              <div className="flex items-center gap-3">
                <ProductThumb imageUrl={item.image_url} name={item.product_name} size="sm" bg="white" />
                <span className="truncate">{item.product_name}</span>
              </div>
            </td>
            <td className="px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:px-5">
              {formatQuantityWithUnit(item.quantity_sold, item.base_unit)}
            </td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-[#171717] text-right lg:px-5">
              {formatPeso(item.revenue)}
            </td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-emerald-700 text-right lg:px-5">
              {formatPeso(item.profit)}
            </td>
          </tr>
        );
      });
      productMobileContent = visibleTopProducts.map(function renderProductMobileCard(item) {
        return (
          <div key={item.product_id} className="px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <ProductThumb imageUrl={item.image_url} name={item.product_name} size="sm" bg="white" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-[#171717]">{item.product_name}</div>
                <div className="font-mono text-xs text-[#777777]">
                  {formatQuantityWithUnit(item.quantity_sold, item.base_unit)} sold
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs">
              <div>
                <div className="text-2xs text-[#777777]">Revenue</div>
                <div className="font-mono font-semibold text-[#171717]">{formatPeso(item.revenue)}</div>
              </div>
              <div className="text-right">
                <div className="text-2xs text-[#777777]">Gross Profit</div>
                <div className="font-mono font-semibold text-emerald-700">{formatPeso(item.profit)}</div>
              </div>
            </div>
          </div>
        );
      });
    }

    activeTabContent = (
      <section className="overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
        <div className="flex flex-wrap items-center justify-between border-b border-[#E9E9E9] px-4 py-3.5 gap-2.5 sm:px-5">
          <div className="text-sm font-semibold text-[#171717]">Product Performance</div>
          <SearchInput
            size="sm"
            placeholder="Search products..."
            value={searchTerm}
            onChange={function onSearchProducts(val) {
              setSearchTerm(val);
              setCurrentPage(1);
            }}
            className="w-full sm:w-60"
          />
        </div>
        <div className="divide-y divide-[#E9E9E9] md:hidden">
          {productMobileContent}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <DataTable
            headRow={
              <tr>
                <th className="px-3.5 py-3 lg:px-5">Product Name</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Quantity Sold</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Revenue</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Gross Profit</th>
              </tr>
            }
          >
            {productRowsContent}
          </DataTable>
        </div>
        <Pagination
          totalItems={filteredTopProducts.length}
          pageSize={25}
          currentPage={paginatedTopProducts.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="products"
        />
      </section>
    );
  } else if (activeTab === "CATEGORIES") {
    let categorySalesContent = null;
    let categoryMobileContent = null;
    if (categorySales.length === 0) {
      categorySalesContent = (
        <TableEmptyRow
          colSpan="4"
          message="No category sales in this date range."
          action={dateEmptyPrimaryAction}
        />
      );
      categoryMobileContent = (
        <EmptyState
          message="No category sales in this date range."
          action={dateEmptyPrimaryAction}
        />
      );
    } else {
      categorySalesContent = categorySales.map(function (cat) {
        return (
          <tr key={cat.category_id} className="hover:bg-[#EEEEED]/40 transition-colors">
            <td className="px-3.5 py-3.5 text-sm font-medium text-[#171717] lg:px-5">{cat.category_name}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:px-5">{formatQuantity(cat.quantity_sold)}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-[#171717] text-right lg:px-5">{formatPeso(cat.revenue)}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-emerald-700 text-right lg:px-5">{formatPeso(cat.profit)}</td>
          </tr>
        );
      });
      categoryMobileContent = categorySales.map(function renderCatMobile(cat) {
        return (
          <div key={cat.category_id} className="px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold text-[#171717]">{cat.category_name}</span>
              <span className="font-mono text-xs text-[#777777]">{formatQuantity(cat.quantity_sold)} sold</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <div>
                <div className="text-2xs text-[#777777]">Revenue</div>
                <div className="font-mono font-semibold text-[#171717]">{formatPeso(cat.revenue)}</div>
              </div>
              <div className="text-right">
                <div className="text-2xs text-[#777777]">Profit</div>
                <div className="font-mono font-semibold text-emerald-700">{formatPeso(cat.profit)}</div>
              </div>
            </div>
          </div>
        );
      });
    }

    activeTabContent = (
      <section className="overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
        <div className="border-b border-[#E9E9E9] px-4 py-3.5 text-sm font-semibold text-[#171717] sm:px-5">
          Sales by Category
        </div>
        <div className="divide-y divide-[#E9E9E9] md:hidden">
          {categoryMobileContent}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <DataTable
            headRow={
              <tr>
                <th className="px-3.5 py-3 lg:px-5">Category</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Total Quantity Sold</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Revenue</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Profit</th>
              </tr>
            }
          >
            {categorySalesContent}
          </DataTable>
        </div>
      </section>
    );
  } else if (activeTab === "PROFIT") {
    activeTabContent = (
      <div className="flex flex-col gap-4 sm:gap-5">
        <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-3">
          <StatCard label="Gross Sales" value={grossSales} countUpValue={grossSalesValue} formatCountUp={formatPeso} meta="Total sales revenue" icon={Banknote} />
          <StatCard label="Cost of Goods Sold (COGS)" value={cogs} countUpValue={cogsValue} formatCountUp={formatPeso} meta="Cost of sold inventory" icon={Package} />
          <StatCard label="Net Profit" value={netProfit} countUpValue={netProfitValue} formatCountUp={formatPeso} meta="Sales - COGS - Refunds" icon={TrendingUp} />
        </div>

        <section className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <div className="mb-2">
            <h3 className="text-base font-semibold text-[#171717]">Profit Trend Analysis</h3>
            <p className="text-xs text-[#777777]">Revenue vs Profit generation across selected range</p>
          </div>
          <MultiTrendBarChart data={trendChartData} />
        </section>
      </div>
    );
  } else if (activeTab === "INVENTORY") {
    activeTabContent = (
      <div className="flex flex-col gap-4 sm:gap-5">
        <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Inventory Valuation" value={inventoryValue} countUpValue={inventoryValueAmount} formatCountUp={formatPeso} meta="Current stock × cost price" icon={Package} />
          <StatCard label="Active Products" value={activeProductCount} countUpValue={activeProductCountValue} formatCountUp={formatQuantity} meta="Catalog products" icon={BarChart2} />
          <StatCard label="Low Stock Items" value={lowStockCount} countUpValue={lowStockCountValue} formatCountUp={formatQuantity} meta="Below reorder level" icon={ArrowDownRight} />
          <StatCard label="Out of Stock" value={outOfStockCount} countUpValue={outOfStockCountValue} formatCountUp={formatQuantity} meta="0 stock remaining" icon={ArrowUpRight} />
        </div>
        {typeof props.onNavigate === "function" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <div>
              <div className="text-sm font-semibold text-[#171717]">Need to restock low or out-of-stock products?</div>
              <div className="mt-0.5 text-xs text-[#777777]">
                Filter by stock status and record new deliveries directly in Inventory.
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={function openInventory() {
                props.onNavigate("inventory");
              }}
            >
              View Low Stock in Inventory
            </Button>
          </div>
        )}
      </div>
    );
  } else if (activeTab === "MOVEMENTS") {
    const filteredMovements = stockMovements.filter(function (m) {
      const matchType = filterType === "ALL" || m.transaction_type === filterType;
      const matchSearch =
        searchTerm.length === 0 ||
        m.product_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.remarks && m.remarks.toLowerCase().includes(searchTerm.toLowerCase()));
      return matchType && matchSearch;
    });
    const paginatedMovements = paginateItems(filteredMovements, currentPage, 25);
    const visibleMovements = paginatedMovements.items;

    let movementsRowsContent = null;
    let movementsMobileContent = null;
    if (visibleMovements.length === 0) {
      const hasMovementFilters = filterType !== "ALL" || searchTerm.trim().length > 0;
      let movementEmptyMsg = "No stock movements in this date range.";
      let movementEmptyAction = expandDateRangeAction;
      if (hasMovementFilters) {
        movementEmptyMsg = "No stock movements match the current filters.";
        movementEmptyAction = {
          label: "Clear Filters",
          variant: "secondary",
          onClick: function clearMovementFilters() {
            setFilterType("ALL");
            setSearchTerm("");
            setCurrentPage(1);
          }
        };
      }
      movementsRowsContent = (
        <TableEmptyRow
          colSpan="6"
          message={movementEmptyMsg}
          action={movementEmptyAction}
        />
      );
      movementsMobileContent = (
        <EmptyState
          message={movementEmptyMsg}
          action={movementEmptyAction}
        />
      );
    } else {
      movementsRowsContent = visibleMovements.map(function (tx) {
        let badgeTone = "amber";
        if (tx.transaction_type === "STOCK_IN") {
          badgeTone = "green";
        } else if (tx.transaction_type === "SALE") {
          badgeTone = "blue";
        } else if (tx.transaction_type === "DAMAGED" || tx.transaction_type === "EXPIRED") {
          badgeTone = "red";
        }

        let quantityClass = "px-3.5 py-3.5 font-mono text-sm font-semibold text-right text-[#171717] lg:px-5";
        let quantityPrefix = "";
        if (Number(tx.quantity) > 0) {
          quantityClass = "px-3.5 py-3.5 font-mono text-sm font-semibold text-right text-emerald-700 lg:px-5";
          quantityPrefix = "+";
        }

        let supplierPrefix = null;
        if (tx.supplier_name) {
          supplierPrefix = <span className="font-medium text-[#171717]">{tx.supplier_name} - </span>;
        }

        let remarksDisplay = "—";
        if (tx.remarks) {
          remarksDisplay = tx.remarks;
        } else if (tx.reference_number) {
          remarksDisplay = tx.reference_number;
        }

        return (
          <tr key={tx.transaction_id} className="hover:bg-[#EEEEED]/40 transition-colors">
            <td className="px-3.5 py-3.5 font-mono text-xs text-[#777777] lg:px-5">{formatSmartDateTime(tx.created_at)}</td>
            <td className="px-3.5 py-3.5 text-sm font-medium text-[#171717] lg:px-5">{tx.product_name}</td>
            <td className="px-3.5 py-3.5 lg:px-5">
              <Badge tone={badgeTone}>
                {getMovementTypeLabel(tx.transaction_type)}
              </Badge>
            </td>
            <td className={quantityClass}>
              {quantityPrefix}{formatQuantityWithUnit(tx.quantity, tx.base_unit)}
            </td>
            <td className="px-3.5 py-3.5 text-xs text-[#777777] lg:px-5">
              {supplierPrefix}
              {remarksDisplay}
            </td>
            <td className="px-3.5 py-3.5 font-mono text-xs text-[#777777] lg:px-5">{tx.created_by}</td>
          </tr>
        );
      });
      movementsMobileContent = visibleMovements.map(function renderMovementMobile(tx) {
        let badgeTone = "amber";
        if (tx.transaction_type === "STOCK_IN") {
          badgeTone = "green";
        } else if (tx.transaction_type === "SALE") {
          badgeTone = "blue";
        } else if (tx.transaction_type === "DAMAGED" || tx.transaction_type === "EXPIRED") {
          badgeTone = "red";
        }

        let qtyColor = "font-mono text-sm font-semibold text-[#171717]";
        let quantityPrefix = "";
        if (Number(tx.quantity) > 0) {
          qtyColor = "font-mono text-sm font-semibold text-emerald-700";
          quantityPrefix = "+";
        }

        let remarksDisplay = "—";
        if (tx.remarks) {
          remarksDisplay = tx.remarks;
        } else if (tx.reference_number) {
          remarksDisplay = tx.reference_number;
        }
        if (tx.supplier_name) {
          remarksDisplay = tx.supplier_name + " - " + remarksDisplay;
        }

        return (
          <div key={tx.transaction_id} className="px-4 py-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#171717]">{tx.product_name}</div>
                <div className="mt-0.5 font-mono text-2xs text-[#777777]">
                  {formatSmartDateTime(tx.created_at)}
                </div>
              </div>
              <Badge tone={badgeTone} className="shrink-0">
                {getMovementTypeLabel(tx.transaction_type)}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-[#777777]">{remarksDisplay}</span>
              <span className={qtyColor + " shrink-0"}>
                {quantityPrefix}{formatQuantityWithUnit(tx.quantity, tx.base_unit)}
              </span>
            </div>
          </div>
        );
      });
    }

    activeTabContent = (
      <section className="overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
        <div className="flex flex-wrap items-center justify-between border-b border-[#E9E9E9] px-4 py-3.5 gap-2.5 sm:px-5">
          <div className="text-sm font-semibold text-[#171717]">Inventory Movements</div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Select
              size="sm"
              ariaLabel="Filter movement type"
              value={filterType}
              onChange={function (e) {
                setFilterType(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-auto"
            >
              <option value="ALL">All Types</option>
              <option value="STOCK_IN">Stock In</option>
              <option value="SALE">Sale</option>
              <option value="RETURN">Return</option>
              <option value="ADJUSTMENT">Adjustment</option>
              <option value="DAMAGED">Damaged</option>
              <option value="EXPIRED">Expired</option>
            </Select>
            <SearchInput
              size="sm"
              placeholder="Search item..."
              value={searchTerm}
              onChange={function onSearchMovement(val) {
                setSearchTerm(val);
                setCurrentPage(1);
              }}
              className="w-full sm:w-56"
            />
          </div>
        </div>
        <div className="divide-y divide-[#E9E9E9] md:hidden">
          {movementsMobileContent}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <DataTable
            headRow={
              <tr>
                <th className="px-3.5 py-3 lg:px-5">Date / Time</th>
                <th className="px-3.5 py-3 lg:px-5">Product</th>
                <th className="px-3.5 py-3 lg:px-5">Type</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Quantity</th>
                <th className="px-3.5 py-3 lg:px-5">Reference / Remarks</th>
                <th className="px-3.5 py-3 lg:px-5">User</th>
              </tr>
            }
          >
            {movementsRowsContent}
          </DataTable>
        </div>
        <Pagination
          totalItems={filteredMovements.length}
          pageSize={25}
          currentPage={paginatedMovements.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="movements"
        />
      </section>
    );
  } else if (activeTab === "TRANSACTIONS") {
    const filteredTransactions = transactions.filter(function (t) {
      const matchMethod = filterType === "ALL" || t.payment_method === filterType;
      const matchSearch =
        searchTerm.length === 0 ||
        t.receipt_number.toLowerCase().includes(searchTerm.toLowerCase());
      return matchMethod && matchSearch;
    });
    const paginatedTransactions = paginateItems(filteredTransactions, currentPage, 25);
    const visibleTransactions = paginatedTransactions.items;

    let transactionRowsContent = null;
    let transactionMobileContent = null;
    if (visibleTransactions.length === 0) {
      const hasTxFilters = filterType !== "ALL" || searchTerm.trim().length > 0;
      let txEmptyMsg = "No completed transactions in this date range.";
      let txEmptyAction = dateEmptyPrimaryAction;
      let txSecondaryAction = dateEmptySecondaryAction;
      if (hasTxFilters) {
        txEmptyMsg = "No transactions match the current filters.";
        txEmptyAction = {
          label: "Clear Filters",
          variant: "secondary",
          onClick: function clearTxFilters() {
            setFilterType("ALL");
            setSearchTerm("");
            setCurrentPage(1);
          }
        };
        txSecondaryAction = null;
      }
      transactionRowsContent = (
        <TableEmptyRow
          colSpan="8"
          message={txEmptyMsg}
          action={txEmptyAction}
          secondaryAction={txSecondaryAction}
        />
      );
      transactionMobileContent = (
        <EmptyState
          message={txEmptyMsg}
          action={txEmptyAction}
          secondaryAction={txSecondaryAction}
        />
      );
    } else {
      transactionRowsContent = visibleTransactions.map(function (sale) {
        let paymentBadgeTone = "blue";
        if (sale.payment_method === "CASH") {
          paymentBadgeTone = "green";
        } else if (sale.payment_method === "CREDIT") {
          paymentBadgeTone = "amber";
        }

        return (
          <tr key={sale.sale_id} className="hover:bg-[#EEEEED]/40 transition-colors">
            <td className="px-3.5 py-3.5 font-mono text-sm font-semibold text-[#171717] lg:px-5">#{sale.receipt_number}</td>
            <td className="px-3.5 py-3.5 font-mono text-xs text-[#777777] lg:px-5">{formatSmartDateTime(sale.created_at)}</td>
            <td className="px-3.5 py-3.5 lg:px-5">
              <Badge tone={paymentBadgeTone}>
                {getPaymentMethodLabel(sale.payment_method)}
              </Badge>
            </td>
            <td className="px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:px-5">{sale.items_count}</td>
            <td className="hidden px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:table-cell lg:px-5">{formatPeso(sale.subtotal_amount)}</td>
            <td className="hidden px-3.5 py-3.5 font-mono text-sm text-[#777777] text-right lg:table-cell lg:px-5">{formatPeso(sale.discount_amount)}</td>
            <td className="px-3.5 py-3.5 font-mono text-sm font-bold text-[#171717] text-right lg:px-5">{formatPeso(sale.total_amount)}</td>
            <td className="px-3.5 py-3.5 font-mono text-xs text-[#777777] lg:px-5">{sale.created_by}</td>
          </tr>
        );
      });
      transactionMobileContent = visibleTransactions.map(function renderTxMobile(sale) {
        let paymentBadgeTone = "blue";
        if (sale.payment_method === "CASH") {
          paymentBadgeTone = "green";
        } else if (sale.payment_method === "CREDIT") {
          paymentBadgeTone = "amber";
        }
        return (
          <div key={sale.sale_id} className="px-4 py-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-sm font-bold text-[#171717]">#{sale.receipt_number}</div>
                <div className="font-mono text-2xs text-[#777777]">{formatSmartDateTime(sale.created_at)}</div>
              </div>
              <Badge tone={paymentBadgeTone}>{getPaymentMethodLabel(sale.payment_method)}</Badge>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#777777]">{String(sale.items_count) + " items · " + sale.created_by}</span>
              <span className="font-mono text-sm font-bold text-[#171717]">{formatPeso(sale.total_amount)}</span>
            </div>
          </div>
        );
      });
    }

    activeTabContent = (
      <section className="overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
        <div className="flex flex-wrap items-center justify-between border-b border-[#E9E9E9] px-4 py-3.5 gap-2.5 sm:px-5">
          <div className="text-sm font-semibold text-[#171717]">Completed Transactions</div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Select
              size="sm"
              ariaLabel="Filter payment method"
              value={filterType}
              onChange={function (e) {
                setFilterType(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-auto"
            >
              <option value="ALL">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="CREDIT">Utang (Credit)</option>
            </Select>
            <SearchInput
              size="sm"
              placeholder="Receipt #..."
              value={searchTerm}
              onChange={function onSearchTx(val) {
                setSearchTerm(val);
                setCurrentPage(1);
              }}
              className="w-full sm:w-52"
            />
          </div>
        </div>
        <div className="divide-y divide-[#E9E9E9] md:hidden">
          {transactionMobileContent}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <DataTable
            headRow={
              <tr>
                <th className="px-3.5 py-3 lg:px-5">Receipt #</th>
                <th className="px-3.5 py-3 lg:px-5">Date / Time</th>
                <th className="px-3.5 py-3 lg:px-5">Payment Method</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Items</th>
                <th className="hidden px-3.5 py-3 text-right lg:table-cell lg:px-5">Subtotal</th>
                <th className="hidden px-3.5 py-3 text-right lg:table-cell lg:px-5">Discount</th>
                <th className="px-3.5 py-3 text-right lg:px-5">Total Amount</th>
                <th className="px-3.5 py-3 lg:px-5">Cashier</th>
              </tr>
            }
          >
            {transactionRowsContent}
          </DataTable>
        </div>
        <Pagination
          totalItems={filteredTransactions.length}
          pageSize={25}
          currentPage={paginatedTransactions.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="transactions"
        />
      </section>
    );
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader title="Reports" subtitle={getPageDescription("reports")} className="shrink-0">
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Shortcut Chips */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E9E9E9] bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={function () {
                selectPreset("TODAY");
              }}
              className={getPresetButtonClass("TODAY")}
            >
              Today
            </button>
            <button
              type="button"
              onClick={function () {
                selectPreset("WEEK");
              }}
              className={getPresetButtonClass("WEEK")}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={function () {
                selectPreset("MONTH");
              }}
              className={getPresetButtonClass("MONTH")}
            >
              30 Days
            </button>
            <button
              type="button"
              onClick={function () {
                setDraftFrom(fromDate);
                setDraftTo(toDate);
                setCustomRangeError("");
                setCustomModalOpen(true);
              }}
              className={getPresetButtonClass("CUSTOM")}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>{customPresetLabel}</span>
            </button>
          </div>

          {/* Quick Export actions */}
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleExportCsv}
              disabled={!reportReady}
              ariaLabel="Export CSV"
            >
              <Download className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Export</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={triggerPrintReport}
              disabled={!reportReady}
              ariaLabel="Print or Save as PDF"
            >
              <Printer className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </PageHeader>

      <ErrorBanner message={errorBanner} className="mb-4 sm:mb-5" />
      {!hasCurrentReport && !showReportsSkeleton && (
        <p role="status" className="mb-4 text-sm text-[#777777]">Loading reports…</p>
      )}
      {showReportsSkeleton && <ReportsSkeleton activeTab={activeTab} />}

      {/* Clean Tab Bar */}
      <div
        role="tablist"
        aria-label="Report categories"
        className="mb-4 sm:mb-5 flex shrink-0 items-center overflow-x-auto no-scrollbar gap-1 border-b border-[#E9E9E9] pb-2"
      >
        {TABS.map(function (tab) {
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={function () {
                setActiveTab(tab.id);
                setSearchTerm("");
                setFilterType("ALL");
                setCurrentPage(1);
              }}
              className={getTabButtonClass(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {reportReady && activeTabContent}

      {/* Custom Date Range Modal */}
      <Modal
        open={customModalOpen}
        onClose={function () {
          setCustomModalOpen(false);
        }}
        title="Select Date Range"
        size="sm"
      >
        <div className="space-y-4">
          <ErrorBanner message={customRangeError} />
          <Input
            label="Start Date (From)"
            type="date"
            value={draftFrom}
            onChange={function (e) {
              setDraftFrom(e.target.value);
              setCustomRangeError("");
            }}
          />

          <Input
            label="End Date (To)"
            type="date"
            value={draftTo}
            onChange={function (e) {
              setDraftTo(e.target.value);
              setCustomRangeError("");
            }}
          />

          <FormActions
            confirmType="button"
            confirmLabel="Apply Filter"
            onCancel={function () {
              setCustomModalOpen(false);
            }}
            onConfirm={function () {
              if (!draftFrom || !draftTo) {
                setCustomRangeError("Please choose both a start date and an end date.");
                return;
              }
              if (draftFrom > draftTo) {
                setCustomRangeError("Start date cannot be after end date.");
                return;
              }
              selectRange(draftFrom, draftTo);
              setActivePreset("CUSTOM");
              setCustomModalOpen(false);
            }}
            className="pt-2 border-t border-[#E9E9E9]"
          />
        </div>
      </Modal>
    </PageLayout>
  );
}
