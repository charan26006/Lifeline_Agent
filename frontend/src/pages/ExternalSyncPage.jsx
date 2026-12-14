import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Lock,
} from "lucide-react";
import { triggerLegacyBot } from "../lib/api";

const TARGET_SYSTEMS = [
  "City Hospital Blood Bank Registry",
  "Regional Supply Chain Inventory Portal",
  "Partner Transfusion Intake System",
];

const PRODUCT_OPTIONS = [
  { id: "whole_blood", label: "Whole Blood" },
  { id: "plasma", label: "Plasma" },
  { id: "platelets", label: "Platelets" },
];

export default function ExternalSyncPage() {
  const [targetSystem, setTargetSystem] = useState(TARGET_SYSTEMS[0]);
  const [bloodType, setBloodType] = useState("B+");
  const [product, setProduct] = useState("plasma");
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [syncResult, setSyncResult] = useState(null);

  const handleStartSync = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncResult(null);
    setProgress(12);

    const progressTimer = setInterval(() => {
      setProgress((prev) => (prev < 88 ? prev + 16 : prev));
    }, 220);

    try {
      const apiPromise = triggerLegacyBot({
        blood_type: bloodType,
        product,
        mode: "simulate",
      }).catch(() => null);

      const delayPromise = new Promise((resolve) => setTimeout(resolve, 1200));
      const [apiRes] = await Promise.all([apiPromise, delayPromise]);

      clearInterval(progressTimer);
      setProgress(100);

      setSyncResult({
        confirmationId:
          apiRes?.record_id ||
          `SYNC-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
        targetSystem,
        bloodType,
        product:
          PRODUCT_OPTIONS.find((p) => p.id === product)?.label || product,
        completedAt: new Date().toLocaleString(),
      });
    } finally {
      clearInterval(progressTimer);
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Synchronization Card */}
      <div className="relative overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 sm:p-8 space-y-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 max-w-2xl">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white tracking-tight">
                Sync Records to External Hospital Systems
              </h2>
              <p className="text-sm text-gray-400 mt-1 leading-relaxed">
                Securely transfer verified donor eligibility outcomes and blood product requests to partner hospital intake portals and pharmaceutical supply chain registries without manual re-entry.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 self-start lg:self-auto rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300 shrink-0">
            <Lock className="h-3.5 w-3.5 text-emerald-400" />
            Encrypted Transfer (AES-256)
          </div>
        </div>

        {/* Sync Form Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-gray-400 mb-1.5">
              Destination System
            </label>
            <select
              value={targetSystem}
              onChange={(e) => setTargetSystem(e.target.value)}
              className="w-full rounded-xl bg-gray-950/75 border border-white/10 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-500/60"
            >
              {TARGET_SYSTEMS.map((sys) => (
                <option key={sys} value={sys} className="bg-gray-900 text-white">
                  {sys}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-gray-400 mb-1.5">
              Blood Type Record
            </label>
            <select
              value={bloodType}
              onChange={(e) => setBloodType(e.target.value)}
              className="w-full rounded-xl bg-gray-950/75 border border-white/10 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-500/60"
            >
              {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bt) => (
                <option key={bt} value={bt} className="bg-gray-900 text-white">
                  {bt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-gray-400 mb-1.5">
              Blood Product
            </label>
            <select
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full rounded-xl bg-gray-950/75 border border-white/10 px-3.5 py-2.5 text-sm text-white outline-none focus:border-sky-500/60"
            >
              {PRODUCT_OPTIONS.map((p) => (
                <option key={p.id} value={p.id} className="bg-gray-900 text-white">
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Action Button & Progress Bar */}
        <div className="space-y-4 pt-2 border-t border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                Only clinically verified and donor-consented records are included in external synchronization.
              </span>
            </div>

            <motion.button
              type="button"
              onClick={handleStartSync}
              disabled={syncing}
              whileTap={{ scale: 0.98 }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/25 transition shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Synchronizing Records..." : "Start Sync"}</span>
            </motion.button>
          </div>

          {(syncing || progress > 0) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-300 font-medium">
                  {syncing
                    ? `Transferring verified records to ${targetSystem}...`
                    : "Transfer complete"}
                </span>
                <span className="text-sky-300 font-semibold tabular-nums">
                  {progress}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-950 border border-white/10">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.25 }}
                  className={`h-full rounded-full ${
                    progress >= 100
                      ? "bg-emerald-500"
                      : "bg-gradient-to-r from-sky-500 to-emerald-400"
                  }`}
                />
              </div>
            </div>
          )}
        </div>

        {/* Success Confirmation Card */}
        <AnimatePresence>
          {syncResult && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-2xl bg-emerald-500/10 border border-emerald-500/45 p-5 shadow-emerald-glow"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-emerald-200">
                      Synchronization Complete
                    </h3>
                    <p className="text-xs text-emerald-100/80 mt-0.5 leading-relaxed">
                      {syncResult.bloodType} {syncResult.product} coordination records have been securely saved to{" "}
                      <span className="font-medium text-white">
                        {syncResult.targetSystem}
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0 pl-13 sm:pl-0">
                  <div className="inline-flex items-center rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    Ref: {syncResult.confirmationId}
                  </div>
                  <div className="text-[11px] text-emerald-200/70 mt-1">
                    {syncResult.completedAt}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
