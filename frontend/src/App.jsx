import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Menu, ShieldCheck } from "lucide-react";
import Sidebar from "./components/Sidebar";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import ComplianceHistoryPage from "./pages/ComplianceHistoryPage";
import ExternalSyncPage from "./pages/ExternalSyncPage";
import DonorPortalPage from "./pages/DonorPortalPage";
import {
  clearAuth,
  fetchAuditLogs,
  fetchCurrentUser,
  fetchDonorsMap,
  fetchHealth,
  getStoredAuth,
  saveAuth,
  submitDonorRequest,
} from "./lib/api";

const PAGE_META = {
  dashboard: {
    title: "Clinical Donor Coordination",
    subtitle: "Screen eligible donors, inspect regional proximity, and enforce privacy controls",
  },
  "compliance-history": {
    title: "Compliance & Activity History",
    subtitle: "Searchable, time-filtered audit trail of clinical screenings and consent actions",
  },
  "external-sync": {
    title: "External System Sync",
    subtitle: "Synchronize verified donor coordination records with hospital systems",
  },
  "donor-portal": {
    title: "My Donor Profile & Consent",
    subtitle: "Manage your outreach consent preferences and review laboratory results",
  },
};

function defaultPageForRole(role) {
  if (role === "donor") return "donor-portal";
  return "dashboard";
}

export default function App() {
  const initialAuth = getStoredAuth();
  const [user, setUser] = useState(initialAuth.user);
  const [activePage, setActivePage] = useState(() =>
    defaultPageForRole(initialAuth.user?.role)
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState(null);

  const [bloodType, setBloodType] = useState("B+");
  const [product, setProduct] = useState("plasma");
  const [radiusKm, setRadiusKm] = useState(50);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [metrics, setMetrics] = useState({
    donors_screened: 0,
    eligible: 0,
    contacted: 0,
    consent_blocks: 0,
  });
  const [finalResponse, setFinalResponse] = useState("");
  const [traceLogs, setTraceLogs] = useState([]);
  const [allAuditLogs, setAllAuditLogs] = useState([]);
  const [mapHospital, setMapHospital] = useState(undefined);
  const [mapDonors, setMapDonors] = useState([]);

  const handleLogout = () => {
    clearAuth();
    setUser(null);
    setAllAuditLogs([]);
    setTraceLogs([]);
    setMapDonors([]);
    setErrorMsg("");
  };

  const handleAuthSuccess = (token, authenticatedUser) => {
    saveAuth(token, authenticatedUser);
    setUser(authenticatedUser);
    setActivePage(defaultPageForRole(authenticatedUser?.role));
  };

  useEffect(() => {
    fetchHealth()
      .then((res) => setHealth(res))
      .catch(() => setHealth({ status: "offline" }));
  }, []);

  useEffect(() => {
    if (!user) return;

    fetchCurrentUser()
      .then((res) => {
        if (res?.user) setUser(res.user);
      })
      .catch((err) => {
        if (err.code === "UNAUTHORIZED") handleLogout();
      });

    if (user.role === "admin" || user.role === "patient") {
      fetchAuditLogs({ range: "30d", limit: 300 })
        .then((res) => {
          if (res.latest_run_metrics) setMetrics(res.latest_run_metrics);
          if (Array.isArray(res.logs)) {
            setAllAuditLogs(res.logs);
            setTraceLogs(res.logs.slice(0, 20));
          }
        })
        .catch(() => {});

      fetchDonorsMap({ radius_km: radiusKm })
        .then((res) => {
          if (res.hospital) setMapHospital(res.hospital);
          if (Array.isArray(res.donors)) setMapDonors(res.donors);
        })
        .catch(() => {});
    }
  }, [user?.id, user?.role]);

  const handleSubmitRequest = async () => {
    setIsRunning(true);
    setErrorMsg("");
    try {
      const normalizedProduct = product
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "_");
      const res = await submitDonorRequest({
        blood_type: bloodType,
        product: normalizedProduct,
        radius_km: radiusKm,
      });
      if (res.metrics) setMetrics(res.metrics);
      if (res.final_response) setFinalResponse(res.final_response);
      if (Array.isArray(res.trace_logs)) setTraceLogs(res.trace_logs);
      if (res.hospital) setMapHospital(res.hospital);
      if (Array.isArray(res.donor_markers)) setMapDonors(res.donor_markers);

      fetchAuditLogs({ range: "30d", limit: 300 })
        .then((aud) => {
          if (Array.isArray(aud.logs)) setAllAuditLogs(aud.logs);
        })
        .catch(() => {});
    } catch (err) {
      if (err.code === "UNAUTHORIZED") {
        handleLogout();
        return;
      }
      setErrorMsg(
        err.message ||
          "Donor outreach coordination could not be completed at this moment. Please try again shortly."
      );
    } finally {
      setIsRunning(false);
    }
  };

  if (!user) {
    return <LoginPage onAuthSuccess={handleAuthSuccess} />;
  }

  const meta = PAGE_META[activePage] || PAGE_META.dashboard;

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 bg-grid-pattern">
      <Sidebar
        user={user}
        activePage={activePage}
        onNavigate={setActivePage}
        onLogout={handleLogout}
        health={health}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="lg:pl-64 min-h-screen flex flex-col">
        <header className="sticky top-0 z-20 border-b border-white/10 bg-gray-950/75 backdrop-blur-xl">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-xl bg-white/5 border border-white/10 p-2 text-gray-300 hover:text-white"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                  {user.role === "patient" && activePage === "dashboard"
                    ? "Request Blood"
                    : meta.title}
                </h1>
                <p className="hidden sm:block text-xs text-gray-400 truncate">
                  {meta.subtitle}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300 shrink-0">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Privacy &amp; Consent Controls</span>
              <span className="text-[11px] font-semibold text-emerald-400">
                Enforced
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {activePage === "dashboard" && user.role !== "donor" && (
                <DashboardPage
                  metrics={metrics}
                  bloodType={bloodType}
                  product={product}
                  radiusKm={radiusKm}
                  onBloodTypeChange={setBloodType}
                  onProductChange={setProduct}
                  onRadiusChange={setRadiusKm}
                  onSubmitRequest={handleSubmitRequest}
                  isRunning={isRunning}
                  errorMsg={errorMsg}
                  finalResponse={finalResponse}
                  traceLogs={traceLogs}
                  allAuditLogs={allAuditLogs}
                  mapHospital={mapHospital}
                  mapDonors={mapDonors}
                />
              )}

              {activePage === "compliance-history" && user.role === "admin" && (
                <ComplianceHistoryPage />
              )}

              {activePage === "external-sync" && user.role !== "donor" && (
                <ExternalSyncPage />
              )}

              {(activePage === "donor-portal" || user.role === "donor") && (
                <DonorPortalPage />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
