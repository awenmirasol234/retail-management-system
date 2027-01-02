import { useEffect, useState } from "react";
import { CalendarDays, Pencil, Plus, Trash2, WalletCards } from "lucide-react";
import {
  createExpense,
  deleteExpense,
  listExpenseCategories,
  listExpenses,
  updateExpense
} from "../api.js";
import { formatPeso, formatSmartDate, getManilaIsoDateOffset } from "../format.js";
import { Badge } from "../components/Badge.jsx";
import { Button } from "../components/Button.jsx";
import { ConfirmModal } from "../components/ConfirmModal.jsx";
import { DataTable, SortableHeader } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { FilterToolbar } from "../components/FilterToolbar.jsx";
import { FormActions } from "../components/FormActions.jsx";
import { Input } from "../components/Input.jsx";
import { Modal } from "../components/Modal.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination, paginateItems } from "../components/Pagination.jsx";
import { Select } from "../components/Select.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash on hand" },
  { value: "BANK", label: "Bank" },
  { value: "PERSONAL", label: "Personal funds" },
  { value: "OTHER", label: "Other" }
];

function getPaymentLabel(method) {
  for (let i = 0; i < PAYMENT_METHODS.length; i = i + 1) {
    if (PAYMENT_METHODS[i].value === method) {
      return PAYMENT_METHODS[i].label;
    }
  }
  return method || "Other";
}

function getCategoryLabel(category) {
  if (!category) {
    return "Other";
  }
  const words = category.toLowerCase().split("_");
  const labels = [];
  for (let index = 0; index < words.length; index = index + 1) {
    const word = words[index];
    labels.push(word.charAt(0).toUpperCase() + word.slice(1));
  }
  return labels.join(" ");
}

function getPaymentTone(method) {
  if (method === "CASH") {
    return "green";
  }
  if (method === "BANK") {
    return "blue";
  }
  if (method === "PERSONAL") {
    return "amber";
  }
  return "neutral";
}

function createEmptyForm(categories) {
  let category = "OTHER";
  if (categories.length > 0) {
    category = categories[0];
  }
  return {
    amount: "",
    category: category,
    description: "",
    expense_date: getManilaIsoDateOffset(0),
    payment_method: "CASH"
  };
}

function getFormFromExpense(expense) {
  return {
    amount: String(expense.amount),
    category: expense.category,
    description: expense.description,
    expense_date: expense.expense_date,
    payment_method: expense.payment_method
  };
}

export function ExpensesPage(props) {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortKey, setSortKey] = useState("date");
  const [sortDirection, setSortDirection] = useState("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [form, setForm] = useState(createEmptyForm([]));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const showSkeleton = useDelayedSkeleton(loading) && loading;

  async function loadExpenses() {
    setLoading(true);
    setErrorBanner("");
    try {
      const list = await listExpenses({
        category: categoryFilter,
        from_date: fromDate,
        to_date: toDate,
        limit: 100
      });
      setExpenses(list || []);
      setHasLoaded(true);
    } catch (error) {
      setErrorBanner(error.message);
      setHasLoaded(true);
    } finally {
      setLoading(false);
    }
  }

  async function loadCategories() {
    try {
      const list = await listExpenseCategories();
      setCategories(list || []);
      if (!editingExpense) {
        setForm(createEmptyForm(list || []));
      }
    } catch (error) {
      setErrorBanner(error.message);
    }
  }

  useEffect(function loadInitialData() {
    loadCategories();
  }, []);

  useEffect(
    function reloadFilteredExpenses() {
      loadExpenses();
    },
    [categoryFilter, fromDate, toDate]
  );

  function updateForm(fieldName, value) {
    setForm(function update(previous) {
      const next = Object.assign({}, previous);
      next[fieldName] = value;
      return next;
    });
  }

  function openCreateModal() {
    setEditingExpense(null);
    setForm(createEmptyForm(categories));
    setFormError("");
    setModalOpen(true);
  }

  function openEditModal(expense) {
    setEditingExpense(expense);
    setForm(getFormFromExpense(expense));
    setFormError("");
    setModalOpen(true);
  }

  function closeModal() {
    if (!submitting) {
      setModalOpen(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    if (form.description.trim().length === 0) {
      setFormError("Description is required.");
      return;
    }
    if (!editingExpense && form.payment_method === "CASH" && !props.activeShift) {
      setFormError("Open a cash drawer shift before recording a cash expense.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        amount: amount,
        category: form.category,
        description: form.description,
        expense_date: form.expense_date,
        payment_method: form.payment_method
      };
      if (!editingExpense && form.payment_method === "CASH") {
        payload.shift_id = props.activeShift.shift_id;
      }
      let saved;
      if (editingExpense) {
        saved = await updateExpense(editingExpense.expense_id, payload);
      } else {
        saved = await createExpense(payload);
      }
      setExpenses(function replaceSaved(previous) {
        if (!editingExpense) {
          return [saved].concat(previous);
        }
        const next = [];
        for (let index = 0; index < previous.length; index = index + 1) {
          if (previous[index].expense_id === saved.expense_id) {
            next.push(saved);
          } else {
            next.push(previous[index]);
          }
        }
        return next;
      });
      setModalOpen(false);
      if (form.payment_method === "CASH" && typeof props.onShiftChange === "function") {
        await props.onShiftChange();
      }
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) {
      return;
    }
    const targetExpense = deleteTarget;
    setDeleting(true);
    setErrorBanner("");
    try {
      await deleteExpense(targetExpense.expense_id);
      setExpenses(function removeDeleted(previous) {
        const next = [];
        for (let index = 0; index < previous.length; index = index + 1) {
          if (previous[index].expense_id !== targetExpense.expense_id) {
            next.push(previous[index]);
          }
        }
        return next;
      });
      setDeleteTarget(null);
      if (targetExpense.payment_method === "CASH" && typeof props.onShiftChange === "function") {
        await props.onShiftChange();
      }
    } catch (error) {
      setErrorBanner(error.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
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
      setSortDirection("desc");
    }
    setCurrentPage(1);
  }

  let totalAmount = 0;
  let cashAmount = 0;
  for (let index = 0; index < expenses.length; index = index + 1) {
    totalAmount = totalAmount + Number(expenses[index].amount || 0);
    if (expenses[index].payment_method === "CASH") {
      cashAmount = cashAmount + Number(expenses[index].amount || 0);
    }
  }

  let formModal = null;
  if (modalOpen) {
    let modalTitle = "Record Expense";
    let submitLabel = "Record expense";
    if (editingExpense) {
      modalTitle = "Edit Expense";
      submitLabel = "Save changes";
    }
    let cashHelper = null;
    if (form.payment_method === "CASH") {
      let message = "Cash will be deducted from the active shift.";
      if (!props.activeShift && !editingExpense) {
        message = "Open a cash drawer shift before saving.";
      }
      cashHelper = <p className="text-xs text-[#777777]">{message}</p>;
    }
    formModal = (
      <Modal
        open={true}
        onClose={closeModal}
        dismissDisabled={submitting}
        title={modalTitle}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <ErrorBanner message={formError} />}
          <Input
            label="Amount"
            type="number"
            step="0.01"
            min="0.01"
            value={form.amount}
            onChange={function changeAmount(event) {
              updateForm("amount", event.target.value);
            }}
            required={true}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Category"
              value={form.category}
              onChange={function changeCategory(event) {
                updateForm("category", event.target.value);
              }}
              options={categories.map(function mapCategory(category) {
                return { value: category, label: getCategoryLabel(category) };
              })}
            />
            <Select
              label="Paid from"
              value={form.payment_method}
              disabled={Boolean(editingExpense)}
              onChange={function changePaymentMethod(event) {
                updateForm("payment_method", event.target.value);
              }}
              options={PAYMENT_METHODS}
            />
          </div>
          <Input
            label="Date"
            type="date"
            value={form.expense_date}
            onChange={function changeDate(event) {
              updateForm("expense_date", event.target.value);
            }}
            required={true}
          />
          <Input
            label="Description"
            value={form.description}
            onChange={function changeDescription(event) {
              updateForm("description", event.target.value);
            }}
            placeholder="What was this expense for?"
            required={true}
          />
          {cashHelper}
          <FormActions
            onCancel={closeModal}
            confirmLabel={submitLabel}
            submitting={submitting}
            disabled={submitting}
            className="border-t border-[#E9E9E9] pt-4"
          />
        </form>
      </Modal>
    );
  }

  const sortedExpenses = expenses.slice().sort(function compareExpenses(a, b) {
    let dir = 1;
    if (sortDirection === "desc") {
      dir = -1;
    }
    if (sortKey === "amount") {
      let deleteConfirmMessage = "";
  let deleteConfirmDetails = null;
  if (deleteTarget) {
    deleteConfirmMessage =
      'Are you sure you want to delete "' +
      deleteTarget.description +
      '" (' +
      formatPeso(deleteTarget.amount) +
      ")? This action cannot be undone.";
    if (deleteTarget.payment_method === "CASH") {
      deleteConfirmDetails =
        "Since this was paid from cash on hand, your active cash drawer balance will be updated.";
    }
  }

  return (Number(a.amount || 0) - Number(b.amount || 0)) * dir;
    }
    return String(a.expense_date || "").localeCompare(String(b.expense_date || "")) * dir;
  });

  const paginatedExpenses = paginateItems(sortedExpenses, currentPage, 25);
  const visibleExpenses = paginatedExpenses.items;
  const hasFilters = Boolean(categoryFilter || fromDate || toDate);

  let content = null;
  let mobileContent = null;
  if (!hasLoaded && showSkeleton) {
    content = (
      <div className="p-5">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="mt-4 h-5 w-full" />
        <Skeleton className="mt-4 h-5 w-4/5" />
      </div>
    );
    mobileContent = (
      <div className="rounded-2xl border border-[#E9E9E9] bg-white p-5">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="mt-4 h-5 w-4/5" />
      </div>
    );
  } else if (hasLoaded && expenses.length === 0) {
    let emptyAction = {
      label: "Record expense",
      onClick: openCreateModal
    };
    let emptyMsg = "No expenses recorded yet.";
    if (hasFilters) {
      emptyMsg = "No expenses recorded for this filter or date range.";
      emptyAction = {
        label: "Clear Filters",
        variant: "secondary",
        onClick: function clearFilters() {
          setCategoryFilter("");
          setFromDate("");
          setToDate("");
          setCurrentPage(1);
        }
      };
    }
    content = <EmptyState message={emptyMsg} action={emptyAction} />;
    mobileContent = <EmptyState message={emptyMsg} action={emptyAction} />;
  } else if (hasLoaded && visibleExpenses.length > 0) {
    content = (
      <DataTable
        stickyHead={true}
        headRow={
          <tr>
            <SortableHeader
              label="Date"
              sortKey="date"
              activeSortKey={sortKey}
              sortDirection={sortDirection}
              onSort={handleSort}
            />
            <th className="px-3.5 py-3 lg:px-5">Category</th>
            <th className="px-3.5 py-3 lg:px-5">Description</th>
            <th className="px-3.5 py-3 lg:px-5">Paid from</th>
            <SortableHeader
              label="Amount"
              sortKey="amount"
              activeSortKey={sortKey}
              sortDirection={sortDirection}
              onSort={handleSort}
              align="right"
              className="px-3.5 lg:px-5"
            />
            <th className="px-3.5 py-3 text-right lg:px-5">Actions</th>
          </tr>
        }
      >
        {visibleExpenses.map(function renderExpense(expense) {
          let deleteConfirmMessage = "";
  let deleteConfirmDetails = null;
  if (deleteTarget) {
    deleteConfirmMessage =
      'Are you sure you want to delete "' +
      deleteTarget.description +
      '" (' +
      formatPeso(deleteTarget.amount) +
      ")? This action cannot be undone.";
    if (deleteTarget.payment_method === "CASH") {
      deleteConfirmDetails =
        "Since this was paid from cash on hand, your active cash drawer balance will be updated.";
    }
  }

  return (
            <tr key={expense.expense_id} className="hover:bg-[#EEEEED]/50">
              <td className="px-3.5 py-3.5 font-mono text-xs whitespace-nowrap lg:px-5">
                {formatSmartDate(expense.expense_date)}
              </td>
              <td className="px-3.5 py-3.5 lg:px-5">
                <Badge tone="neutral">{getCategoryLabel(expense.category)}</Badge>
              </td>
              <td className="px-3.5 py-3.5 text-sm text-[#171717] lg:px-5">{expense.description}</td>
              <td className="px-3.5 py-3.5 lg:px-5">
                <Badge tone={getPaymentTone(expense.payment_method)}>
                  {getPaymentLabel(expense.payment_method)}
                </Badge>
              </td>
              <td className="px-3.5 py-3.5 text-right font-mono text-sm font-bold whitespace-nowrap lg:px-5">
                {formatPeso(expense.amount)}
              </td>
              <td className="px-3.5 py-3.5 lg:px-5">
                <div className="flex justify-end gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={function edit() {
                      openEditModal(expense);
                    }}
                    ariaLabel={"Edit " + expense.description}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={function requestDelete() {
                      setDeleteTarget(expense);
                    }}
                    ariaLabel={"Delete " + expense.description}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </td>
            </tr>
          );
        })}
      </DataTable>
    );

    mobileContent = visibleExpenses.map(function renderExpenseCard(expense) {
      let deleteConfirmMessage = "";
  let deleteConfirmDetails = null;
  if (deleteTarget) {
    deleteConfirmMessage =
      'Are you sure you want to delete "' +
      deleteTarget.description +
      '" (' +
      formatPeso(deleteTarget.amount) +
      ")? This action cannot be undone.";
    if (deleteTarget.payment_method === "CASH") {
      deleteConfirmDetails =
        "Since this was paid from cash on hand, your active cash drawer balance will be updated.";
    }
  }

  return (
        <div
          key={expense.expense_id}
          className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-sm text-[#171717]">{expense.description}</div>
              <div className="mt-0.5 font-mono text-xs text-[#777777]">
                {formatSmartDate(expense.expense_date)}
              </div>
            </div>
            <div className="font-mono text-base font-bold text-[#171717] shrink-0">
              {formatPeso(expense.amount)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{getCategoryLabel(expense.category)}</Badge>
            <Badge tone={getPaymentTone(expense.payment_method)}>
              {getPaymentLabel(expense.payment_method)}
            </Badge>
          </div>

          <div className="flex items-center gap-2 border-t border-[#E9E9E9] pt-2.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={function edit() {
                openEditModal(expense);
              }}
              className="flex-1 justify-center"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              onClick={function requestDelete() {
                setDeleteTarget(expense);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>
      );
    });
  }

  let deleteConfirmMessage = "";
  let deleteConfirmDetails = null;
  if (deleteTarget) {
    deleteConfirmMessage =
      'Are you sure you want to delete "' +
      deleteTarget.description +
      '" (' +
      formatPeso(deleteTarget.amount) +
      ")? This action cannot be undone.";
    if (deleteTarget.payment_method === "CASH") {
      deleteConfirmDetails =
        "Since this was paid from cash on hand, your active cash drawer balance will be updated.";
    }
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader
        title="Expenses"
        subtitle="Track operating costs and cash paid from the drawer."
        stackOnMobile={true}
      >
        <Button variant="primary" onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Record expense
        </Button>
      </PageHeader>
      {errorBanner && <ErrorBanner message={errorBanner} className="mb-4" />}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Total expenses" value={formatPeso(totalAmount)} icon={WalletCards} />
        <StatCard label="Cash paid" value={formatPeso(cashAmount)} icon={WalletCards} />
        <StatCard label="Records" value={String(expenses.length)} icon={CalendarDays} />
      </div>
      <FilterToolbar
        search={
          <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              ariaLabel="Filter by category"
              value={categoryFilter}
              onChange={function changeCategoryFilter(event) {
                setCategoryFilter(event.target.value);
                setCurrentPage(1);
              }}
              options={[{ value: "", label: "All categories" }].concat(
                categories.map(function mapCategory(category) {
                  return { value: category, label: getCategoryLabel(category) };
                })
              )}
            />
            <Input
              type="date"
              ariaLabel="Expenses from date"
              value={fromDate}
              onChange={function changeFromDate(event) {
                setFromDate(event.target.value);
                setCurrentPage(1);
              }}
            />
            <Input
              type="date"
              ariaLabel="Expenses to date"
              value={toDate}
              onChange={function changeToDate(event) {
                setToDate(event.target.value);
                setCurrentPage(1);
              }}
            />
          </div>
        }
      />
      <div className="space-y-3 md:hidden">
        {mobileContent}
        <Pagination
          totalItems={sortedExpenses.length}
          pageSize={25}
          currentPage={paginatedExpenses.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="expenses"
        />
      </div>
      <div className="hidden md:flex md:flex-col flex-1 overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
        <div className="flex-1 overflow-auto">
          {content}
        </div>
        <Pagination
          totalItems={sortedExpenses.length}
          pageSize={25}
          currentPage={paginatedExpenses.currentPage}
          onPageChange={setCurrentPage}
          itemLabel="expenses"
        />
      </div>
      {formModal}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onCancel={function cancelDelete() {
          if (!deleting) {
            setDeleteTarget(null);
          }
        }}
        title="Delete Expense"
        message={deleteConfirmMessage}
        details={deleteConfirmDetails}
        confirmLabel="Delete Expense"
        confirmVariant="danger"
        submitting={deleting}
        onConfirm={handleConfirmDelete}
      />
    </PageLayout>
  );
}
