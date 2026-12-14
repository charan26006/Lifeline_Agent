import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Lock,
  Mail,
  UserCheck,
  ArrowRight,
  Loader2,
  AlertCircle,
  Droplets,
  Phone,
} from "lucide-react";
import { loginUser, registerUser } from "../lib/api";

const ROLES = [
  { id: "patient", label: "Patient / Care Coordinator" },
  { id: "donor", label: "Blood Donor" },
  { id: "admin", label: "Hospital Administrator" },
];

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

export default function LoginPage({ onAuthSuccess }) {
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [email, setEmail] = useState("admin@lifeline.org");
  const [password, setPassword] = useState("Admin@123");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("patient");
  const [bloodType, setBloodType] = useState("B+");
  const [phone, setPhone] = useState("");
  const [consentActive, setConsentActive] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");

    try {
      const data =
        mode === "login"
          ? await loginUser({ email, password })
          : await registerUser({
              email,
              password,
              role,
              full_name: fullName,
              blood_type: bloodType,
              phone,
              consent_active: consentActive,
            });
      onAuthSuccess(data.access_token, data.user);
    } catch (err) {
      setError(err.message || "Unable to verify credentials. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail, demoPassword) => {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 bg-grid-pattern flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* Brand Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center space-y-2"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-500/35 shadow-[0_0_32px_-8px_rgba(14,165,233,0.5)]">
            <span className="text-2xl leading-none" role="img" aria-label="Blood drop">
              🩸
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Lifeline AI
          </h1>
          <p className="text-xs text-gray-400">
            Clinical Donor Coordination &amp; HIPAA-Aligned Consent Platform
          </p>
        </motion.div>

        {/* Glassmorphism Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="relative overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-6 sm:p-7 shadow-2xl space-y-5"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent" />

          {/* Sign In / Register Mode Switch */}
          <div className="grid grid-cols-2 rounded-xl bg-gray-950/70 border border-white/10 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setEmail("");
                setPassword("");
                setFullName("");
                setError("");
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserCheck className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Sarah Chen"
                      className="w-full rounded-xl bg-gray-950/75 border border-white/10 pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-500 outline-none focus:border-sky-500/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Account Role
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {ROLES.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRole(r.id)}
                        className={`rounded-xl px-3.5 py-2 text-left text-xs font-medium border transition ${
                          role === r.id
                            ? "bg-sky-500/20 border-sky-400/60 text-white"
                            : "bg-gray-950/60 border-white/10 text-gray-400 hover:text-white"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="w-full rounded-xl bg-gray-950/75 border border-white/10 pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-500 outline-none focus:border-sky-500/60"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl bg-gray-950/75 border border-white/10 pl-9 pr-3 py-2.5 text-sm text-white placeholder-gray-500 outline-none focus:border-sky-500/60"
                />
              </div>
            </div>

            {mode === "register" && role === "donor" && (
              <div className="rounded-xl bg-gray-950/60 border border-white/10 p-3.5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-medium text-gray-400 mb-1">
                      <Droplets className="h-3 w-3 text-sky-400" />
                      Blood Type
                    </label>
                    <select
                      value={bloodType}
                      onChange={(e) => setBloodType(e.target.value)}
                      className="w-full rounded-lg bg-gray-900 border border-white/10 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500/60"
                    >
                      {BLOOD_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-medium text-gray-400 mb-1">
                      <Phone className="h-3 w-3 text-sky-400" />
                      Mobile Number
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91..."
                      className="w-full rounded-lg bg-gray-900 border border-white/10 px-2.5 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-sky-500/60"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentActive}
                    onChange={(e) => setConsentActive(e.target.checked)}
                    className="rounded border-white/20 bg-gray-900 text-sky-500 focus:ring-sky-500"
                  />
                  <span>Allow Lifeline AI to contact me for donations</span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/25 transition"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying Access...</span>
                </>
              ) : (
                <>
                  <span>{mode === "login" ? "Sign In Securely" : "Create Account"}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Accounts */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="text-[11px] font-medium text-gray-400">
              Demo Directory Accounts
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => fillDemo("admin@lifeline.org", "Admin@123")}
                className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 transition"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemo("syn-021@donors.lifeline.org", "Donor@123")}
                className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 transition"
              >
                Donor (SYN-021)
              </button>
              <button
                type="button"
                onClick={() => fillDemo("syn-002@donors.lifeline.org", "Donor@123")}
                className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-gray-300 transition"
              >
                Donor (SYN-002 Consent Off)
              </button>
            </div>
          </div>
        </motion.div>

        {/* Security Assurance Strip */}
        <div className="flex items-center justify-center gap-2 text-[11px] text-gray-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>HIPAA Compliant · AES-256 Encrypted · Role-Based Access Control</span>
        </div>
      </div>
    </div>
  );
}
