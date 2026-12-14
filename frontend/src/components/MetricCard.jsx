import React from "react";
import { motion } from "framer-motion";

const TONE_MAP = {
  blue: {
    iconWrap: "bg-sky-500/15 border-sky-500/30 text-sky-400",
    glowHover:
      "hover:border-sky-500/40 hover:shadow-[0_12px_36px_-14px_rgba(14,165,233,0.32)]",
    badge: "bg-sky-500/10 text-sky-300 border-sky-500/25",
  },
  emerald: {
    iconWrap: "bg-emerald-500/15 border-emerald-500/30 text-emerald-400",
    glowHover: "hover:border-emerald-500/40 hover:shadow-emerald-glow",
    badge: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
  },
  rose: {
    iconWrap: "bg-rose-500/15 border-rose-500/35 text-rose-400",
    glowHover:
      "hover:border-rose-500/40 hover:shadow-[0_12px_36px_-14px_rgba(244,63,94,0.28)]",
    badge: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  },
  neutral: {
    iconWrap: "bg-white/10 border-white/15 text-gray-200",
    glowHover:
      "hover:border-white/25 hover:shadow-[0_12px_36px_-14px_rgba(255,255,255,0.16)]",
    badge: "bg-white/5 text-gray-300 border-white/10",
  },
};

export default function MetricCard({
  title,
  value,
  subtitle,
  badge,
  icon: Icon,
  tone = "blue",
  delay = 0,
}) {
  const styles = TONE_MAP[tone] || TONE_MAP.blue;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      whileHover={{ y: -3 }}
      className={`group relative overflow-hidden rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-5 transition-all duration-200 ${styles.glowHover}`}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-gray-400">
            {title}
          </p>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold tracking-tight text-white tabular-nums">
              {value}
            </span>
            {badge && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${styles.badge}`}
              >
                {badge}
              </span>
            )}
          </div>
        </div>

        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105 ${styles.iconWrap}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {subtitle && (
        <p className="mt-3 text-xs text-gray-400 leading-relaxed">{subtitle}</p>
      )}
    </motion.div>
  );
}
