import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export function SortableHeader(props) {
  const isActive = props.activeSortKey === props.sortKey;
  let ariaSort = "none";
  let SortIcon = ArrowUpDown;
  let iconClass = "h-3.5 w-3.5 text-[#777777] shrink-0";

  if (isActive) {
    if (props.sortDirection === "desc") {
      ariaSort = "descending";
      SortIcon = ArrowDown;
    } else {
      ariaSort = "ascending";
      SortIcon = ArrowUp;
    }
    iconClass = "h-3.5 w-3.5 text-[#171717] shrink-0";
  }

  let thClass = "px-5 py-3 whitespace-nowrap";
  let btnJustify = "justify-start";
  if (props.align === "right") {
    thClass = "px-5 py-3 text-right whitespace-nowrap";
    btnJustify = "justify-end ml-auto";
  }
  if (props.className) {
    thClass = thClass + " " + props.className;
  }

  return (
    <th className={thClass} aria-sort={ariaSort}>
      <button
        type="button"
        onClick={function handleSortClick() {
          props.onSort(props.sortKey);
        }}
        className={
          "inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 -mx-1 font-semibold text-[#171717] hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#171717] cursor-pointer transition-colors " +
          btnJustify
        }
      >
        <span>{props.label}</span>
        <SortIcon className={iconClass} aria-hidden="true" />
      </button>
    </th>
  );
}

export function DataTable(props) {
  let headClass = "bg-[#EEEEED] border-b border-[#E9E9E9] text-xs font-semibold text-[#171717]";
  if (props.stickyHead) {
    headClass = "sticky top-0 z-10 " + headClass;
  }

  return (
    <table className="w-full border-collapse text-left">
      <thead className={headClass}>{props.headRow}</thead>
      <tbody className="divide-y divide-[#E9E9E9]">{props.children}</tbody>
    </table>
  );
}
