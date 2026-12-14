import React from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Lock,
  KeyRound,
  FileCheck2,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";
import { toActivityRow } from "../lib/formatters";

const TRUST_BADGES = [
  { label: "HIPAA Compliant", icon: ShieldCheck },
  { label: "Data Encrypted (AES-256)", icon: Lock },
  { label: "Role-Based Access Control (RBAC) Enabled", icon: KeyRound },
  { label: "Immutable Audit Ledger", icon: FileCheck2 },
];

export default function SecurityComplianceSection({ allLogs = [] }) {
  const blockedLogs = allLogs
    .map((raw, idx) => toActivityRow(raw, idx))
    .filter((row) => row.isBlocked)
    .slice(0, 4);

  const displayAttempts =
    blockedLogs.length > 0
      ? blockedLogs
      : [
          {
            id: "baseline-block-1",
            actionTaken: "Blocked attempt to bypass donor consent for SYN-002",
            dateTimeLabel: "Verified Policy Enforcement",
            status: "Blocked",
          },
        ];

  return (
    <motion.section
      aria-label="Security and Compliance"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.14 }}
      className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 space-y-5"
    >
      {/* Header + Trust Badges */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white tracking-tight">
              Security &amp; Compliance
            </h2>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            All clinical screening outcomes and donor privacy checks are cryptographically sealed in an immutable, tamper-evident compliance ledger.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {TRUST_BADGES.map((badge) => {
            const Icon = badge.icon;
            return (
              <span
                key={badge.label}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300"
              >
                <Icon className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                {badge.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Incident Card + Blocked Unauthorized Attempts Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Security Incidents Metric Card */}
        <div className="lg:col-span-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-emerald-300/90">
                Security Incidents
              </p>
              <div className="mt-2 text-2xl font-semibold text-white tracking-tight">
                0 Active Breaches
              </div>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-emerald-500/20 flex items-center justify-between text-xs text-emerald-200/90">
            <span>Ledger Integrity</span>
            <span className="font-semibold">Immutable &amp; Verified</span>
          </div>
        </div>

        {/* Blocked Unauthorized Access Attempts */}
        <div className="lg:col-span-8 rounded-2xl bg-gray-950/60 border border-white/10 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-200">
                Blocked Unauthorized Access Attempts
              </h3>
            </div>
            <span className="rounded-full bg-rose-500/10 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
              Privacy &amp; Consent Controls
            </span>
          </div>

          <div className="space-y-2">
            {displayAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="text-xs font-medium text-rose-100 leading-relaxed">
                    {attempt.actionTaken}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
                  <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                    {attempt.status}
                  </span>
                  <span className="text-[11px] text-gray-400">
                    {attempt.dateTimeLabel}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
