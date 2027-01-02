import { createElement, lazy, Suspense, useEffect, useState } from "react";
import { Store } from "lucide-react";
import {
  clearAuthToken,
  getActiveShift,
  getAuthStatus,
  getAuthToken,
  getCapabilities,
  getMe,
  logout,
  subscribeToSessionExpiry
} from "./api.js";
import { sanitizeCartItems } from "./cart.js";
import { useFullscreen } from "./fullscreen.js";
import { Sidebar } from "./components/Sidebar.jsx";
import { MobileHeader } from "./components/MobileHeader.jsx";
import { BottomNav } from "./components/BottomNav.jsx";
import { UserManagementModal } from "./components/UserManagementModal.jsx";
import {
  DEFAULT_CAPABILITIES,
  getPageFromPath,
  getPathFromPage,
  isPageEnabled
} from "./navigation.js";
import { DashboardPage } from "./pages/DashboardPage.jsx";
import { PosPage } from "./pages/PosPage.jsx";
import { TransactionsPage } from "./pages/TransactionsPage.jsx";
import { CustomersPage } from "./pages/CustomersPage.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { SetupPage } from "./pages/SetupPage.jsx";
import { NotFoundPage } from "./pages/NotFoundPage.jsx";
import { CashierShiftModal } from "./components/CashierShiftModal.jsx";
import { DebugOverlay } from "./components/DebugOverlay.jsx";

const InventoryPage = lazy(function loadInventoryPage() {
  return import("./pages/InventoryPage.jsx").then(function (module) {
    return { default: module.InventoryPage };
  });
});
const ReportsPage = lazy(function loadReportsPage() {
  return import("./pages/ReportsPage.jsx").then(function (module) {
    return { default: module.ReportsPage };
  });
});
const SettingsPage = lazy(function loadSettingsPage() {
  return import("./pages/SettingsPage.jsx").then(function (module) {
    return { default: module.SettingsPage };
  });
});
const ExpensesPage = lazy(function loadExpensesPage() {
  return import("./pages/ExpensesPage.jsx").then(function (module) {
    return { default: module.ExpensesPage };
  });
});
const AuditLogsPage = lazy(function loadAuditLogsPage() {
  return import("./pages/AuditLogsPage.jsx").then(function (module) {
    return { default: module.AuditLogsPage };
  });
});
function reportStorageError(error) {
  if (import.meta.env.DEV && typeof console !== "undefined" && console.warn) {
        console.warn("Retail Management System local storage is unavailable.", error);
  }
}

function loadStoredPosCart() {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = window.localStorage.getItem("storeflow_pos_cart");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return sanitizeCartItems(parsed);
        }
      }
    } catch (error) {
      reportStorageError(error);
    }
  }
  return [];
}

function loadStoredPosDiscount() {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const saved = window.localStorage.getItem("storeflow_pos_discount");
      if (saved) {
        const num = Number(saved);
        if (Number.isFinite(num) && num >= 0) {
          return num;
        }
      }
    } catch (error) {
      reportStorageError(error);
    }
  }
  return 0;
}

function persistStoredPosCart(posCartItems) {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      if (posCartItems.length > 0) {
        window.localStorage.setItem("storeflow_pos_cart", JSON.stringify(posCartItems));
      } else {
        window.localStorage.removeItem("storeflow_pos_cart");
      }
    } catch (error) {
      reportStorageError(error);
    }
  }
}

function persistStoredPosDiscount(posOrderDiscount) {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      if (posOrderDiscount > 0) {
        window.localStorage.setItem("storeflow_pos_discount", String(posOrderDiscount));
      } else {
        window.localStorage.removeItem("storeflow_pos_discount");
      }
    } catch (error) {
      reportStorageError(error);
    }
  }
}

function clearStoredPosSession() {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem("storeflow_pos_cart");
      window.localStorage.removeItem("storeflow_pos_discount");
    } catch (error) {
      reportStorageError(error);
    }
  }
}

function AuthenticatedApp(props) {
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  let initialActivePage = "dashboard";
  if (props && props.initialPage) {
    initialActivePage = props.initialPage;
  } else if (typeof window !== "undefined" && window.location && window.location.pathname) {
    const parsedPage = getPageFromPath(window.location.pathname);
    if (parsedPage) {
      initialActivePage = parsedPage;
    }
  }

  const [currentUser, setCurrentUser] = useState(null);
  const [isSetupRequired, setIsSetupRequired] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [capabilities, setCapabilities] = useState(null);
  const [activePage, setActivePage] = useState(initialActivePage);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [activeShift, setActiveShift] = useState(null);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);

  const [posCartItems, setPosCartItems] = useState(loadStoredPosCart);
  const [posOrderDiscount, setPosOrderDiscount] = useState(loadStoredPosDiscount);

  useEffect(
    function persistCart() {
      persistStoredPosCart(posCartItems);
    },
    [posCartItems]
  );

  useEffect(
    function persistDiscount() {
      persistStoredPosDiscount(posOrderDiscount);
    },
    [posOrderDiscount]
  );

  const sessionToken = getAuthToken();
  const activeCapabilities = capabilities || DEFAULT_CAPABILITIES;

  async function loadActiveShift(userId, token) {
    if (!activeCapabilities.cash_drawer) {
      return;
    }
    if (!token || token !== getAuthToken()) {
      return;
    }
    try {
      const result = await getActiveShift(userId);
      if (token !== getAuthToken()) {
        return;
      }
      if (result && result.shift) {
        setActiveShift(Object.assign({}, result.shift, { summary: result.summary }));
      } else {
        setActiveShift(null);
      }
    } catch (error) {
      if (token === getAuthToken()) {
        setActiveShift(null);
      }
    }
  }

  function handleNavigate(pageKey) {
    setActivePage(pageKey);
    if (
      typeof window !== "undefined" &&
      window.history &&
      typeof window.history.pushState === "function"
    ) {
      const targetPath = getPathFromPage(pageKey);
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, "", targetPath);
      }
    }
  }

  useEffect(function initRouting() {
    function handlePopState() {
      if (typeof window !== "undefined" && window.location) {
        const page = getPageFromPath(window.location.pathname);
        if (page) {
          setActivePage(page);
        } else {
          setActivePage("dashboard");
        }
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("popstate", handlePopState);
      return function cleanup() {
        window.removeEventListener("popstate", handlePopState);
      };
    }
  }, []);

  function clearSignedInState() {
    setCurrentUser(null);
    setActiveShift(null);
    setShiftModalOpen(false);
    setUserModalOpen(false);
  }

  useEffect(function watchSession() {
    return subscribeToSessionExpiry(clearSignedInState);
  }, []);

  useEffect(function initAuth() {
    let isCancelled = false;
    const initialToken = getAuthToken();

    async function checkAuth() {
      try {
        const status = await getAuthStatus();
        let loadedCapabilities = DEFAULT_CAPABILITIES;
        try {
          const capabilityResult = await getCapabilities();
          if (capabilityResult && capabilityResult.cash_drawer !== undefined) {
            loadedCapabilities = capabilityResult;
          }
        } catch (capabilityError) {
          loadedCapabilities = DEFAULT_CAPABILITIES;
        }
        setCapabilities(loadedCapabilities);
        if (isCancelled) {
          return;
        }
        if (status.is_setup_required) {
          setIsSetupRequired(true);
          setAuthChecked(true);
          return;
        }

        const token = getAuthToken();
        if (token) {
          const user = await getMe();
          if (isCancelled || token !== getAuthToken()) {
            return;
          }
          if (user) {
            setCurrentUser(user);
            if (loadedCapabilities.cash_drawer) {
              loadActiveShift(user.user_id, token);
            }
            if (initialActivePage === "dashboard" && user.role === "CASHIER") {
              setActivePage("pos");
            }
          }
        }
      } catch (error) {
        if (!isCancelled && initialToken === getAuthToken()) {
          clearAuthToken();
        }
      } finally {
        if (!isCancelled) {
          setAuthChecked(true);
        }
      }
    }

    checkAuth();
    return function cleanup() {
      isCancelled = true;
    };
  }, []);

  function handleAuthSuccess(user, token) {
    setCurrentUser(user);
    setIsSetupRequired(false);
    if (activeCapabilities.cash_drawer) {
      loadActiveShift(user.user_id, token);
    }
    if (activePage === "dashboard" && user.role === "CASHIER") {
      handleNavigate("pos");
    } else if (activePage !== "not-found") {
      handleNavigate(activePage);
    }
  }

  function handleLogout() {
    logout().catch(function () {
      // ignore network error on logout
    });
    clearAuthToken();
    clearSignedInState();
    setPosCartItems([]);
    setPosOrderDiscount(0);
    clearStoredPosSession();
    handleNavigate("pos");
  }

  // Initial SSR or loading check
  if (!authChecked) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[#F5F5F4] text-[#171717]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#171717] text-[#B9F36B]">
            <Store className="h-5 w-5" />
          </div>
          <div className="text-base font-bold">Retail Management System</div>
        </div>
      </div>
    );
  }

  if (isSetupRequired) {
    return <SetupPage onSetupSuccess={handleAuthSuccess} />;
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleAuthSuccess} />;
  }

  let openShiftHandler = null;
  let shiftChangeHandler = null;
  if (activeCapabilities.cash_drawer) {
    openShiftHandler = function openShift() {
      setShiftModalOpen(true);
    };
    shiftChangeHandler = function refreshShift() {
      if (currentUser) {
        return loadActiveShift(currentUser.user_id, sessionToken);
      }
    };
  }

  let pageElement = null;
  if (activePage === "dashboard") {
    pageElement = <DashboardPage onNavigate={handleNavigate} currentUser={currentUser} />;
  } else if (activePage === "pos") {
    pageElement = (
      <PosPage
        onNavigate={handleNavigate}
        currentUser={currentUser}
        capabilities={activeCapabilities}
        activeShift={activeShift}
        cashDrawerEnabled={Boolean(activeCapabilities.cash_drawer)}
        onOpenShiftModal={openShiftHandler}
        onShiftChange={shiftChangeHandler}
        cartItems={posCartItems}
        onCartChange={function changeCart(items) {
          if (sessionToken === getAuthToken()) {
            setPosCartItems(items);
          }
        }}
        orderDiscount={posOrderDiscount}
        onDiscountChange={function changeDiscount(discount) {
          if (sessionToken === getAuthToken()) {
            setPosOrderDiscount(discount);
          }
        }}
      />
    );
  } else if (activePage === "inventory") {
    pageElement = (
      <InventoryPage
        currentUser={currentUser}
        capabilities={activeCapabilities}
      />
    );
  } else if (activePage === "customers") {
    if (isPageEnabled("customers", activeCapabilities)) {
      pageElement = (
        <CustomersPage
          currentUser={currentUser}
        />
      );
    } else {
      pageElement = (
        <NotFoundPage
          onNavigate={handleNavigate}
          currentUser={currentUser}
          requestedPath="customers"
        />
      );
    }
  } else if (activePage === "transactions") {
    pageElement = <TransactionsPage onNavigate={handleNavigate} currentUser={currentUser} />;
  } else if (activePage === "expenses") {
    if (currentUser.role === "OWNER") {
      pageElement = (
        <ExpensesPage
          currentUser={currentUser}
          activeShift={activeShift}
          onShiftChange={shiftChangeHandler}
        />
      );
    } else {
      pageElement = (
        <NotFoundPage
          onNavigate={handleNavigate}
          currentUser={currentUser}
          requestedPath="expenses"
        />
      );
    }
  } else if (activePage === "reports") {
    if (currentUser.role === "OWNER") {
      pageElement = <ReportsPage onNavigate={handleNavigate} currentUser={currentUser} />;
    } else {
      pageElement = (
        <NotFoundPage
          onNavigate={handleNavigate}
          currentUser={currentUser}
          requestedPath="reports"
        />
      );
    }
  } else if (activePage === "settings") {
    if (currentUser.role === "OWNER") {
      pageElement = (
        <SettingsPage
          currentUser={currentUser}
          capabilities={activeCapabilities}
          onOpenUserModal={function () {
            setUserModalOpen(true);
          }}
        />
      );
    } else {
      pageElement = (
        <NotFoundPage
          onNavigate={handleNavigate}
          currentUser={currentUser}
          requestedPath="settings"
        />
      );
    }
  } else if (activePage === "audit-logs") {
    if (currentUser.role === "OWNER") {
      pageElement = <AuditLogsPage />;
    } else {
      pageElement = (
        <NotFoundPage
          onNavigate={handleNavigate}
          currentUser={currentUser}
          requestedPath="audit-logs"
        />
      );
    }
  } else {
    pageElement = (
      <NotFoundPage
        onNavigate={handleNavigate}
        currentUser={currentUser}
        requestedPath={activePage}
      />
    );
  }

  const userModalElement = (
    <UserManagementModal
      open={userModalOpen}
      onClose={function closeUsers() {
        setUserModalOpen(false);
      }}
      currentUser={currentUser}
    />
  );

  let shiftModalElement = null;
  if (activeCapabilities.cash_drawer) {
    shiftModalElement = (
      <CashierShiftModal
        open={shiftModalOpen}
        onClose={function closeShift() {
          setShiftModalOpen(false);
        }}
        currentUser={currentUser}
        activeShift={activeShift}
        onShiftChange={shiftChangeHandler}
      />
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#F5F5F4] md:flex-row">
      <MobileHeader
        currentUser={currentUser}
        activeShift={activeShift}
        activePage={activePage}
        capabilities={activeCapabilities}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onLogout={handleLogout}
        onOpenShiftModal={openShiftHandler}
      />
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        capabilities={activeCapabilities}
        activeShift={activeShift}
        onLogout={handleLogout}
        onOpenShiftModal={openShiftHandler}
      />

      <main className="flex min-w-0 flex-1 overflow-hidden pb-16 md:pb-0">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center bg-[#F5F5F4] text-sm text-[#777777]">
              Loading page...
            </div>
          }
        >
          {pageElement}
        </Suspense>
      </main>

      <BottomNav
        activePage={activePage}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        capabilities={activeCapabilities}
      />

      {userModalElement}
      {shiftModalElement}

      {import.meta.env.DEV && <DebugOverlay defaultVisible={false} />}
    </div>
  );
}

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function getAppBuildId() {
  if (typeof __APP_BUILD_ID__ !== "undefined") {
    return __APP_BUILD_ID__;
  }
  return null;
}

export async function checkForAppUpdate(currentBuildId, fetchImpl) {
  if (!currentBuildId) {
    return false;
  }
  const fetchFn = fetchImpl || fetch;
  try {
    const response = await fetchFn("/version.json?t=" + Date.now(), {
      cache: "no-store"
    });
    if (!response.ok) {
      return false;
    }
    const data = await response.json();
    if (data && typeof data.buildId === "string" && data.buildId !== currentBuildId) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function UpdatePrompt(props) {
  const visible = props && props.visible;
  if (!visible) {
    return null;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 z-50 flex items-center justify-between gap-3 rounded-xl border border-[#262626] bg-[#171717] px-3.5 py-2.5 text-xs font-medium text-white shadow-lg sm:left-auto sm:right-4 md:bottom-4"
    >
      <span>New update available</span>
      <button
        type="button"
        onClick={props.onRefresh}
        className="rounded-lg bg-[#B9F36B] px-2.5 py-1 font-semibold text-[#171717] hover:bg-[#a8e558]"
      >
        Refresh
      </button>
      <button
        type="button"
        onClick={props.onDismiss}
        aria-label="Dismiss update notification"
        className="text-[#A3A3A3] hover:text-white"
      >
        ×
      </button>
    </div>
  );
}

export function App(props) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(function setupUpdateCheck() {
    const currentBuildId = getAppBuildId();
    if (!currentBuildId) {
      return;
    }
    let active = true;

    async function check() {
      const hasUpdate = await checkForAppUpdate(currentBuildId);
      if (active && hasUpdate) {
        setUpdateAvailable(true);
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        check();
      }
    }

    const timerId = window.setInterval(check, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return function cleanup() {
      active = false;
      window.clearInterval(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  function handleRefresh() {
    window.location.reload();
  }

  function handleDismiss() {
    setDismissed(true);
  }

  let showPrompt = false;
  if (updateAvailable && !dismissed) {
    showPrompt = true;
  }

  return (
    <>
      {createElement(AuthenticatedApp, props)}
      <UpdatePrompt
        visible={showPrompt}
        onRefresh={handleRefresh}
        onDismiss={handleDismiss}
      />
    </>
  );
}
