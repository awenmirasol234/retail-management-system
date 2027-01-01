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

function getMethodTone(method) {
  if (method === "GET") {
    return "blue";
  }
  if (method === "DELETE") {
    return "red";
  }
  return "neutral";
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
  if (showSkeleton) {
    content = (
      <div className="p-5">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="mt-4 h-5 w-full" />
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
  } else {
    content = (
      <DataTable
        stickyHead={true}
        headRow={
          <tr>
            <th className="px-5 py-3">Time</th>
            <th className="px-5 py-3">Actor</th>
            <th className="px-5 py-3">Request</th>
            <th className="px-5 py-3">Status</th>
            <th className="px-5 py-3">IP address</th>
          </tr>
        }
      >
        {logs.map(function renderAuditLog(log) {
          return (
            <tr key={log.audit_log_id} className="text-sm text-[#171717]">
              <td className="whitespace-nowrap px-5 py-3 text-xs text-[#777777]">
                {formatSmartDateTime(log.created_at)}
              </td>
              <td className="px-5 py-3">
                <div className="font-medium">{getActorLabel(log)}</div>
                {log.actor_role && (
                  <div className="mt-0.5 text-xs text-[#777777]">{log.actor_role}</div>
                )}
              </td>
              <td className="px-5 py-3">
                <div className="flex items-center gap-2">
                  <Badge tone={getMethodTone(log.method)}>{log.method}</Badge>
                  <span className="max-w-[32rem] truncate font-mono text-xs">{log.path}</span>
                </div>
              </td>
              <td className="px-5 py-3">
                <Badge tone={getStatusTone(Number(log.status_code))}>
                  {String(log.status_code)}
                </Badge>
              </td>
              <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-[#777777]">
                {log.ip_address || "—"}
              </td>
            </tr>
          );
        })}
      </DataTable>
    );
  }

  return (
    <PageLayout scroll={true}>
      <PageHeader
        title="Audit Log"
        subtitle={getPageDescription("audit-logs")}
      />
      <ErrorBanner message={errorMessage} className="mb-4" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[#E9E9E9] bg-white">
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
