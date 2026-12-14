import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  HeartHandshake,
  Droplets,
  Activity,
  CheckCircle2,
  ShieldAlert,
  Calendar,
  Phone,
  MapPin,
  Loader2,
} from "lucide-react";
import { fetchDonorMe, updateDonorConsent } from "../lib/api";

const COMPONENT_LABELS = [
  { id: "whole_blood", label: "Whole Blood" },
  { id: "plasma", label: "Plasma" },
  { id: "platelets", label: "Platelets" },
];

export default function DonorPortalPage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    fetchDonorMe()
      .then((res) => setProfile(res))
      .catch((err) => setError(err.message || "Unable to load your donor profile."))
      .finally(() => setLoading(false));
  }, []);

  const handleConsentToggle = async () => {
    if (!profile || saving) return;
    const nextValue = !profile.consent_active;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const updated = await updateDonorConsent({
        consent_active: nextValue,
      });
      setProfile(updated);
      setNotice(
        updated.consent_active
          ? "Outreach consent enabled. Care coordinators may contact you for urgent blood needs."
          : "Outreach consent paused. You will not receive donation outreach messages."
      );
    } catch (err) {
      setError(err.message || "Unable to update consent preference.");
    } finally {
      setSaving(false);
    }
  };

  const handleComponentToggle = async (componentId) => {
    if (!profile || saving) return;
    const current = profile.consented_components || [];
    const exists = current.includes(componentId);
    const nextComponents = exists
      ? current.filter((c) => c !== componentId)
      : [...current, componentId];

    setSaving(true);
    setNotice("");
    setError("");
    try {
      const updated = await updateDonorConsent({
        consent_active: profile.consent_active,
        consented_components: nextComponents,
      });
      setProfile(updated);
      setNotice("Donation component preferences saved.");
    } catch (err) {
      setError(err.message || "Unable to update component preferences.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-2xl bg-white/5 border border-white/10" />
        <div className="h-48 animate-pulse rounded-2xl bg-white/5 border border-white/10" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-2xl bg-white/5 border border-white/10 p-8 text-center text-sm text-gray-300">
        {error || "Donor profile is currently unavailable."}
      </div>
    );
  }

  const labs = profile.labs || {};
  const isEligible = labs.clinical_status === "Eligible to Donate";

  return (
    <div className="space-y-6">
      {/* Primary Consent Toggle Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className={`relative overflow-hidden rounded-2xl border backdrop-blur-md p-6 transition-colors ${
          profile.consent_active
            ? "bg-emerald-500/10 border-emerald-500/40"
            : "bg-rose-500/10 border-rose-500/40"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                profile.consent_active
                  ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                  : "bg-rose-500/20 border-rose-500/40 text-rose-300"
              }`}
            >
              {profile.consent_active ? (
                <HeartHandshake className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="text-base font-semibold text-white">
                Allow Lifeline AI to contact me for donations
              </div>
              <p className="text-xs text-gray-300 mt-1 max-w-xl leading-relaxed">
                Your privacy preference is enforced automatically before any outreach message can be sent. You may pause or resume donation outreach at any time.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={profile.consent_active}
            disabled={saving}
            onClick={handleConsentToggle}
            className={`relative inline-flex h-8 w-16 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus:outline-none ${
              profile.consent_active
                ? "bg-emerald-500 border-emerald-400"
                : "bg-gray-800 border-white/20"
            }`}
          >
            <span
              className={`inline-flex h-6 w-6 transform items-center justify-center rounded-full bg-white shadow transition-transform duration-200 ${
                profile.consent_active ? "translate-x-9" : "translate-x-1"
              }`}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-800" />}
            </span>
          </button>
        </div>

        {(notice || error) && (
          <div
            className={`mt-4 rounded-xl border px-3.5 py-2 text-xs ${
              error
                ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                : "bg-black/25 border-white/10 text-gray-100"
            }`}
          >
            {error || notice}
          </div>
        )}
      </motion.div>

      {/* Donor Profile Summary + Donation Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Droplets className="h-4 w-4 text-sky-400" />
              Donor Profile
            </h2>
            <span className="rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-xs font-semibold text-sky-300">
              {profile.donor_code}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-white/10">
              <span className="text-gray-400">Blood Group</span>
              <span className="text-sm font-semibold text-white">{profile.blood_type}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/10">
              <span className="text-gray-400 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" />
                Contact Phone
              </span>
              <span className="text-gray-200">{profile.phone || "Not provided"}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/10">
              <span className="text-gray-400 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                Distance to Hospital
              </span>
              <span className="text-gray-200">{profile.distance_km} km</span>
            </div>
          </div>

          <div className="pt-1 space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-gray-400">
              Consented Donation Types
            </div>
            <div className="flex flex-wrap gap-2">
              {COMPONENT_LABELS.map((comp) => {
                const active = (profile.consented_components || []).includes(comp.id);
                return (
                  <button
                    key={comp.id}
                    type="button"
                    disabled={saving}
                    onClick={() => handleComponentToggle(comp.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
                      active
                        ? "bg-sky-600/25 border-sky-400/50 text-white"
                        : "bg-gray-950/60 border-white/10 text-gray-400 hover:text-white"
                    }`}
                  >
                    {active ? "✓ " : ""}
                    {comp.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Personal Clinical Lab Results */}
        <div className="lg:col-span-7 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                Recent Laboratory Results
              </h2>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                isEligible
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-200"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {labs.clinical_status || "Pending Review"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-gray-950/60 border border-white/10 p-4">
              <div className="text-[11px] text-gray-400 uppercase tracking-wider">
                Hemoglobin
              </div>
              <div className="mt-1.5 text-2xl font-semibold text-white tabular-nums">
                {labs.hemoglobin_g_dl !== null && labs.hemoglobin_g_dl !== undefined
                  ? `${labs.hemoglobin_g_dl} g/dL`
                  : "No Record"}
              </div>
              <div className="mt-1 text-[11px] text-gray-400">
                Clinical min: 12.5 g/dL
              </div>
            </div>

            <div className="rounded-xl bg-gray-950/60 border border-white/10 p-4">
              <div className="text-[11px] text-gray-400 uppercase tracking-wider">
                Platelet Count
              </div>
              <div className="mt-1.5 text-2xl font-semibold text-white tabular-nums">
                {labs.platelets_10e9_l !== null && labs.platelets_10e9_l !== undefined
                  ? `${labs.platelets_10e9_l}`
                  : "No Record"}
              </div>
              <div className="mt-1 text-[11px] text-gray-400">
                ×10³/µL normal range
              </div>
            </div>

            <div className="rounded-xl bg-gray-950/60 border border-white/10 p-4">
              <div className="text-[11px] text-gray-400 uppercase tracking-wider">
                Screening Status
              </div>
              <div className="mt-1.5 text-lg font-semibold text-emerald-300 capitalize">
                {String(labs.infectious_screen || "Clear").replace(/_/g, " ")}
              </div>
              <div className="mt-1 text-[11px] text-gray-400 flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {labs.last_lab_date || "No lab date"}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Your health metrics are encrypted (AES-256) and never shared externally without your active consent.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
