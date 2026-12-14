import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  RefreshCw,
  Search,
  ShieldCheck,
  Clock,
  Lock,
} from "lucide-react";
import { fetchAuditLogs } from "../lib/api";
import { toActivityRow } from "../lib/formatters";

const TIME_RANGES = [
  { id: "1h", label: "Last 1 Hour" },
  { id: "24h", label: "Last 24 Hours" },
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "custom", label: "Custom Date Range" },
];

const STATUS_BADGE = {
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  amber: "bg-amber-500/15 text-amber-200 border-amber-500/35",
  blue: "bg-sky-500/15 text-sky-300 border-sky-500/35",
};

const COLUMNS = [
  { key: "tsMs", label: "Date/Time" },
  { key: "eventDescription", label: "Event Description" },
  { key: "donorId", label: "Donor ID" },
  { key: "actionTaken", label: "Action Taken" },
  { key: "status", label: "Status" },
];

export default function ComplianceHistoryPage() {
  const [rawLogs, setRawLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  const [timeRange, setTimeRange] = useState("30d");
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState("tsMs");
  const [sortDir, setSortDir] = useState("desc");

  const loadHistory = async () => {
    setLoading(true);
    setUnavailable(false);
    try {
      const res = await fetchAuditLogs({
        range: timeRange,
        start_date: timeRange === "custom" ? customStart : "",
        end_date: timeRange === "custom" ? customEnd : "",
        search: searchQuery,
        limit: 500,
      });
      setRawLogs(Array.isArray(res.logs) ? res.logs : []);
    } catch {
      setRawLogs([]);
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [timeRange, customStart, customEnd]);

  const rows = useMemo(
    () => rawLogs.map((rec, idx) => toActivityRow(rec, idx)),
    [rawLogs]
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (!q) return true;
      const hay = `${row.dateTimeLabel} ${row.eventDescription} ${row.donorId} ${row.actionTaken} ${row.status}`.toLowerCase();
      return hay.includes(q);
    });

    return [...filtered].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "number" && typeof bv === "number") {
        return sortDir === "asc" ? av - bv : bv - av;
      }
      const as = String(av || "").toLowerCase();
      const bs = String(bv || "").toLowerCase();
      if (as < bs) return sortDir === "asc" ? -1 : 1;
      if (as > bs) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [rows, searchQuery, sortKey, sortDir]);

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "tsMs" ? "desc" : "asc");
    }
  };

  const blockedCount = useMemo(
    () => filteredAndSortedRows.filter((r) => r.isBlocked).length,
    [filteredAndSortedRows]
  );

  return (
    <div className="space-y-6">
      {/* Top Filter & Compliance Banner */}
      <div className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Compliance &amp; Activity History
              </h2>
              <p className="text-xs text-gray-400">
                Immutable record of clinical donor screenings, outreach SMS dispatches, and privacy &amp; consent controls
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300">
              <Lock className="h-3.5 w-3.5" />
              Immutable Records
            </span>
            <span className="rounded-full bg-white/5 border border-white/10 px-3 py-1 text-xs font-medium text-gray-300 tabular-nums">
              {filteredAndSortedRows.length} Records
            </span>
            {blockedCount > 0 && (
              <span className="rounded-full bg-rose-500/10 border border-rose-500/35 px-3 py-1 text-xs font-medium text-rose-300 tabular-nums">
                {blockedCount} Consent Blocks
              </span>
            )}
            <button
              type="button"
              onClick={loadHistory}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-3.5 py-1.5 text-xs font-medium text-white transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Time-Range Filter Bar */}
        <div className="pt-3 border-t border-white/10 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400 mr-1">
              <Clock className="h-3.5 w-3.5 text-sky-400" />
              Time Range:
            </span>
            {TIME_RANGES.map((range) => {
              const active = timeRange === range.id;
              return (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => setTimeRange(range.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition border ${
                    active
                      ? "bg-sky-600 text-white border-sky-500 shadow-sm shadow-sky-600/30"
                      : "bg-gray-950/60 text-gray-300 border-white/10 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {range.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full xl:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Donor ID, event, status..."
              className="w-full rounded-xl bg-gray-950/70 border border-white/10 pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none focus:border-sky-500/50"
            />
          </div>
        </div>

        {timeRange === "custom" && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-950/60 border border-white/10 p-3">
            <div className="flex items-center gap-2 text-xs text-gray-300">
              <Calendar className="h-3.5 w-3.5 text-sky-400" />
              <span>From</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg bg-gray-900 border border-white/15 px-2.5 py-1 text-xs text-white outline-none focus:border-sky-500/60"
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-300">
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg bg-gray-900 border border-white/15 px-2.5 py-1 text-xs text-white outline-none focus:border-sky-500/60"
              />
            </div>
          </div>
        )}
      </div>

      {/* Sortable Data Table */}
      <div className="overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10">
        {loading && rawLogs.length === 0 ? (
          <div className="p-8 space-y-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-11 animate-pulse rounded-xl bg-white/5 border border-white/10"
              />
            ))}
          </div>
        ) : filteredAndSortedRows.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/10 border border-sky-500/25 text-sky-400">
              <Calendar className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-white">
              No activity found for this time period
            </h3>
            <p className="text-xs text-gray-400 max-w-md mx-auto">
              {unavailable
                ? "Compliance records could not be retrieved right now. Please try refreshing."
                : "Try expanding the selected time window or clearing your search filter."}
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {timeRange !== "30d" && (
                <button
                  type="button"
                  onClick={() => setTimeRange("30d")}
                  className="rounded-xl bg-sky-600 hover:bg-sky-500 px-3.5 py-1.5 text-xs font-medium text-white transition"
                >
                  Show Last 30 Days
                </button>
              )}
              <button
                type="button"
                onClick={loadHistory}
                className="rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 px-3.5 py-1.5 text-xs font-medium text-gray-200 transition"
              >
                Refresh Activity
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-gray-950/60">
                  {COLUMNS.map((col) => {
                    const active = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400 select-none whitespace-nowrap"
                      >
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
                        >
                          <span>{col.label}</span>
                          {active ? (
                            sortDir === "asc" ? (
                              <ChevronUp className="h-3.5 w-3.5 text-sky-400" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-sky-400" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-gray-600" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {filteredAndSortedRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors hover:bg-white/[0.04] ${
                      row.isBlocked ? "bg-rose-500/[0.04]" : ""
                    }`}
                  >
                    <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap tabular-nums">
                      {row.dateTimeLabel}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-white whitespace-nowrap">
                      {row.eventDescription}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-gray-200 whitespace-nowrap">
                      {row.donorId !== "—" ? (
                        <span className="rounded-md bg-white/10 border border-white/10 px-2 py-0.5 text-[11px]">
                          {row.donorId}
                        </span>
                      ) : (
                        <span className="text-gray-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-300 min-w-[260px]">
                      {row.actionTaken}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE[row.tone] || STATUS_BADGE.blue
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
