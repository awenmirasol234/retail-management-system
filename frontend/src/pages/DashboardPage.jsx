import { useEffect, useRef, useState } from "react";
import {
  getCategorySalesReport,
  getDailyReport,
  getReportsSummary,
  getTopProducts,
  listLowStockProducts
} from "../api.js";
import {
  calculatePercentageTrend,
  formatPeso,
  formatQuantity,
  formatQuantityWithUnit,
  formatUnit,
  getManilaIsoDateOffset
} from "../format.js";
import { buildDailySeries, groupTopItems } from "../chart-data.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterPill } from "../components/FilterPill.jsx";
import { LineChart } from "../components/LineChart.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { PieChart } from "../components/PieChart.jsx";
import { ProductThumb } from "../components/ProductThumb.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

function DashboardSkeleton(props) {
  let summarySkeleton = null;
  let chartSkeleton = null;
  let sectionClass = "grid grid-cols-1 gap-4 sm:gap-5";
  if (props.isOwner) {
    const statCards = [];
    for (let index = 0; index < 4; index++) {
      statCards.push(
        <div key={index} className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-7 w-32" />
          <Skeleton className="mt-3 h-3 w-40 max-w-full" />
        </div>
      );
    }
    summarySkeleton = (
      <>
        <div className="mb-4 sm:mb-5 grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards}
        </div>
        <div className="mb-4 sm:mb-5 grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3">
          <div className="h-72 rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5 lg:col-span-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="mt-2 h-3 w-48 max-w-full" />
            <Skeleton className="mt-5 h-48 w-full rounded-xl" />
          </div>
          <div className="h-72 rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-2 h-3 w-44 max-w-full" />
            <Skeleton className="mx-auto mt-5 h-44 w-44 rounded-full" />
          </div>
        </div>
      </>
    );
    sectionClass = sectionClass + " lg:grid-cols-2";
  }

  function createRows() {
    const rows = [];
    for (let index = 0; index < 5; index++) {
      rows.push(
        <div key={index} className="flex items-center gap-3 py-3">
          <Skeleton className="h-18 w-18 shrink-0 rounded-xl sm:h-14 sm:w-14" />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="mt-2 h-3 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16 shrink-0" />
        </div>
      );
    }
    return rows;
  }

  chartSkeleton = (
    <div className={sectionClass}>
      {props.isOwner && (
        <section className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <Skeleton className="mb-2 h-4 w-40" />
          <div className="divide-y divide-[#E9E9E9]">{createRows()}</div>
        </section>
      )}
      <section className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
        <Skeleton className="mb-2 h-4 w-36" />
        <div className="divide-y divide-[#E9E9E9]">{createRows()}</div>
      </section>
    </div>
  );

  return (
    <div role="status" aria-label="Loading dashboard">
      {summarySkeleton}
      {chartSkeleton}
    </div>
  );
}

export function DashboardPage(props) {
  const [summary, setSummary] = useState(null);
  const [previousSummary, setPreviousSummary] = useState(null);
  const [rangeSummary, setRangeSummary] = useState(null);
  const [lowStock, setLowStock] = useState([]);
  const [topProducts, setTopProducts] = useState(props.initialTopProducts || []);
  const [dailyTrends, setDailyTrends] = useState([]);
  const [categorySales, setCategorySales] = useState([]);
  const [hasLoadedDashboard, setHasLoadedDashboard] = useState(false);
  const [dashboardLoadFailed, setDashboardLoadFailed] = useState(false);
  const [trendRange, setTrendRange] = useState("7D");
  const [pieMode, setPieMode] = useState("CATEGORY");
  const [errorBanner, setErrorBanner] = useState("");
  const requestVersion = useRef(0);
  const dashboardIsLoading = !hasLoadedDashboard && !dashboardLoadFailed;
  const showDashboardSkeleton =
    useDelayedSkeleton(dashboardIsLoading) && dashboardIsLoading;

  const isOwner = Boolean(!props.currentUser || props.currentUser.role === "OWNER");

  async function loadDashboard() {
    requestVersion.current = requestVersion.current + 1;
    const currentRequest = requestVersion.current;
    setErrorBanner("");
    setDashboardLoadFailed(false);
    try {
      if (!isOwner) {
        const products = await listLowStockProducts();
        if (currentRequest !== requestVersion.current) {
          return;
        }
        setLowStock(products || []);
        setHasLoadedDashboard(true);
        return;
      }

      const today = getManilaIsoDateOffset(0);
      const yesterday = getManilaIsoDateOffset(-1);
      let daysOffset = -6;
      if (trendRange === "30D") {
        daysOffset = -29;
      }
      const startDate = getManilaIsoDateOffset(daysOffset);

      const results = await Promise.all([
        getReportsSummary(today, today),
        getReportsSummary(yesterday, yesterday),
        getReportsSummary(startDate, today),
        listLowStockProducts(),
        getTopProducts(null, null, 5),
        getDailyReport(startDate, today),
        getCategorySalesReport(startDate, today)
      ]);
      if (currentRequest !== requestVersion.current) {
        return;
      }
      setSummary(results[0]);
      setPreviousSummary(results[1]);
      setRangeSummary(results[2]);
      setLowStock(results[3]);
      setTopProducts(results[4]);
      setDailyTrends(results[5] || []);
      setCategorySales(results[6] || []);
      setHasLoadedDashboard(true);
    } catch (error) {
      if (currentRequest !== requestVersion.current) {
        return;
      }
      setDashboardLoadFailed(true);
      setErrorBanner(error.message);
    }
  }

  useEffect(
    function initOrRangeChange() {
      loadDashboard();
      return function cancelPendingRequest() {
        requestVersion.current = requestVersion.current + 1;
      };
    },
    [trendRange]
  );

  let errorElement = <ErrorBanner message={errorBanner} className="mb-4 sm:mb-5" />;

  let todaySales = "₱0.00";
  let transactionCount = "0";
  let itemsSoldCount = "0";
  let grossProfit = "₱0.00";
  let todaySalesValue = 0;
  let transactionCountValue = 0;
  let itemsSoldCountValue = 0;
  let grossProfitValue = 0;

  if (summary) {
    todaySalesValue = summary.gross_sales;
    transactionCountValue = summary.sale_count;
    itemsSoldCountValue = summary.total_items_sold || 0;
    grossProfitValue = summary.net_profit;
    todaySales = formatPeso(summary.gross_sales);
    transactionCount = String(summary.sale_count);
    itemsSoldCount = formatQuantity(summary.total_items_sold || 0);
    grossProfit = formatPeso(summary.net_profit);
  }

  let salesTrend = null;
  let transactionsTrend = null;
  let itemsTrend = null;
  let profitTrend = null;

  if (summary && previousSummary) {
    salesTrend = calculatePercentageTrend(summary.gross_sales, previousSummary.gross_sales);
    transactionsTrend = calculatePercentageTrend(summary.sale_count, previousSummary.sale_count);
    itemsTrend = calculatePercentageTrend(
      summary.total_items_sold || 0,
      previousSummary.total_items_sold || 0
    );
    profitTrend = calculatePercentageTrend(summary.net_profit, previousSummary.net_profit);
  }

  // Format line chart trend series spanning full calendar range
  const today = getManilaIsoDateOffset(0);
  let daysOffset = -6;
  if (trendRange === "30D") {
    daysOffset = -29;
  }
  const startDate = getManilaIsoDateOffset(daysOffset);

  const trendSeries = buildDailySeries({
    rows: dailyTrends,
    startDate: startDate,
    endDate: today
  });

  // Format category sales for pie chart, grouping items beyond top 5
  const rawCategoryItems = [];
  for (let i = 0; i < (categorySales || []).length; i++) {
    const cat = categorySales[i];
    rawCategoryItems.push({
      label: cat.category_name,
      value: cat.revenue,
      count: cat.quantity_sold
    });
  }

  const categoryPieData = groupTopItems({
    items: rawCategoryItems,
    limit: 5,
    otherLabel: "Other"
  });

  // Format payment breakdown for pie chart using the selected range summary
  const paymentPieData = [];
  let paymentSource = summary;
  if (rangeSummary) {
    paymentSource = rangeSummary;
  }

  if (paymentSource) {
    if (paymentSource.cash_sales > 0) {
      paymentPieData.push({
        label: "Cash Sales",
        value: paymentSource.cash_sales,
        color: "#171717"
      });
    }
    if (paymentSource.credit_sales > 0) {
      paymentPieData.push({
        label: "Utang / Credit",
        value: paymentSource.credit_sales,
        color: "#B9F36B"
      });
    }
  }

  let browseInventoryAction = null;
  let goToPosAction = null;
  if (typeof props.onNavigate === "function") {
    browseInventoryAction = {
      label: "Browse Inventory",
      variant: "secondary",
      onClick: function goToInventory() {
        props.onNavigate("inventory");
      }
    };
    goToPosAction = {
      label: "Go to POS",
      onClick: function goToPos() {
        props.onNavigate("pos");
      }
    };
  }

  let lowStockList = (
    <EmptyState
      message="All stock levels are healthy."
      padding="md"
      action={browseInventoryAction}
    />
  );
  if (lowStock.length > 0) {
    lowStockList = (
      <div className="divide-y divide-[#E9E9E9]">
        {lowStock.slice(0, 6).map(function renderLowItem(product) {
          const isOut = Number(product.current_stock) <= 0;
          let badgeTone = "amber";
          let badgeText = formatQuantityWithUnit(product.current_stock, product.base_unit);
          if (isOut) {
            badgeTone = "red";
            badgeText = "OUT OF STOCK";
          }
          return (
            <div key={product.product_id} className="flex items-center justify-between py-3">
              <div className="min-w-0 pr-3">
                <div className="truncate text-sm font-medium text-[#171717]">
                  {product.product_name}
                </div>
                <div className="mt-0.5 font-mono text-xs text-[#777777]">
                  Reorder at {formatQuantityWithUnit(product.reorder_level, product.base_unit)}
                </div>
              </div>
              <Badge tone={badgeTone} className="font-mono shrink-0">
                {badgeText}
              </Badge>
            </div>
          );
        })}
      </div>
    );
  }

  let topProductsList = (
    <EmptyState
      message="No sales data recorded today."
      padding="md"
      action={goToPosAction}
    />
  );
  if (topProducts.length > 0) {
    topProductsList = (
      <div className="divide-y divide-[#E9E9E9]">
        {topProducts.slice(0, 6).map(function renderTop(item, idx) {
          return (
            <div key={item.product_id || idx} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3 min-w-0 pr-3">
                <ProductThumb
                  imageUrl={item.image_url}
                  name={item.product_name}
                  size="lg"
                  className="sm:h-14 sm:w-14"
                  bg="white"
                  noBorder={true}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#171717]">
                    {item.product_name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-[#777777]">
                    {formatQuantity(item.quantity_sold)} {formatUnit(item.base_unit, item.quantity_sold)} sold
                  </div>
                </div>
              </div>
              <div className="font-mono text-sm font-semibold text-[#171717] shrink-0">
                {formatPeso(item.revenue)}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  let inventoryAction = "View Inventory";
  let sectionsClass = "grid grid-cols-1 gap-4 sm:gap-5";
  if (isOwner) {
    inventoryAction = "Restock";
    sectionsClass = sectionsClass + " lg:grid-cols-2";
  }

  let rangeCaption = "Last 7 days";
  if (trendRange === "30D") {
    rangeCaption = "Last 30 days";
  }

  let activePieData = categoryPieData;
  let activePieCaption = categoryPieData.length + " categories";
  if (categoryPieData.length === 1) {
    activePieCaption = "1 category";
  }

  if (pieMode === "PAYMENT") {
    activePieData = paymentPieData;
    activePieCaption = paymentPieData.length + " methods";
    if (paymentPieData.length === 1) {
      activePieCaption = "1 method";
    }
  }

  let pieCenterLabel = "Categories";
  if (pieMode === "PAYMENT") {
    pieCenterLabel = "Payments";
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader title="Dashboard" />

      {errorElement}

      {showDashboardSkeleton && <DashboardSkeleton isOwner={isOwner} />}

      {/* 1. Summary KPI Cards (Unchanged) */}
      {!showDashboardSkeleton && isOwner && (
        <div className="mb-4 sm:mb-5 grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Today's Sales"
            value={todaySales}
            countUpValue={todaySalesValue}
            formatCountUp={formatPeso}
            meta={transactionCount + " transactions today"}
            trend={salesTrend}
            trendLabel="Compared to yesterday"
          />
          <StatCard
            label="Transactions"
            value={transactionCount}
            countUpValue={transactionCountValue}
            formatCountUp={formatQuantity}
            meta="Completed checkouts"
            trend={transactionsTrend}
            trendLabel="Compared to yesterday"
          />
          <StatCard
            label="Items Sold"
            value={itemsSoldCount}
            countUpValue={itemsSoldCountValue}
            formatCountUp={formatQuantity}
            meta="Units moved today"
            trend={itemsTrend}
            trendLabel="Compared to yesterday"
          />
          <StatCard
            label="Today's Profit"
            value={grossProfit}
            countUpValue={grossProfitValue}
            formatCountUp={formatPeso}
            meta="Gross profit today"
            trend={profitTrend}
            trendLabel="Compared to yesterday"
          />
        </div>
      )}

      {/* 2. Visual Analytics Section */}
      {!showDashboardSkeleton && isOwner && (
        <div className="mb-4 sm:mb-5">
          {/* Shared Section Header with Range Toggle */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#171717]">Sales Overview</h2>
              <p className="text-xs text-[#777777]">{rangeCaption}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <FilterPill
                label="7 Days"
                active={trendRange === "7D"}
                onClick={function () {
                  setTrendRange("7D");
                }}
              />
              <FilterPill
                label="30 Days"
                active={trendRange === "30D"}
                onClick={function () {
                  setTrendRange("30D");
                }}
              />
            </div>
          </div>

          {/* Equal Height Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
            {/* Sales & Profit Line Chart Card */}
            <section className="h-full flex flex-col rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5 lg:col-span-2 chart-card-animate">
              <div className="mb-2">
                <h3 className="text-sm font-semibold text-[#171717]">Sales &amp; Profit Trend</h3>
                <p className="text-xs text-[#777777]">Daily performance over time</p>
              </div>
              <LineChart key={trendRange} data={trendSeries} className="mt-2 flex-1" />
            </section>

            {/* Distribution Donut Chart Card */}
            <section className="h-full flex flex-col rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5 lg:col-span-1 chart-card-animate">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#171717]">Sales Distribution</h3>
                  <p className="text-xs text-[#777777]">Revenue breakdown by segment</p>
                </div>
                <div className="flex items-center gap-1">
                  <FilterPill
                    label="Category"
                    active={pieMode === "CATEGORY"}
                    onClick={function () {
                      setPieMode("CATEGORY");
                    }}
                  />
                  <FilterPill
                    label="Payment"
                    active={pieMode === "PAYMENT"}
                    onClick={function () {
                      setPieMode("PAYMENT");
                    }}
                  />
                </div>
              </div>
              <PieChart
                key={pieMode}
                data={activePieData}
                centerLabel={pieCenterLabel}
                centerCaption={activePieCaption}
                emptyAction={goToPosAction}
                className="mt-2 flex-1"
              />
            </section>
          </div>
        </div>
      )}

      {/* 3. Operational Sections: Top Selling, Inventory Alerts */}
      {!showDashboardSkeleton && <div className={sectionsClass}>
        {/* Top-Selling Products */}
        {isOwner && (
          <section className="flex flex-col rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#171717]">Top Selling Products</h2>
              <span className="font-mono text-xs text-[#777777]">Top 5</span>
            </div>
            {topProductsList}
          </section>
        )}

        {/* Inventory Alerts */}
        <section className="flex flex-col rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#171717]">Inventory Alerts</h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={function goInventory() {
                props.onNavigate("inventory");
              }}
            >
              {inventoryAction}
            </Button>
          </div>
          {lowStockList}
        </section>
      </div>}
    </PageLayout>
  );
}
