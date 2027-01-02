import { useEffect, useState } from "react";
import { listAuditLogs } from "../api.js";
import { formatSmartDateTime } from "../format.js";
import { getPageDescription } from "../navigation.js";
import { Badge } from "../components/Badge.jsx";
import { DataTable } from "../components/DataTable.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ErrorBanner } from "../components/ErrorBanner.jsx";
import { PageHeader } from "../components/PageHeader.jsx";
import { PageLayout } from "../components/PageLayout.jsx";
import { Pagination } from "../components/Pagination.jsx";
import { Skeleton } from "../components/Skeleton.jsx";
import { useDelayedSkeleton } from "../use-delayed-skeleton.js";

const PAGE_SIZE = 25;

function cleanPath(path) {
  if (!path || typeof path !== "string") {
    return "";
  }
  return path.split("?")[0].replace(/\/+$/, "") || "/";
}

export function formatAuditActivity(method, path) {
  const requestMethod = String(method || "GET").toUpperCase();
  const requestPath = cleanPath(path);

  if (requestPath === "/api/auth/login") {
    return "Signed in";
  }
  if (requestPath === "/api/auth/logout") {
    return "Signed out";
  }
  if (requestPath === "/api/auth/setup") {
    return "Set up the owner account";
  }
  if (requestPath === "/api/auth/change-pin") {
    return "Changed a PIN";
  }
  if (requestPath === "/api/auth/status") {
    return "Checked sign-in status";
  }
  if (requestPath === "/api/auth/me") {
    return "Viewed account details";
  }
  if (requestPath === "/api/users" || requestPath.startsWith("/api/users/")) {
    if (requestMethod === "POST") {
      return "Added a staff account";
    }
    if (requestMethod === "PATCH") {
      return "Updated a staff account";
    }
    return "Viewed staff accounts";
  }
  if (requestPath.startsWith("/api/products/export")) {
    return "Exported the product catalog";
  }
  if (requestPath.startsWith("/api/products/template")) {
    return "Downloaded a product template";
  }
  if (requestPath.startsWith("/api/products/import")) {
    return "Imported products";
  }
  if (requestPath === "/api/products/low-stock") {
    return "Viewed low-stock products";
  }
  if (requestPath.startsWith("/api/products/barcode/")) {
    return "Looked up a barcode";
  }
  if (requestPath.includes("/options")) {
    if (requestMethod === "GET") {
      return "Viewed product selling options";
    }
    return "Updated product selling options";
  }
  if (requestPath.endsWith("/image") || requestPath.endsWith("/image-url")) {
    return "Updated a product image";
  }
  if (requestPath === "/api/products") {
    if (requestMethod === "POST") {
      return "Added a product";
    }
    return "Viewed the product catalog";
  }
  if (requestPath.startsWith("/api/products/")) {
    if (requestMethod === "PATCH") {
      return "Updated a product";
    }
    if (requestMethod === "DELETE") {
      return "Deleted a product";
    }
    return "Viewed a product";
  }
  if (requestPath === "/api/inventory/stock-in") {
    return "Added stock";
  }
  if (requestPath === "/api/inventory/adjust") {
    return "Adjusted inventory";
  }
  if (requestPath.startsWith("/api/categories")) {
    if (requestMethod === "POST") {
      return "Added a product category";
    }
    return "Viewed product categories";
  }
  if (requestPath.startsWith("/api/suppliers")) {
    if (requestMethod === "POST") {
      return "Added a supplier";
    }
    return "Viewed suppliers";
  }
  if (requestPath.startsWith("/api/units")) {
    return "Viewed product units";
  }
  if (requestPath === "/api/sales/calculate") {
    return "Calculated a sale total";
  }
  if (requestPath.endsWith("/returns")) {
    return "Processed a return";
  }
  if (requestPath === "/api/sales") {
    if (requestMethod === "POST") {
      return "Completed a sale";
    }
    return "Viewed sales";
  }
  if (requestPath.startsWith("/api/sales/")) {
    return "Viewed sale details";
  }
  if (requestPath.includes("/payments")) {
    return "Recorded a customer payment";
  }
  if (requestPath.startsWith("/api/customers")) {
    if (requestMethod === "POST") {
      return "Added a customer";
    }
    if (requestMethod === "PATCH") {
      return "Updated a customer";
    }
    return "Viewed customer records";
  }
  if (requestPath === "/api/shifts/open") {
    return "Opened a cash drawer shift";
  }
  if (requestPath.endsWith("/close")) {
    return "Closed a cash drawer shift";
  }
  if (requestPath.includes("/movements")) {
    return "Recorded a cash movement";
  }
  if (requestPath.startsWith("/api/shifts")) {
    return "Viewed cash drawer activity";
  }
  if (requestPath === "/api/settings") {
    if (requestMethod === "PATCH") {
      return "Updated store settings";
    }
    return "Viewed store settings";
  }
  if (requestPath === "/api/settings/backup") {
    return "Downloaded a database backup";
  }
  if (requestPath === "/api/settings/cloud-sync") {
    return "Started a cloud backup";
  }
  if (requestPath.startsWith("/api/expenses")) {
    if (requestMethod === "POST") {
      return "Added an expense";
    }
    if (requestMethod === "PATCH") {
      return "Updated an expense";
    }
    if (requestMethod === "DELETE") {
      return "Deleted an expense";
    }
    return "Viewed expenses";
  }
  if (requestPath.startsWith("/api/reports")) {
    return "Viewed reports";
  }
  if (requestPath.startsWith("/api/audit-logs")) {
    return "Viewed the audit log";
  }
  if (requestPath === "/api/health" || requestPath === "/api/capabilities") {
    return "Checked system status";
  }
  return "Performed a system action";
}

export function formatAuditResult(statusCode) {
  const numericStatus = Number(statusCode);
  if (numericStatus >= 200 && numericStatus < 300) {
    return "Completed";
  }
  if (numericStatus >= 300 && numericStatus < 400) {
    return "Redirected";
  }
  if (numericStatus === 401 || numericStatus === 403) {
    return "Access denied";
  }
  if (numericStatus === 404) {
    return "Not found";
  }
  if (numericStatus === 429) {
    return "Too many attempts";
  }
  if (numericStatus >= 500) {
    return "System error";
  }
  return "Could not complete";
}

function getStatusTone(statusCode) {
  if (statusCode >= 500) {
    return "red";
  }
  if (statusCode >= 400) {
    return "amber";
  }
  if (statusCode >= 200 && statusCode < 300) {
    return "green";
  }
  return "neutral";
}

function getActorLabel(log) {
  if (log.actor_username) {
    return log.actor_username;
  }
  return "Anonymous";
}

function getRoleLabel(role) {
  if (role === "OWNER") {
    return "Owner";
  }
  if (role === "CASHIER") {
    return "Cashier";
  }
  return role || "";
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const showSkeleton = useDelayedSkeleton(loading) && !hasLoaded;

  useEffect(function loadAuditLogs() {
    let isCancelled = false;

    async function load() {
      setLoading(true);
      setErrorMessage("");
      try {
        const result = await listAuditLogs({
          limit: PAGE_SIZE,
          offset: (currentPage - 1) * PAGE_SIZE
        });
        if (isCancelled) {
          return;
        }
        setLogs(result && Array.isArray(result.items) ? result.items : []);
        setTotalLogs(result && Number(result.total) >= 0 ? Number(result.total) : 0);
        setHasLoaded(true);
      } catch (error) {
        if (!isCancelled) {
          setErrorMessage(error.message);
          setHasLoaded(true);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return function cancelLoad() {
      isCancelled = true;
    };
  }, [currentPage]);

  let content = null;
  let mobileContent = null;
  if (showSkeleton) {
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
  } else if (hasLoaded && logs.length === 0) {
    content = (
      <EmptyState
        message="No activity recorded yet."
        description="Requests made through the store API will appear here."
      />
    );
    mobileContent = content;
  } else {
    content = (
      <DataTable
        stickyHead={true}
        headRow={
          <tr>
            <th className="px-3.5 py-3 lg:px-5">Time</th>
            <th className="px-3.5 py-3 lg:px-5">User</th>
            <th className="px-3.5 py-3 lg:px-5">Activity</th>
            <th className="px-3.5 py-3 lg:px-5">Result</th>
            <th className="hidden px-3.5 py-3 lg:table-cell lg:px-5">Source</th>
          </tr>
        }
      >
        {logs.map(function renderAuditLog(log) {
          return (
            <tr key={log.audit_log_id} className="text-sm text-[#171717]">
              <td className="whitespace-nowrap px-3.5 py-3 text-xs text-[#777777] lg:px-5">
                {formatSmartDateTime(log.created_at)}
              </td>
              <td className="px-3.5 py-3 lg:px-5">
                <div className="font-medium">{getActorLabel(log)}</div>
                {log.actor_role && (
                  <div className="mt-0.5 text-xs text-[#777777]">
                    {getRoleLabel(log.actor_role)}
                  </div>
                )}
              </td>
              <td className="px-3.5 py-3 lg:px-5">
                <div className="font-medium">{formatAuditActivity(log.method, log.path)}</div>
                <div className="mt-0.5 max-w-[14rem] md:max-w-[16rem] lg:max-w-md xl:max-w-xl truncate text-xs text-[#777777]">
                  Technical details: {String(log.method || "GET") + " " + String(log.path || "")}
                </div>
              </td>
              <td className="px-3.5 py-3 lg:px-5">
                <Badge tone={getStatusTone(Number(log.status_code))}>
                  {formatAuditResult(log.status_code)}
                </Badge>
                <div className="mt-1 text-xs text-[#777777]">
                  Code {String(log.status_code)}
                </div>
              </td>
              <td className="hidden whitespace-nowrap px-3.5 py-3 text-xs text-[#777777] lg:table-cell lg:px-5">
                {log.ip_address || "Unknown"}
              </td>
            </tr>
          );
        })}
      </DataTable>
    );

    mobileContent = logs.map(function renderMobileAuditLog(log) {
      let roleText = "";
      if (log.actor_role) {
        roleText = " (" + getRoleLabel(log.actor_role) + ")";
      }
      return (
        <div
          key={log.audit_log_id}
          className="rounded-2xl border border-[#E9E9E9] bg-white p-4 space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#171717]">
                {formatAuditActivity(log.method, log.path)}
              </div>
              <div className="mt-0.5 text-xs text-[#777777]">
                {getActorLabel(log) + roleText}
              </div>
            </div>
            <Badge tone={getStatusTone(Number(log.status_code))} className="shrink-0">
              {formatAuditResult(log.status_code)}
            </Badge>
          </div>
          <div className="truncate font-mono text-2xs text-[#777777]">
            {String(log.method || "GET") + " " + String(log.path || "")}
          </div>
          <div className="flex items-center justify-between border-t border-[#E9E9E9] pt-2 text-2xs text-[#777777]">
            <span>{formatSmartDateTime(log.created_at)}</span>
            <span>{log.ip_address || "Unknown"}</span>
          </div>
        </div>
      );
    });
  }

  return (
    <PageLayout scroll="mobile">
      <PageHeader
        title="Audit Log"
        subtitle={getPageDescription("audit-logs")}
      />
      <ErrorBanner message={errorMessage} className="mb-4" />
      <div className="space-y-3 md:hidden">
        {mobileContent}
        <Pagination
          totalItems={totalLogs}
          pageSize={PAGE_SIZE}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="audit events"
        />
      </div>
      <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white md:flex">
        <div className="min-h-0 flex-1 overflow-auto">{content}</div>
        <Pagination
          totalItems={totalLogs}
          pageSize={PAGE_SIZE}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          itemLabel="audit events"
        />
      </div>
    </PageLayout>
  );
}
