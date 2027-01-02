import { useEffect, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { getFilteredNavItems } from "../navigation.js";

function isPageInItems(items, pageKey) {
  for (let index = 0; index < items.length; index = index + 1) {
    if (items[index].key === pageKey) {
      return true;
    }
  }
  return false;
}

export function BottomNav(props) {
  const [moreOpen, setMoreOpen] = useState(false);

  let userRole = null;
  if (props && props.currentUser) {
    userRole = props.currentUser.role;
  }
  const items = getFilteredNavItems(userRole, props.capabilities);

  const hasOverflow = items.length > 5;
  let visibleItems = items;
  let overflowItems = [];
  if (hasOverflow) {
    visibleItems = items.slice(0, 4);
    overflowItems = items.slice(4);
  }

  useEffect(
    function closeMoreOnPageChange() {
      setMoreOpen(false);
    },
    [props.activePage]
  );

  useEffect(
    function closeMoreOnEscape() {
      if (!moreOpen || typeof window === "undefined") {
        return;
      }
      function handleKeyDown(event) {
        if (event.key === "Escape") {
          setMoreOpen(false);
        }
      }
      window.addEventListener("keydown", handleKeyDown);
      return function cleanup() {
        window.removeEventListener("keydown", handleKeyDown);
      };
    },
    [moreOpen]
  );

  let slotCount = visibleItems.length;
  if (hasOverflow) {
    slotCount = 5;
  }

  let gridClass = "grid h-full w-full ";
  if (slotCount === 4) {
    gridClass = gridClass + "grid-cols-4";
  } else if (slotCount === 5) {
    gridClass = gridClass + "grid-cols-5";
  } else {
    gridClass = gridClass + "grid-flow-col auto-cols-fr";
  }

  const overflowActive = isPageInItems(overflowItems, props.activePage);

  function selectPage(pageKey) {
    setMoreOpen(false);
    props.onNavigate(pageKey);
  }

  let overflowPanel = null;
  if (hasOverflow && moreOpen) {
    overflowPanel = (
      <>
        <div
          className="fixed inset-0 bottom-16 z-30 bg-[#171717]/40 md:hidden"
          onClick={function closeBackdrop() {
            setMoreOpen(false);
          }}
          aria-hidden="true"
        />
        <div
          id="mobile-more-nav"
          role="menu"
          aria-label="More navigation"
          className="fixed right-2 bottom-16 left-2 z-40 rounded-2xl border border-white/10 bg-[#171717] p-2 shadow-xl md:hidden"
        >
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
            {overflowItems.map(function renderOverflowItem(item) {
              const IconComponent = item.icon;
              const isActive = props.activePage === item.key;

              let itemClass =
                "flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] ";
              let ariaCurrent = undefined;
              if (isActive) {
                ariaCurrent = "page";
                itemClass = itemClass + "bg-[#B9F36B] text-[#171717] font-semibold";
              } else {
                itemClass = itemClass + "text-[#A3A3A3] hover:bg-white/10 hover:text-white";
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  aria-current={ariaCurrent}
                  onClick={function onSelectOverflow() {
                    selectPage(item.key);
                  }}
                  className={itemClass}
                >
                  <IconComponent className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  let moreButton = null;
  if (hasOverflow) {
    const isMoreHighlighted = moreOpen || overflowActive;
    let moreButtonClass =
      "flex min-w-0 flex-col items-center justify-center gap-1 py-1 font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] ";
    let moreIconClass = "h-5 w-5 shrink-0 ";
    if (isMoreHighlighted) {
      moreButtonClass = moreButtonClass + "text-white font-semibold";
      moreIconClass = moreIconClass + "text-[#B9F36B]";
    } else {
      moreButtonClass = moreButtonClass + "text-[#A3A3A3] hover:text-white";
      moreIconClass = moreIconClass + "text-[#A3A3A3]";
    }

    moreButton = (
      <button
        type="button"
        aria-expanded={moreOpen}
        aria-controls="mobile-more-nav"
        aria-haspopup="menu"
        onClick={function toggleMore() {
          setMoreOpen(!moreOpen);
        }}
        className={moreButtonClass}
      >
        <MoreHorizontal className={moreIconClass} />
        <span className="max-w-full truncate px-0.5 text-3xs sm:text-tiny">More</span>
      </button>
    );
  }

  return (
    <>
      {overflowPanel}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 flex h-16 pb-[env(safe-area-inset-bottom)] border-t border-[#171717] bg-[#171717] select-none md:hidden"
      >
        <div className={gridClass}>
          {visibleItems.map(function renderBottomItem(item) {
            const IconComponent = item.icon;
            const isActive = props.activePage === item.key;

            let ariaCurrent = undefined;
            let buttonClass =
              "flex min-w-0 flex-col items-center justify-center gap-1 py-1 font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] ";
            if (isActive) {
              ariaCurrent = "page";
              buttonClass = buttonClass + "text-white font-semibold";
            } else {
              buttonClass = buttonClass + "text-[#A3A3A3] hover:text-white";
            }

            let iconClass = "h-5 w-5 shrink-0 ";
            if (isActive) {
              iconClass = iconClass + "text-[#B9F36B]";
            } else {
              iconClass = iconClass + "text-[#A3A3A3]";
            }

            return (
              <button
                key={item.key}
                type="button"
                aria-current={ariaCurrent}
                onClick={function onSelectPrimary() {
                  selectPage(item.key);
                }}
                className={buttonClass}
              >
                <IconComponent className={iconClass} />
                <span className="max-w-full truncate px-0.5 text-3xs sm:text-tiny">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
          {moreButton}
        </div>
      </nav>
    </>
  );
}
