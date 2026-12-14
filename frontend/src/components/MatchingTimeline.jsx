import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  Info,
  ChevronDown,
  ClipboardList,
  Clock,
} from "lucide-react";
import {
  buildMatchingCheckpoints,
  buildTimelineItems,
} from "../lib/formatters";

const TIMELINE_STYLES = {
  success: {
    icon: CheckCircle2,
    wrap: "bg-emerald-500/10 border-emerald-500/35",
    iconColor: "text-emerald-400",
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    label: "Contacted",
  },
  blocked: {
    icon: ShieldAlert,
    wrap: "bg-rose-500/10 border-rose-500/40",
    iconColor: "text-rose-400",
    badge: "bg-rose-500/20 text-rose-300 border-rose-500/35",
    label: "Consent Block",
  },
  warning: {
    icon: AlertTriangle,
    wrap: "bg-amber-500/10 border-amber-500/30",
    iconColor: "text-amber-300",
    badge: "bg-amber-500/15 text-amber-200 border-amber-500/30",
    label: "Excluded / Unreachable",
  },
  info: {
    icon: Info,
    wrap: "bg-sky-500/10 border-sky-500/30",
    iconColor: "text-sky-400",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    label: "Update",
  },
};

const STEP_TONE = {
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  amber: "bg-amber-500/15 text-amber-200 border-amber-500/35",
  blue: "bg-sky-500/15 text-sky-300 border-sky-500/35",
};

export default function MatchingTimeline({
  traceLogs = [],
  finalResponse = "",
  isLoading = false,
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);

  const timelineItems = buildTimelineItems(traceLogs, finalResponse);
  const checkpoints = buildMatchingCheckpoints(traceLogs);

  return (
    <div className="space-y-6">
      {/* Human-Readable Outreach Timeline */}
      <div className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Outreach Coordination Timeline
              </h3>
              <p className="text-xs text-gray-400">
                Clear summary of donor screening, consent verification, and voice contact outcomes
              </p>
            </div>
          </div>

          <span className="inline-flex items-center rounded-full bg-white/5 border border-white/10 px-3 py-1 text-xs font-medium text-gray-300 self-start sm:self-auto">
            {timelineItems.length} Outcome{timelineItems.length === 1 ? "" : "s"}
          </span>
        </div>

        {timelineItems.length === 0 ? (
          <div className="rounded-xl bg-gray-950/50 border border-white/10 p-6 text-center text-sm text-gray-400">
            Submit a donor request above to view donor-by-donor screening and outreach outcomes.
          </div>
        ) : (
          <div className="relative space-y-3 pl-4 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-white/10">
            {timelineItems.map((item, idx) => {
              const style = TIMELINE_STYLES[item.kind] || TIMELINE_STYLES.info;
              const Icon = style.icon;
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.24) }}
                  className="relative"
                >
                  <span
                    className={`absolute -left-[13px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-gray-950 ${
                      item.kind === "success"
                        ? "bg-emerald-400"
                        : item.kind === "blocked"
                        ? "bg-rose-400"
                        : item.kind === "warning"
                        ? "bg-amber-400"
                        : "bg-sky-400"
                    }`}
                  />

                  <div
                    className={`rounded-xl border p-3.5 transition-colors ${style.wrap}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${style.iconColor}`} />
                        <div>
                          <div className="text-sm font-medium text-white leading-snug">
                            {item.title}
                          </div>
                          {item.detail && (
                            <div className="text-xs text-gray-300 mt-0.5">
                              {item.detail}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        {item.ts && (
                          <span className="text-[11px] text-gray-400">
                            {item.ts}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Matching Details (Plain-English Operational Steps) */}
      <div className="overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10">
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-white/[0.04] transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <ClipboardList className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">
                Matching Details
              </div>
              <div className="text-xs text-gray-400">
                Step-by-step clinical verification and outreach sequence
              </div>
            </div>
            {isLoading && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-ping" />
                In Progress
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline-flex items-center rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[11px] text-gray-300">
              {checkpoints.length} Checkpoints
            </span>
            <motion.div
              animate={{ rotate: detailsOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
              className="text-gray-400"
            >
              <ChevronDown className="h-4 w-4" />
            </motion.div>
          </div>
        </button>

        <AnimatePresence initial={false}>
          {detailsOpen && (
            <motion.div
              key="matching-details-body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden border-t border-white/10"
            >
              <div className="max-h-80 overflow-y-auto p-4 space-y-2">
                {checkpoints.length === 0 ? (
                  <p className="text-xs text-gray-400 py-3 text-center">
                    No matching checkpoints recorded yet for the active session.
                  </p>
                ) : (
                  checkpoints.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-gray-950/55 border border-white/10 px-3.5 py-2.5"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-semibold text-gray-300 mt-0.5">
                          {cp.step}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white">
                            {cp.eventDescription}
                            {cp.donorId && cp.donorId !== "—" ? ` · ${cp.donorId}` : ""}
                          </div>
                          <div className="text-xs text-gray-400 truncate">
                            {cp.actionTaken}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 pl-8 sm:pl-0">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            STEP_TONE[cp.tone] || STEP_TONE.blue
                          }`}
                        >
                          {cp.status}
                        </span>
                        <span className="text-[11px] text-gray-500">
                          {cp.dateTimeLabel}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
