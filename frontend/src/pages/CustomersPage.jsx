import { useEffect, useRef, useState } from "react";
import { AlertCircle, Banknote, Plus, Users, Wallet } from "lucide-react";
import { listCustomers } from "../api.js";
import { formatPeso } from "../format.js";
import { getPageDescription } from "../navigation.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { CustomerLedgerModal } from "../components/CustomerLedgerModal.jsx";
import { CustomerModal } from "../components/CustomerModal.jsx";
import { DataTable, SortableHeader } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterPill } from "../components/FilterPill.jsx";
import { FilterToolbar } from "../components/FilterToolbar.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination, paginateItems } from "../components/Pagination.jsx";
import { RecordPaymentModal } from "../components/RecordPaymentModal.jsx";
import { SearchInput } from "../components/SearchInput.jsx";
import { Select } from "../components/Select.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { TableEmptyRow } from "../components/TableEmptyRow.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

export function CustomersPage(props) {
  const [customers, setCustomers] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [sortKey, setSortKey] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasLoadedCustomers, setHasLoadedCustomers] = useState(false);
  const [customerLoadFailed, setCustomerLoadFailed] = useState(false);
  const customersAreLoading = loading && !hasLoadedCustomers && !customerLoadFailed;
  const showCustomerSkeleton =
    useDelayedSkeleton(customersAreLoading) && customersAreLoading;
  const [errorBanner, setErrorBanner] = useState("");
  const requestVersion = useRef(0);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [selectedCustomerForEdit, setSelectedCustomerForEdit] = useState(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState(null);

  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);
  const [selectedCustomerForLedger, setSelectedCustomerForLedger] = useState(null);

  async function loadCustomers(queryText) {
    requestVersion.current = requestVersion.current + 1;
    const currentRequest = requestVersion.current;
    setErrorBanner("");
    setCustomerLoadFailed(false);
    setLoading(true);
    try {
      const list = await listCustomers(queryText);
      if (currentRequest !== requestVersion.current) {
        return;
      }
      setCustomers(list || []);
      setHasLoadedCustomers(true);
    } catch (error) {
      if (currentRequest !== requestVersion.current) {
        return;
      }
      if (!hasLoadedCustomers) {
        setCustomerLoadFailed(true);
      }
      setErrorBanner(error.message);
    } finally {
      if (currentRequest === requestVersion.current) {
        setLoading(false);
      }
    }
  }

  useEffect(
    function fetchInitial() {
      loadCustomers(searchQuery);
      return function cancelPendingRequest() {
        requestVersion.current = requestVersion.current + 1;
      };
    },
    [searchQuery]
  );

  // Compute Summary Metrics
  let totalUtang = 0;
  let customersWithBalanceCount = 0;
  let activeCustomersCount = 0;
  let inactiveCustomersCount = 0;
  let overLimitCount = 0;

  for (let index = 0; index < customers.length; index++) {
    const cust = customers[index];
    if (cust.is_active) {
      activeCustomersCount = activeCustomersCount + 1;
      if (cust.current_balance > 0) {
        totalUtang = totalUtang + cust.current_balance;
        customersWithBalanceCount = customersWithBalanceCount + 1;
      }
      if (cust.credit_limit !== null && cust.credit_limit !== undefined && cust.current_balance > cust.credit_limit) {
        overLimitCount = overLimitCount + 1;
      }
    } else {
      inactiveCustomersCount = inactiveCustomersCount + 1;
    }
  }
  totalUtang = Math.round(totalUtang * 100) / 100;

  // Filter & Sort Customers
  const filteredCustomers = [];
  for (let index = 0; index < customers.length; index++) {
    const cust = customers[index];
    let matchesFilter = true;

    if (activeFilter === "WITH_UTANG") {
      if (cust.current_balance <= 0) {
        matchesFilter = false;
      }
    } else if (activeFilter === "OVER_LIMIT") {
      if (cust.credit_limit === null || cust.credit_limit === undefined || cust.current_balance <= cust.credit_limit) {
        matchesFilter = false;
      }
    } else if (activeFilter === "INACTIVE") {
      if (cust.is_active) {
        matchesFilter = false;
      }
    }

    if (matchesFilter) {
      filteredCustomers.push(cust);
    }
  }

  function handleSort(columnKey) {
    if (sortKey === columnKey) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else {
        setSortDirection("asc");
      }
    } else {
      setSortKey(columnKey);
      if (columnKey === "balance") {
        setSortDirection("desc");
      } else {
        setSortDirection("asc");
      }
    }
    setCurrentPage(1);
  }

  const sortedCustomers = filteredCustomers.slice().sort(function compareCustomers(a, b) {
    let dir = 1;
    if (sortDirection === "desc") {
      dir = -1;
    }
    if (sortKey === "balance") {
      return (Number(a.current_balance || 0) - Number(b.current_balance || 0)) * dir;
    }
    return String(a.full_name || "").toLowerCase().localeCompare(String(b.full_name || "").toLowerCase()) * dir;
  });

  const paginatedCustomers = paginateItems(sortedCustomers, currentPage, 25);
  const visibleCustomers = paginatedCustomers.items;

  function handleOpenCreateCustomer() {
    setSelectedCustomerForEdit(null);
    setCustomerModalOpen(true);
  }

  function handleOpenEditCustomer(customer) {
    setSelectedCustomerForEdit(customer);
    setCustomerModalOpen(true);
  }

  function handleOpenPayment(customer) {
    setSelectedCustomerForPayment(customer);
    setPaymentModalOpen(true);
  }

  function handleOpenLedger(customer) {
    setSelectedCustomerForLedger(customer);
    setLedgerModalOpen(true);
  }

  function handleCustomerSaved() {
    loadCustomers(searchQuery);
  }

  function handlePaymentRecorded() {
    loadCustomers(searchQuery);
  }

  let errorElement = null;
  if (errorBanner) {
    errorElement = <ErrorBanner message={errorBanner} className="mb-4 sm:mb-5" />;
  }

  const tableHeadRow = (
    <tr>
      <SortableHeader
        label="Customer"
        sortKey="name"
        activeSortKey={sortKey}
        sortDirection={sortDirection}
        onSort={handleSort}
        className="px-3.5 lg:px-5"
      />
      <th className="hidden px-3.5 py-3 whitespace-nowrap lg:table-cell lg:px-5">Contact & Address</th>
      <SortableHeader
        label="Current Utang"
        sortKey="balance"
        activeSortKey={sortKey}
        sortDirection={sortDirection}
        onSort={handleSort}
        align="right"
        className="px-3.5 lg:px-5"
      />
      <th className="px-3.5 py-3 text-right whitespace-nowrap lg:px-5">Credit Limit</th>
      <th className="px-3.5 py-3 whitespace-nowrap lg:px-5">Status</th>
      <th className="px-3.5 py-3 text-right whitespace-nowrap lg:px-5">Actions</th>
    </tr>
  );

  function getCustomerStatusBadge(customer) {
    const isOverLimit = Boolean(
      customer.credit_limit !== null &&
      customer.credit_limit !== undefined &&
      customer.current_balance > customer.credit_limit
    );
    if (!customer.is_active) {
      return <Badge tone="neutral">Inactive</Badge>;
    }
    if (isOverLimit) {
      return <Badge tone="red">Over Limit</Badge>;
    }
    if (customer.current_balance > 0) {
      return <Badge tone="amber">Has Utang</Badge>;
    }
    return <Badge tone="green">Cleared</Badge>;
  }

  let tableBodyContent = null;
  let mobileCardsContent = null;
  if (!hasLoadedCustomers) {
    if (customerLoadFailed) {
      tableBodyContent = <TableEmptyRow colSpan={6} message="Could not load customers." />;
      mobileCardsContent = <EmptyState message="Could not load customers." />;
    } else if (showCustomerSkeleton) {
      const tableRows = [];
      const mobileCards = [];
      for (let rowIndex = 0; rowIndex < 5; rowIndex++) {
        tableRows.push(
          <tr key={rowIndex}>
            <td className="px-5 py-3.5"><Skeleton className="h-4 w-32" /></td>
            <td className="hidden px-5 py-3.5 lg:table-cell"><Skeleton className="h-4 w-40 max-w-full" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-20" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-4 w-20" /></td>
            <td className="px-5 py-3.5"><Skeleton className="h-6 w-20 rounded-full" /></td>
            <td className="px-5 py-3.5"><Skeleton className="ml-auto h-8 w-28" /></td>
          </tr>
        );
        mobileCards.push(
          <div key={rowIndex} className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-5/6" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="flex justify-between border-t border-[#E9E9E9] pt-2.5">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-24" />
            </div>
            <Skeleton className="h-8 w-full rounded-lg" />
          </div>
        );
      }
      tableBodyContent = tableRows;
      mobileCardsContent = mobileCards;
    } else {
      tableBodyContent = null;
      mobileCardsContent = null;
    }
  } else if (visibleCustomers.length === 0) {
    let customerEmptyMessage = "No customers added yet.";
    let customerEmptyAction = {
      label: "Add Customer",
      onClick: handleOpenCreateCustomer
    };

    if (customers.length > 0) {
      customerEmptyMessage = "No customers match the current filter or search criteria.";
      let clearLabel = "Clear Filters";
      if (searchQuery.trim().length > 0 && activeFilter === "ALL") {
        clearLabel = "Clear Search";
      }
      customerEmptyAction = {
        label: clearLabel,
        variant: "secondary",
        onClick: function clearCustomerFilters() {
          setSearchQuery("");
          setActiveFilter("ALL");
          setCurrentPage(1);
        }
      };
    }

    tableBodyContent = (
      <TableEmptyRow
        colSpan={6}
        message={customerEmptyMessage}
        action={customerEmptyAction}
      />
    );
    mobileCardsContent = (
      <EmptyState
        message={customerEmptyMessage}
        action={customerEmptyAction}
      />
    );
  } else {
    tableBodyContent = visibleCustomers.map(function renderCustomerRow(customer) {
      let balanceClass = "font-mono font-bold text-[#171717]";
      if (customer.current_balance > 0) {
        balanceClass = "font-mono font-bold text-rose-600";
      }

      let limitDisplay = "No limit";
      if (customer.credit_limit !== null && customer.credit_limit !== undefined) {
        limitDisplay = formatPeso(customer.credit_limit);
      }

      const statusBadge = getCustomerStatusBadge(customer);

      let phoneDisplay = "-";
      if (customer.phone) {
        phoneDisplay = customer.phone;
      }

      let addressDisplay = "-";
      if (customer.address) {
        addressDisplay = customer.address;
      }

      const canPay = Boolean(customer.is_active && customer.current_balance > 0);

      let payVariant = "secondary";
      if (canPay) {
        payVariant = "primary";
      }

      return (
        <tr key={customer.customer_id} className="hover:bg-[#EEEEED]/50 transition-colors">
          <td className="px-3.5 py-3.5 lg:px-5">
            <div className="font-semibold text-[#171717]">{customer.full_name}</div>
          </td>
          <td className="hidden px-3.5 py-3.5 text-xs text-[#777777] lg:table-cell lg:px-5">
            <div>{phoneDisplay}</div>
            <div className="text-[#777777]/70 max-w-xs truncate">{addressDisplay}</div>
          </td>
          <td className={"px-3.5 py-3.5 text-right text-sm lg:px-5 " + balanceClass}>
            {formatPeso(customer.current_balance)}
          </td>
          <td className="px-3.5 py-3.5 text-right font-mono text-xs text-[#777777] lg:px-5">
            {limitDisplay}
          </td>
          <td className="px-3.5 py-3.5 lg:px-5">{statusBadge}</td>
          <td className="px-3.5 py-3.5 text-right lg:px-5">
            <div className="flex items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant={payVariant}
                disabled={!canPay}
                ariaLabel={"Record payment for " + customer.full_name}
                onClick={function openPayModal() {
                  handleOpenPayment(customer);
                }}
              >
                Record Payment
              </Button>
              <Button
                size="sm"
                variant="secondary"
                ariaLabel={"View ledger for " + customer.full_name}
                onClick={function openHistory() {
                  handleOpenLedger(customer);
                }}
              >
                View Ledger
              </Button>
              <Button
                size="sm"
                variant="ghost"
                ariaLabel={"Edit " + customer.full_name}
                onClick={function openEdit() {
                  handleOpenEditCustomer(customer);
                }}
              >
                Edit
              </Button>
            </div>
          </td>
        </tr>
      );
    });

    mobileCardsContent = visibleCustomers.map(function renderCustomerCard(customer) {
      let balanceClass = "font-mono text-base font-bold text-[#171717]";
      if (customer.current_balance > 0) {
        balanceClass = "font-mono text-base font-bold text-rose-600";
      }

      let limitDisplay = "No limit";
      if (customer.credit_limit !== null && customer.credit_limit !== undefined) {
        limitDisplay = formatPeso(customer.credit_limit);
      }

      const statusBadge = getCustomerStatusBadge(customer);

      let contactLine = "No contact info";
      if (customer.phone && customer.address) {
        contactLine = customer.phone + " · " + customer.address;
      } else if (customer.phone) {
        contactLine = customer.phone;
      } else if (customer.address) {
        contactLine = customer.address;
      }

      const canPay = Boolean(customer.is_active && customer.current_balance > 0);
      let payVariant = "secondary";
      if (canPay) {
        payVariant = "primary";
      }

      return (
        <div
          key={customer.customer_id}
          className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-2xs font-medium text-[#777777]">Customer</div>
              <div className="truncate font-semibold text-[#171717]">{customer.full_name}</div>
              <div className="mt-2 text-2xs font-medium text-[#777777]">Contact &amp; Address</div>
              <div className="mt-0.5 truncate text-xs text-[#777777]">{contactLine}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-2xs font-medium text-[#777777]">Status</div>
              {statusBadge}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#E9E9E9] pt-2.5">
            <div>
              <div className="text-tiny text-[#777777]">Current Utang</div>
              <div className={balanceClass}>{formatPeso(customer.current_balance)}</div>
            </div>
            <div className="text-right">
              <div className="text-tiny text-[#777777]">Credit Limit</div>
              <div className="font-mono text-xs font-medium text-[#171717]">{limitDisplay}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#E9E9E9] pt-2.5">
            <Button
              size="sm"
              variant={payVariant}
              disabled={!canPay}
              onClick={function openMobilePay() {
                handleOpenPayment(customer);
              }}
              className="flex-1 justify-center"
            >
              Record Payment
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={function openMobileLedger() {
                handleOpenLedger(customer);
              }}
              className="flex-1 justify-center"
            >
              Ledger
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={function openMobileEdit() {
                handleOpenEditCustomer(customer);
              }}
            >
              Edit
            </Button>
          </div>
        </div>
      );
    });
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader
        title="Customer Credit"
        subtitle={getPageDescription("customers")}
        stackOnMobile={true}
      >
        <Button variant="primary" onClick={handleOpenCreateCustomer}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Customer
        </Button>
      </PageHeader>

      {errorElement}

      {/* Summary Stat Cards */}
      {showCustomerSkeleton && (
        <div className="mb-4 sm:mb-5 grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="mt-4 h-7 w-28" />
            <Skeleton className="mt-3 h-3 w-40 max-w-full" />
          </div>
          <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-4 h-7 w-20" />
          </div>
          <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-4 h-7 w-20" />
          </div>
          <div className="rounded-2xl border border-[#E9E9E9] bg-white p-4 sm:p-5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="mt-4 h-7 w-20" />
          </div>
        </div>
      )}
      {hasLoadedCustomers && <div className="mb-4 sm:mb-5 grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Outstanding Utang"
          value={formatPeso(totalUtang)}
          icon={Wallet}
          meta={customersWithBalanceCount + " customer(s) with balance"}
        />
        <StatCard
          label="Customers with Utang"
          value={String(customersWithBalanceCount)}
          icon={Banknote}
        />
        <StatCard
          label="Active Customers"
          value={String(activeCustomersCount)}
          icon={Users}
        />
        <StatCard
          label="Over Credit Limit"
          value={String(overLimitCount)}
          icon={AlertCircle}
        />
      </div>}

      {/* Search Bar & Filter Pills */}
      <FilterToolbar
        className="sm:mb-5"
        search={
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <SearchInput
              value={searchQuery}
              onChange={function onSearchChange(val) {
                setSearchQuery(val);
                setCurrentPage(1);
              }}
              placeholder="Search name, phone, address..."
              className="w-full sm:w-auto sm:flex-1 sm:min-w-52"
            />
            <Select
              size="sm"
              ariaLabel="Sort customers"
              value={sortKey + ":" + sortDirection}
              onChange={function onSortChange(event) {
                const parts = event.target.value.split(":");
                setSortKey(parts[0]);
                setSortDirection(parts[1]);
                setCurrentPage(1);
              }}
              className="w-full sm:w-44"
            >
              <option value="name:asc">Name (A–Z)</option>
              <option value="name:desc">Name (Z–A)</option>
              <option value="balance:desc">Highest Utang</option>
              <option value="balance:asc">Lowest Utang</option>
            </Select>
          </div>
        }
      >
        <FilterPill
          label="All"
          count={customers.length}
          active={activeFilter === "ALL"}
          onClick={function setAll() {
            setActiveFilter("ALL");
            setCurrentPage(1);
          }}
        />
        <FilterPill
          label="With Utang"
          count={customersWithBalanceCount}
          active={activeFilter === "WITH_UTANG"}
          onClick={function setWithUtang() {
            setActiveFilter("WITH_UTANG");
            setCurrentPage(1);
          }}
        />
        <FilterPill
          label="Over Limit"
          count={overLimitCount}
          active={activeFilter === "OVER_LIMIT"}
          onClick={function setOverLimit() {
            setActiveFilter("OVER_LIMIT");
            setCurrentPage(1);
          }}
        />
        <FilterPill
          label="Inactive"
          count={inactiveCustomersCount}
          active={activeFilter === "INACTIVE"}
          onClick={function setInactive() {
            setActiveFilter("INACTIVE");
            setCurrentPage(1);
          }}
        />
      </FilterToolbar>

      {/* Mobile Customer Card List (< md) */}
      {showCustomerSkeleton && <span role="status" aria-label="Loading customers" className="sr-only">Loading customers</span>}
      <div className="space-y-3 md:hidden" aria-busy={!hasLoadedCustomers && !customerLoadFailed}>
        {mobileCardsContent}
        <Pagination
          totalItems={sortedCustomers.length}
          pageSize={25}
          currentPage={paginatedCustomers.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="customers"
        />
      </div>

      {/* Desktop Customers Table (>= md) */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white" aria-busy={!hasLoadedCustomers && !customerLoadFailed}>
        <div className="overflow-x-auto">
          <DataTable headRow={tableHeadRow} stickyHead={true}>
            {tableBodyContent}
          </DataTable>
        </div>
        <Pagination
          totalItems={sortedCustomers.length}
          pageSize={25}
          currentPage={paginatedCustomers.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="customers"
        />
      </div>

      {/* Modals */}
      <CustomerModal
        open={customerModalOpen}
        onClose={function closeCustomerModal() {
          setCustomerModalOpen(false);
          setSelectedCustomerForEdit(null);
        }}
        customer={selectedCustomerForEdit}
        onSaved={handleCustomerSaved}
      />

      <RecordPaymentModal
        open={paymentModalOpen}
        onClose={function closePaymentModal() {
          setPaymentModalOpen(false);
          setSelectedCustomerForPayment(null);
        }}
        customer={selectedCustomerForPayment}
        currentUser={props.currentUser}
        onPaymentRecorded={handlePaymentRecorded}
      />

      <CustomerLedgerModal
        open={ledgerModalOpen}
        onClose={function closeLedgerModal() {
          setLedgerModalOpen(false);
          setSelectedCustomerForLedger(null);
        }}
        customer={selectedCustomerForLedger}
      />
    </PageLayout>
  );
}
