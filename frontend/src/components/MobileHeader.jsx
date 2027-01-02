import { LogOut, Maximize, Minimize, Store, Wallet } from "lucide-react";
import { getPageTitle } from "../navigation.js";

export function MobileHeader(props) {
  const currentUser = props.currentUser;
  const activeShift = props.activeShift;
  const activePage = props.activePage;
  const activeCapabilities = props.capabilities;
  const isFullscreen = props.isFullscreen;
  const toggleFullscreen = props.onToggleFullscreen;
  const handleLogout = props.onLogout;
  const openShiftHandler = props.onOpenShiftModal;

  let mobileInitials = "OW";
  if (currentUser) {
    if (currentUser.full_name) {
      const parts = currentUser.full_name.trim().split(/\s+/);
      if (parts.length >= 2) {
        mobileInitials = (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      } else if (parts.length === 1 && parts[0].length >= 2) {
        mobileInitials = parts[0].slice(0, 2).toUpperCase();
      }
    } else if (currentUser.username) {
      mobileInitials = currentUser.username.slice(0, 2).toUpperCase();
    }
  }

  let mobileShiftDotClass = "bg-amber-400";
  let mobileShiftTitle = "Cash Drawer (No Shift)";
  if (activeShift) {
    mobileShiftDotClass = "bg-[#B9F36B]";
    mobileShiftTitle = "Cash Drawer (Shift Open)";
  }
  let mobileDrawerElement = null;
  if (activeCapabilities.cash_drawer) {
    mobileDrawerElement = (
      <button
        type="button"
        onClick={openShiftHandler}
        title={mobileShiftTitle}
        aria-label={mobileShiftTitle}
        className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-[#A3A3A3] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] cursor-pointer transition-colors"
      >
        <Wallet className="h-4 w-4" />
        <span
          className={
            "absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full " + mobileShiftDotClass
          }
        />
      </button>
    );
  }

  let fullscreenTitle = "Fullscreen";
  let fullscreenIcon = <Maximize className="h-4 w-4" />;
  if (isFullscreen) {
    fullscreenTitle = "Exit Fullscreen";
    fullscreenIcon = <Minimize className="h-4 w-4" />;
  }

  let userTitle = "Staff";
  if (currentUser && currentUser.full_name) {
    userTitle = currentUser.full_name + " (" + currentUser.role + ")";
  } else if (currentUser && currentUser.username) {
    userTitle = currentUser.username + " (" + currentUser.role + ")";
  }

  return (
  <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#171717] bg-[#171717] px-3 sm:px-4 text-white select-none md:hidden">
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#B9F36B] text-[#171717]">
        <Store className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs font-bold leading-tight">Retail Management</div>
        <div className="truncate text-2xs text-[#A3A3A3]">{getPageTitle(activePage)}</div>
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      {mobileDrawerElement}
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-2xs font-semibold text-white"
        title={userTitle}
      >
        {mobileInitials}
      </div>
      <button
        type="button"
        onClick={toggleFullscreen}
        title={fullscreenTitle}
        aria-label={fullscreenTitle}
        className="flex h-8 w-8 items-center justify-center text-[#A3A3A3] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] rounded-lg cursor-pointer transition-colors"
      >
        {fullscreenIcon}
      </button>
      <button
        type="button"
        onClick={handleLogout}
        title="Sign out"
        aria-label="Sign out"
        className="flex h-8 w-8 items-center justify-center text-[#A3A3A3] hover:text-rose-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9F36B] rounded-lg cursor-pointer transition-colors"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  </header>
  );
}
