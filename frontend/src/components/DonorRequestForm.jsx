import React from "react";
import { motion } from "framer-motion";
import { Droplets, Loader2, Send, ShieldCheck, MapPin } from "lucide-react";

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const PRODUCTS = [
  { id: "whole_blood", label: "Whole Blood", note: "Standard red cell supply" },
  { id: "plasma", label: "Plasma", note: "Fresh plasma component" },
  { id: "platelets", label: "Platelets", note: "Platelet concentrate" },
];
const RADII = [5, 10, 25, 50];

export default function DonorRequestForm({
  bloodType,
  product,
  radiusKm,
  onBloodTypeChange,
  onProductChange,
  onRadiusChange,
  onSubmit,
  isLoading,
}) {
  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!isLoading && bloodType.trim() && product.trim()) {
      onSubmit();
    }
  };

  const readableProduct =
    PRODUCTS.find((p) => p.id === product.trim().toLowerCase().replace(/\s+/g, "_"))
      ?.label || product.replace(/_/g, " ");

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.1 }}
      className="relative overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 shadow-[0_0_55px_-18px_rgba(14,165,233,0.28)]"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent" />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
            <Droplets className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white tracking-tight">
              Request Eligible Donors
            </h2>
            <p className="text-xs text-gray-400">
              Screens available donors against clinical safety guidelines and consent records
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[11px] font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          Privacy &amp; Consent Controls Active
        </div>
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Blood Type */}
          <div className="lg:col-span-5 space-y-2.5">
            <label
              htmlFor="blood-type-input"
              className="block text-xs font-medium uppercase tracking-wider text-gray-400"
            >
              Patient Blood Type
            </label>
            <input
              id="blood-type-input"
              type="text"
              value={bloodType}
              onChange={(e) => onBloodTypeChange(e.target.value)}
              placeholder="e.g. B+, O-, AB+"
              className="w-full rounded-xl bg-gray-950/70 border border-white/10 px-3.5 py-2.5 text-sm font-medium text-white placeholder-gray-500 outline-none transition focus:border-sky-500/60 focus:ring-2 focus:ring-sky-500/20"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {BLOOD_TYPES.map((bt) => {
                const selected = bloodType.trim().toUpperCase() === bt;
                return (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => onBloodTypeChange(bt)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      selected
                        ? "bg-sky-600 text-white shadow-sm shadow-sky-600/40"
                        : "bg-white/5 text-gray-300 border border-white/10 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {bt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Product */}
          <div className="lg:col-span-5 space-y-2.5">
            <label
              htmlFor="product-input"
              className="block text-xs font-medium uppercase tracking-wider text-gray-400"
            >
              Required Blood Product
            </label>
            <input
              id="product-input"
              type="text"
              value={readableProduct}
              onChange={(e) => onProductChange(e.target.value)}
              placeholder="Whole Blood, Plasma, or Platelets"
              className="w-full rounded-xl bg-gray-950/70 border border-white/10 px-3.5 py-2.5 text-sm font-medium text-white placeholder-gray-500 outline-none transition focus:border-sky-500/60 focus:ring-2 focus:ring-sky-500/20"
            />
            <div className="grid grid-cols-3 gap-2 pt-0.5">
              {PRODUCTS.map((item) => {
                const selected =
                  product.trim().toLowerCase().replace(/\s+/g, "_") === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onProductChange(item.id)}
                    className={`rounded-xl px-2.5 py-1.5 text-left transition border ${
                      selected
                        ? "bg-sky-500/20 border-sky-400/50 text-white"
                        : "bg-white/5 border-white/10 text-gray-300 hover:bg-white/10"
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{item.label}</div>
                    <div className="text-[10px] text-gray-400 truncate">
                      {item.note}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search Radius */}
          <div className="lg:col-span-2 space-y-2.5">
            <label className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-gray-400">
              <MapPin className="h-3.5 w-3.5 text-sky-400" />
              Search Radius
            </label>
            <div className="grid grid-cols-2 gap-2">
              {RADII.map((km) => {
                const selected = Number(radiusKm) === km;
                return (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onRadiusChange(km)}
                    className={`rounded-xl py-2.5 text-xs font-medium transition border ${
                      selected
                        ? "bg-sky-500/20 border-sky-400/50 text-white"
                        : "bg-gray-950/60 border-white/10 text-gray-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    {km} km
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="text-xs text-gray-400">
            Active Request:{" "}
            <span className="text-gray-200 font-medium">
              {bloodType || "—"} {readableProduct || "—"} within {radiusKm} km
            </span>
          </div>

          <motion.button
            type="submit"
            disabled={isLoading || !bloodType.trim() || !product.trim()}
            whileTap={{ scale: 0.98 }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/25 transition-all"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Coordinating Donor Outreach...</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                <span>Initiate Donor Matching</span>
              </>
            )}
          </motion.button>
        </div>
      </form>
    </motion.div>
  );
}
