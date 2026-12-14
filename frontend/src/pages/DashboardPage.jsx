import React from "react";
import { motion } from "framer-motion";
import {
  Users,
  CheckCircle2,
  PhoneCall,
  ShieldAlert,
  AlertCircle,
} from "lucide-react";
import MetricCard from "../components/MetricCard";
import DonorRequestForm from "../components/DonorRequestForm";
import DonorMap from "../components/DonorMap";
import MatchingTimeline from "../components/MatchingTimeline";
import SecurityComplianceSection from "../components/SecurityComplianceSection";

export default function DashboardPage({
  metrics,
  bloodType,
  product,
  radiusKm,
  onBloodTypeChange,
  onProductChange,
  onRadiusChange,
  onSubmitRequest,
  isRunning,
  errorMsg,
  finalResponse,
  traceLogs,
  allAuditLogs,
  mapHospital,
  mapDonors,
}) {
  return (
    <div className="space-y-6">
      {/* Top Row: 4 Clinical Metric Cards */}
      <section aria-label="Donor Coordination Metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard
            title="Donors Screened"
            value={metrics.donors_screened ?? 0}
            subtitle="Evaluated against clinical laboratory guidelines"
            icon={Users}
            tone="blue"
            delay={0}
          />
          <MetricCard
            title="Eligible"
            value={metrics.eligible ?? 0}
            badge="Clinically Cleared"
            subtitle="Passed hemoglobin & health safety checks"
            icon={CheckCircle2}
            tone="emerald"
            delay={0.04}
          />
          <MetricCard
            title="Contacted"
            value={metrics.contacted ?? 0}
            badge="SMS Dispatched"
            subtitle="Reached via automated SMS outreach system"
            icon={PhoneCall}
            tone="blue"
            delay={0.08}
          />
          <MetricCard
            title="Consent Blocks"
            value={metrics.consent_blocks ?? 0}
            badge="Protected"
            subtitle="Held by Privacy & Consent Controls"
            icon={ShieldAlert}
            tone="rose"
            delay={0.12}
          />
        </div>
      </section>

      {/* Calm Error Alert */}
      {errorMsg && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-start gap-3 rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 text-sm text-rose-100"
        >
          <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-rose-200">
              Unable to Complete Request
            </div>
            <div className="text-xs text-rose-200/85 mt-0.5">{errorMsg}</div>
          </div>
        </motion.div>
      )}

      {/* Donor Request Form */}
      <DonorRequestForm
        bloodType={bloodType}
        product={product}
        radiusKm={radiusKm}
        onBloodTypeChange={onBloodTypeChange}
        onProductChange={onProductChange}
        onRadiusChange={onRadiusChange}
        onSubmit={onSubmitRequest}
        isLoading={isRunning}
      />

      {/* Interactive Hospital & Eligible Donors Map */}
      <DonorMap
        hospital={mapHospital}
        donors={mapDonors}
        radiusKm={radiusKm}
      />

      {/* Human-Readable Outreach Timeline + Collapsible Matching Details */}
      <MatchingTimeline
        traceLogs={traceLogs}
        finalResponse={finalResponse}
        isLoading={isRunning}
      />

      {/* Dedicated Security & Compliance Section */}
      <SecurityComplianceSection allLogs={allAuditLogs} />
    </div>
  );
}
