import { useState } from "react";
import { ChevronLeft, ChevronRight, LogOut, Maximize, Minimize, Store, Wallet } from "lucide-react";
import { getFilteredNavItems, groupNavItems } from "../navigation.js";
import { APP_VERSION } from "../version.js";
import { useFullscreen } from "../fullscreen.js";

export function Sidebar(props) {
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [collapsed, setCollapsed] = useState(function initCollapsed() {
    try {
      return localStorage.getItem("storeflow_sidebar_collapsed") === "true";
    } catch (error) {
      return false;
    }
  });

  const user = props.currentUser;
  let initials = "OW";
  let displayName = "Store Owner";
  let displayRole = "Owner";
  if (user) {
    if (user.full_name) {
      const parts = user.full_name.trim().split(/\s+/);
      if (parts.length >= 2) {
        initials = (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      } else if (parts.length === 1 && parts[0].length >= 2) {
        initials = parts[0].slice(0, 2).toUpperCase();
      }
    } else if (user.username) {
      initials = user.username.slice(0, 2).toUpperCase();
    }
    displayName = user.full_name || user.username;
    if (user.role === "OWNER") {
      displayRole = "Owner";
    } else {
      displayRole = "Cashier";
    }
  }

  let userRole = null;
  if (user) {
    userRole = user.role;
  }
  const navItems = getFilteredNavItems(userRole, props.capabilities);
  const navGroups = groupNavItems(navItems);

  function handleToggle() {
    const nextState = !collapsed;
    setCollapsed(nextState);
    try {
      localStorage.setItem("storeflow_sidebar_collapsed", String(nextState));
    } catch (error) {
      // ignore storage error
    }
  }

  let asideClass =
    "hidden md:flex shrink-0 flex-col bg-[#171717] text-white select-none transition-all duration-200 ease-in-out ";
  if (collapsed) {
    asideClass = asideClass + "w-20";
  } else {
    asideClass = asideClass + "w-20 lg:w-60";
  }

  let headerClass = "relative flex items-center justify-center py-5 lg:justify-start lg:px-5";
  let brandNameClass =
    "hidden lg:block text-sm font-bold text-white leading-tight overflow-hidden whitespace-nowrap transition-all duration-200 ease-in-out motion-reduce:transition-none";
  let brandGroupClass = "flex items-center lg:gap-3";
  let toggleClass =
    "hidden lg:inline-flex absolute right-4 rounded-lg p-1.5 text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] cursor-pointer transition-colors";
  let toggleTitle = "Collapse sidebar";
  let toggleIcon = <ChevronLeft className="h-4 w-4" />;
  if (collapsed) {
    headerClass = "flex flex-col items-center gap-3 py-6";
    brandNameClass = brandNameClass + " max-w-0 max-h-0 opacity-0";
    brandGroupClass = "flex items-center gap-0";
    toggleClass =
      "hidden lg:inline-flex rounded-lg p-1.5 text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] cursor-pointer transition-colors";
    toggleTitle = "Expand sidebar";
    toggleIcon = <ChevronRight className="h-4 w-4" />;
  } else {
    brandNameClass = brandNameClass + " max-w-32 max-h-6 opacity-100";
  }

  const headerElement = (
    <div className={headerClass}>
      <div className={brandGroupClass}>
        <div
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B9F36B] text-[#171717] shrink-0"
          title="Retail Store"
        >
          <Store className="h-5 w-5" />
        </div>
        <div className={brandNameClass}>Retail Store</div>
      </div>
      <button
        type="button"
        onClick={handleToggle}
        className={toggleClass}
        title={toggleTitle}
        aria-label={toggleTitle}
      >
        {toggleIcon}
      </button>
    </div>
  );

  let logoutButton = null;
  if (props.onLogout) {
    logoutButton = (
      <button
        type="button"
        onClick={props.onLogout}
        title="Sign out"
        aria-label="Sign out"
        className="p-1.5 text-[#A3A3A3] hover:bg-rose-500/20 hover:text-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] rounded-lg cursor-pointer transition-colors"
      >
        <LogOut className="h-4 w-4" />
      </button>
    );
  }

  let fullscreenTitle = "Fullscreen";
  let fullscreenIcon = <Maximize className="h-4 w-4" />;
  if (isFullscreen) {
    fullscreenTitle = "Exit Fullscreen";
    fullscreenIcon = <Minimize className="h-4 w-4" />;
  }

  const fullscreenButton = (
    <button
      type="button"
      onClick={toggleFullscreen}
      className="p-1.5 text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] rounded-lg cursor-pointer transition-colors"
      title={fullscreenTitle}
      aria-label={fullscreenTitle}
    >
      {fullscreenIcon}
    </button>
  );

  let cashDrawerButton = null;
  let collapsedDrawerButton = null;
  if (props.capabilities && props.capabilities.cash_drawer && props.onOpenShiftModal) {
    let dotTone = "bg-amber-400";
    let statusLabel = "No Shift";
    let drawerTitle = "Cash Drawer (No Active Shift)";
    if (props.activeShift) {
      dotTone = "bg-[#B9F36B]";
      statusLabel = "Shift Open";
      drawerTitle = "Cash Drawer (Shift Open)";
    }
    cashDrawerButton = (
      <button
        type="button"
        onClick={props.onOpenShiftModal}
        className="flex w-full items-center justify-between rounded-xl bg-white/5 px-3 py-2.5 text-xs font-medium text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] transition cursor-pointer"
        title="Cash Drawer & Shifts"
      >
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-[#A3A3A3]" />
          <span>Cash Drawer</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={"h-2 w-2 rounded-full " + dotTone} />
          <span className="text-2xs text-white/80">{statusLabel}</span>
        </div>
      </button>
    );
    collapsedDrawerButton = (
      <button
        type="button"
        onClick={props.onOpenShiftModal}
        title={drawerTitle}
        aria-label={drawerTitle}
        className="relative p-2 text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] rounded-lg cursor-pointer transition-colors"
      >
        <Wallet className="h-4 w-4" />
        <span className={"absolute right-1.5 top-1.5 h-2 w-2 rounded-full " + dotTone} />
      </button>
    );
  }

  let drawerElement = null;
  if (cashDrawerButton) {
    if (collapsed) {
      drawerElement = (
        <div className="flex justify-center pb-3">
          {collapsedDrawerButton}
        </div>
      );
    } else {
      drawerElement = (
        <>
          <div className="flex justify-center pb-3 lg:hidden">
            {collapsedDrawerButton}
          </div>
          <div className="hidden px-3 pb-3 lg:block">{cashDrawerButton}</div>
        </>
      );
    }
  }

  let footerElement = null;
  const compactFooter = (
    <div className="border-t border-white/10 p-3 flex flex-col items-center gap-2">
      <div
        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white shrink-0"
        title={displayName + " (" + displayRole + ")"}
      >
        {initials}
      </div>
      {fullscreenButton}
      {logoutButton}
      <div className="text-3xs text-[#777777]" title={"Version " + APP_VERSION}>
        v{APP_VERSION}
      </div>
    </div>
  );

  if (collapsed) {
    footerElement = compactFooter;
  } else {
    footerElement = (
      <>
        <div className="lg:hidden">{compactFooter}</div>
        <div className="hidden border-t border-white/10 px-4 py-3 space-y-2 lg:block">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-white">{displayName}</div>
                <div className="text-tiny text-[#A3A3A3]">{displayRole}</div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {fullscreenButton}
              {logoutButton}
            </div>
          </div>
          <div className="pt-1 text-3xs text-[#777777]">Version {APP_VERSION}</div>
        </div>
      </>
    );
  }

  return (
    <aside className={asideClass}>
      {headerElement}

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
        {navGroups.map(function renderGroup(group, groupIndex) {
          let groupHeader = null;
          if (!collapsed) {
            groupHeader = (
              <>
                {groupIndex > 0 && <div className="mx-2 my-1 border-t border-white/10 lg:hidden" />}
                <div className="hidden px-3 pb-1 text-3xs font-semibold uppercase tracking-wider text-[#777777] lg:block">
                  {group.label}
                </div>
              </>
            );
          } else if (groupIndex > 0) {
            groupHeader = <div className="mx-2 my-1 border-t border-white/10" />;
          }

          return (
            <div key={group.key} className="space-y-1">
              {groupHeader}
              {group.items.map(function renderNavItem(item) {
                const IconComponent = item.icon;
                const isActive = props.activePage === item.key;
                let itemClass =
                  "flex w-full min-h-[40px] items-center rounded-xl text-xs font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] ";
                if (collapsed) {
                  itemClass = itemClass + "justify-center px-0 py-2.5 ";
                } else {
                  itemClass = itemClass + "justify-center px-0 py-2.5 lg:justify-start lg:gap-3 lg:px-3.5 ";
                }

                let ariaCurrent = undefined;
                if (isActive) {
                  ariaCurrent = "page";
                  itemClass = itemClass + "bg-[#B9F36B] text-[#171717] font-semibold shadow-xs";
                } else {
                  itemClass = itemClass + "text-[#A3A3A3] hover:bg-white/5 hover:text-white";
                }

                let labelSpan = <span className="hidden lg:inline truncate">{item.label}</span>;
                if (collapsed) {
                  labelSpan = null;
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={ariaCurrent}
                    onClick={function selectPage() {
                      props.onNavigate(item.key);
                    }}
                    title={item.label}
                    className={itemClass}
                  >
                    <IconComponent className="h-4 w-4 shrink-0" />
                    {labelSpan}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {drawerElement}
      {footerElement}
    </aside>
  );
}
