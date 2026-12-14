import { createElement, lazy, Suspense, useEffect, useState } from "react";
import { LogOut, Maximize, Minimize, Store, Wallet } from "lucide-react";
import { api, clearAuthToken, getAuthToken, subscribeToSessionExpiry } from "./api.js";
import { sanitizeCartItems } from "./cart.js";
import { useFullscreen } from "./fullscreen.js";
import { Sidebar } from "./components/Sidebar.jsx";
import { BottomNav } from "./components/BottomNav.jsx";
import { UserManagementModal } from "./components/UserManagementModal.jsx";
import {
  DEFAULT_CAPABILITIES,
  getPageFromPath,
  getPageTitle,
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
function reportStorageError(error) {
  if (import.meta.env.DEV && typeof console !== "undefined" && console.warn) {
        console.warn("Retail Management System local storage is unavailable.", error);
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

  const [posCartItems, setPosCartItems] = useState(function initPosCart() {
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
  });

  const [posOrderDiscount, setPosOrderDiscount] = useState(function initPosDiscount() {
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
  });

  const [posProductsCache, setPosProductsCache] = useState(undefined);
  const [customersCache, setCustomersCache] = useState(undefined);

  useEffect(
    function persistCart() {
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
    },
    [posCartItems]
  );

  useEffect(
    function persistDiscount() {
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
      const result = await api.getActiveShift(userId);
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
        const status = await api.getAuthStatus();
        let loadedCapabilities = DEFAULT_CAPABILITIES;
        try {
          const capabilityResult = await api.getCapabilities();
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
          const user = await api.getMe();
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
    api.logout().catch(function () {
      // ignore network error on logout
    });
    clearAuthToken();
    clearSignedInState();
    setPosCartItems([]);
    setPosOrderDiscount(0);
    setPosProductsCache(undefined);
    setCustomersCache(undefined);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem("storeflow_pos_cart");
        window.localStorage.removeItem("storeflow_pos_discount");
      } catch (error) {
        reportStorageError(error);
      }
    }
    handleNavigate("pos");
  }

  // Initial SSR or loading check
  if (!authChecked) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F5F5F4] text-[#171717]">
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

  function cacheCatalogProducts(loadedProducts) {
    if (sessionToken === getAuthToken()) {
      setPosProductsCache(loadedProducts);
    }
  }

  function cacheCustomersList(loadedCustomers) {
    if (sessionToken === getAuthToken()) {
      setCustomersCache(loadedCustomers);
    }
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
        initialProducts={posProductsCache}
        onCatalogLoaded={cacheCatalogProducts}
      />
    );
  } else if (activePage === "inventory") {
    pageElement = (
      <InventoryPage
        currentUser={currentUser}
        capabilities={activeCapabilities}
        initialProducts={posProductsCache}
        onCatalogLoaded={cacheCatalogProducts}
      />
    );
  } else if (activePage === "customers") {
    if (isPageEnabled("customers", activeCapabilities)) {
      pageElement = (
        <CustomersPage
          currentUser={currentUser}
          initialCustomers={customersCache}
          onCustomersLoaded={cacheCustomersList}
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
  } else {
    pageElement = (
      <NotFoundPage
        onNavigate={handleNavigate}
        currentUser={currentUser}
        requestedPath={activePage}
      />
    );
  }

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

  const openUserHandler = function openUserManagement() {
    setUserModalOpen(true);
  };

  let mobileDrawerElement = null;
  if (activeCapabilities.cash_drawer) {
    mobileDrawerElement = (
      <button
        type="button"
        onClick={openShiftHandler}
        title={mobileShiftTitle}
        aria-label={mobileShiftTitle}
        className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-[#A3A3A3] hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F5F5F4] md:flex-row">
      {/* Mobile Top Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#171717] bg-[#171717] px-4 text-white select-none md:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#B9F36B] text-[#171717]">
            <Store className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-bold leading-tight">Retail Management</div>
            <div className="text-2xs text-[#A3A3A3]">{getPageTitle(activePage)}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {mobileDrawerElement}
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-2xs font-semibold text-white"
            title={currentUser.full_name + " (" + currentUser.role + ")"}
          >
            {mobileInitials}
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={fullscreenTitle}
            aria-label={fullscreenTitle}
            className="p-1.5 text-[#A3A3A3] hover:text-white cursor-pointer transition-colors"
          >
            {fullscreenIcon}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 text-[#A3A3A3] hover:text-rose-300 cursor-pointer transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        capabilities={activeCapabilities}
        activeShift={activeShift}
        onLogout={handleLogout}
        onOpenShiftModal={openShiftHandler}
      />

      <main className="flex flex-1 overflow-hidden pb-16 md:pb-0">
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

export function App(props) {
  return createElement(AuthenticatedApp, props);
}
