import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button.jsx";

export function paginateItems(items, currentPage, pageSize) {
  const safeItems = items || [];
  let safeSize = Number(pageSize);
  if (!Number.isFinite(safeSize) || safeSize < 1) {
    safeSize = 25;
  }
  const totalItems = safeItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));

  let safePage = Number(currentPage);
  if (!Number.isFinite(safePage) || safePage < 1) {
    safePage = 1;
  }
  if (safePage > totalPages) {
    safePage = totalPages;
  }

  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);
  let startItem = 0;
  if (totalItems > 0) {
    startItem = startIndex + 1;
  }
  return {
    items: safeItems.slice(startIndex, endIndex),
    currentPage: safePage,
    totalPages: totalPages,
    totalItems: totalItems,
    pageSize: safeSize,
    startItem: startItem,
    endItem: endIndex
  };
}

export function Pagination(props) {
  const totalItems = Number(props.totalItems) || 0;
  const pageSize = Number(props.pageSize) || 25;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  if (totalItems <= pageSize) {
    return null;
  }

  let currentPage = Number(props.currentPage) || 1;
  if (currentPage < 1) {
    currentPage = 1;
  }
  if (currentPage > totalPages) {
    currentPage = totalPages;
  }

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  let itemLabel = "items";
  if (props.itemLabel) {
    itemLabel = props.itemLabel;
  }

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E9E9E9] bg-white px-4 py-3 text-xs text-[#777777] sm:px-5"
      role="navigation"
      aria-label="Pagination"
    >
      <div>
        Showing{" "}
        <span className="font-mono font-semibold text-[#171717]">
          {String(startItem) + "–" + String(endItem)}
        </span>{" "}
        of{" "}
        <span className="font-mono font-semibold text-[#171717]">
          {String(totalItems)}
        </span>{" "}
        {itemLabel}
      </div>

      <div className="flex items-center gap-2">
        <span className="font-mono text-xs text-[#777777]">
          {"Page " + String(currentPage) + " of " + String(totalPages)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={currentPage <= 1}
          onClick={function goPrev() {
            props.onPageChange(currentPage - 1);
          }}
          ariaLabel="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Previous</span>
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={currentPage >= totalPages}
          onClick={function goNext() {
            props.onPageChange(currentPage + 1);
          }}
          ariaLabel="Next page"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
