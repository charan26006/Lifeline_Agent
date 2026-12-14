import React from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  ShieldCheck,
  RefreshCw,
  Droplets,
  UserCircle2,
  Activity,
  PhoneCall,
  Lock,
  LogOut,
  X,
} from "lucide-react";

const ROLE_NAV = {
  admin: [
    {
      id: "dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      description: "Donor matching & map",
    },
    {
      id: "compliance-history",
      label: "History",
      icon: ShieldCheck,
      description: "Compliance & activity",
    },
    {
      id: "external-sync",
      label: "External System Sync",
      icon: RefreshCw,
      description: "Hospital record sync",
    },
  ],
  patient: [
    {
      id: "dashboard",
      label: "Request Blood",
      icon: Droplets,
      description: "Match eligible donors",
    },
    {
      id: "external-sync",
      label: "External System Sync",
      icon: RefreshCw,
      description: "Hospital record sync",
    },
  ],
  donor: [
    {
      id: "donor-portal",
      label: "My Profile",
      icon: UserCircle2,
      description: "Consent & lab results",
    },
  ],
};

const ROLE_LABEL = {
  admin: "Administrator",
  patient: "Patient / Coordinator",
  donor: "Verified Donor",
};

export default function Sidebar({
  user,
  activePage,
  onNavigate,
  onLogout,
  health,
  mobileOpen,
  onCloseMobile,
}) {
  const isOnline = health?.status === "ok";
  const navItems = ROLE_NAV[user?.role] || ROLE_NAV.patient;

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-gray-950/95 backdrop-blur-xl border-r border-white/10 px-4 py-5">
      <div>
        {/* Brand Logo */}
        <div className="flex items-center justify-between px-2 pb-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-500/30 shadow-[0_0_24px_-6px_rgba(14,165,233,0.45)]">
              <span className="text-lg leading-none" role="img" aria-label="Blood drop">
                🩸
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-gray-950" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white">
                Lifeline AI
              </div>
              <div className="text-[11px] font-medium text-gray-400">
                Clinical Donor Coordination
              </div>
            </div>
          </div>

          {mobileOpen && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-white transition"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Role-Based Navigation Links */}
        <div className="mt-5">
          <div className="px-2 mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Workspace
          </div>
          <nav className="space-y-1.5" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    onCloseMobile?.();
                  }}
                  className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-all duration-150 ${
                    isActive
                      ? "text-white"
                      : "text-gray-400 hover:bg-white/5 hover:text-gray-100"
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="sidebar-active-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white/[0.07] border border-sky-500/35 shadow-[0_0_24px_-8px_rgba(14,165,233,0.45)]"
                    />
                  )}
                  {isActive && (
                    <span className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r bg-sky-400" />
                  )}

                  <Icon
                    className={`relative z-10 h-4 w-4 shrink-0 transition-colors ${
                      isActive
                        ? "text-sky-400"
                        : "text-gray-500 group-hover:text-gray-300"
                    }`}
                  />
                  <div className="relative z-10 min-w-0 flex-1">
                    <div className="font-medium leading-snug text-[13px]">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-gray-500 truncate">
                      {item.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* System Status + Signed-in Account Footer */}
      <div className="space-y-3 pt-4 border-t border-white/10">
        <div className="rounded-xl bg-white/5 backdrop-blur-md border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-gray-300 font-medium">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              System Status
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                isOnline
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                  : "bg-sky-500/10 text-sky-300 border border-sky-500/30"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOnline ? "bg-emerald-400 animate-pulse" : "bg-sky-400"
                }`}
              />
              {isOnline ? "Operational" : "Standby"}
            </span>
          </div>

          <div className="text-[11px] text-gray-400 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-gray-500">Outreach Provider</span>
              <span className="font-medium text-emerald-400">SMS Active</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500">Available Donor Pool</span>
              <span className="font-medium text-gray-200 tabular-nums">
                {health?.donor_count ?? 50}
              </span>
            </div>
          </div>

          <div className="pt-1.5 border-t border-white/10 flex items-center gap-1.5 text-[11px] text-gray-300">
            <PhoneCall className="h-3 w-3 text-emerald-400 shrink-0" />
            <span>Voice System: Active</span>
          </div>
        </div>

        <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/20 px-3 py-1.5 flex items-center gap-2 text-[11px] text-emerald-300">
          <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate font-medium">HIPAA · AES-256 · RBAC</span>
        </div>

        {/* User Profile & Sign Out */}
        <div className="rounded-xl bg-white/5 border border-white/10 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">
              {user?.full_name || user?.email}
            </div>
            <div className="text-[10px] text-sky-300 font-medium">
              {ROLE_LABEL[user?.role] || user?.role}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-64">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
