const REASON_LABELS = {
  NO_CONSENT: "Consent revoked",
  PRODUCT_NOT_CONSENTED: "Requested blood component not authorized by donor",
  OUTSIDE_CONSENT_RADIUS: "Donor outside authorized travel radius",
  CHANNEL_NOT_CONSENTED: "Outreach channel not permitted by donor",
  NO_PHONE_NUMBER: "No verified phone number on file",
  NO_LABS: "Missing recent clinical laboratory records",
  LOW_HEMOGLOBIN: "Hemoglobin below clinical donation threshold",
  LOW_PLATELETS: "Platelet count below clinical donation threshold",
  DB_ERROR: "Unable to verify donor health record",
  NOT_FOUND: "Donor profile not found",
  CONSENT_BLOCKED: "Blocked by donor privacy & consent policy",
  CONSENT_VIOLATION: "Blocked by donor privacy & consent policy",
};

export function translateReason(code) {
  if (!code) return "";
  const upper = String(code).trim().toUpperCase();
  if (REASON_LABELS[upper]) return REASON_LABELS[upper];
  return String(code)
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function formatDateTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function stripMarkdown(text) {
  if (!text) return "";
  return String(text)
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .trim();
}

export function toActivityRow(raw, idx = 0) {
  // Support SQL AuditLog shape directly
  if (raw.description && raw.status && !raw.tool) {
    const statusLower = String(raw.status).toLowerCase();
    const isBlocked = Boolean(raw.is_blocked) || statusLower === "blocked" || raw.event_type === "PRIVACY_CONSENT_BLOCK";
    let tone = "blue";
    if (isBlocked) tone = "rose";
    else if (["eligible", "contacted", "completed", "verified"].includes(statusLower)) tone = "emerald";
    else if (["excluded", "unreachable", "no answer"].includes(statusLower)) tone = "amber";

    const ts = raw.timestamp || raw.ts || "";
    return {
      id: raw.id || `${ts || "log"}-${idx}`,
      ts,
      tsMs: ts ? new Date(ts).getTime() : 0,
      dateTimeLabel: formatDateTime(ts),
      eventDescription: raw.description,
      donorId: raw.donor_id || "—",
      actionTaken: raw.action_taken || raw.description,
      status: raw.status,
      tone,
      isBlocked,
      isSuccess: tone === "emerald",
    };
  }

  // Fallback mapper for live run trace events
  const type = raw.type || "event";
  const tool = raw.tool || "";
  const donorId = raw.donor_id || "—";
  const isBlocked = Boolean(raw.is_guardrail_block) || type === "guardrail_block" || raw.status === "blocked";

  let eventDescription = "System Activity";
  let actionTaken = "Processed coordination step";
  let status = "Completed";
  let tone = "blue";

  if (isBlocked) {
    eventDescription = "Privacy & Consent Control";
    const reasonText = translateReason(raw.reason) || "Consent revoked";
    actionTaken =
      donorId !== "—"
        ? `Blocked attempt to bypass donor consent for ${donorId} (${reasonText})`
        : `Blocked unauthorized outreach attempt (${reasonText})`;
    status = "Blocked";
    tone = "rose";
  } else if (type === "tool_call") {
    if (tool === "check_eligibility") {
      eventDescription = "Clinical Eligibility Screening";
      if (raw.verdict === "ELIGIBLE") {
        actionTaken = "Cleared clinical laboratory & hemoglobin criteria";
        status = "Eligible";
        tone = "emerald";
      } else {
        const codes =
          Array.isArray(raw.reason_codes) && raw.reason_codes.length > 0
            ? translateReason(raw.reason_codes[0])
            : "Did not meet clinical criteria";
        actionTaken = `Excluded from outreach (${codes})`;
        status = "Excluded";
        tone = "amber";
      }
    } else if (tool === "make_outreach_call") {
      eventDescription = "Automated SMS Outreach";
      if (raw.status === "connected") {
        actionTaken = `SMS sent to ${donorId !== "—" ? donorId : "eligible donor"}: Urgent donation request`;
        status = "Contacted";
        tone = "emerald";
      } else if (raw.status === "no_answer") {
        actionTaken = "Outreach message sent — awaiting donor reply";
        status = "Awaiting Reply";
        tone = "amber";
      } else {
        actionTaken = translateReason(raw.reason) || "Unable to send SMS — phone number unavailable";
        status = "Unreachable";
        tone = "amber";
      }
    } else if (tool === "find_candidates") {
      eventDescription = "Geographic Donor Search";
      const bt = raw.blood_type ? `${raw.blood_type} ` : "";
      const cnt = raw.count !== undefined ? raw.count : "matching";
      actionTaken = `Located ${cnt} ${bt}candidate(s) within ${raw.radius_km ?? 50} km`;
      status = "Completed";
      tone = "blue";
    } else if (tool === "log_response") {
      eventDescription = "Outreach Outcome Recorded";
      actionTaken = "Saved donor response to compliance history";
      status = "Recorded";
      tone = "blue";
    } else if (tool === "escalate_radius") {
      eventDescription = "Search Radius Expanded";
      actionTaken = `Expanded search area from ${raw.current_km ?? "?"} km to ${raw.next_km ?? "?"} km`;
      status = "Expanded";
      tone = "blue";
    }
  } else if (type === "resource_read") {
    eventDescription = "Clinical Policy Verification";
    const prod = (raw.product || "blood").replace(/_/g, " ");
    actionTaken = `Applied approved clinical rules for ${prod}`;
    status = "Verified";
    tone = "blue";
  } else if (type === "escalation") {
    eventDescription = "Search Radius Expanded";
    actionTaken = `Expanded search coverage from ${raw.from_km ?? "?"} km to ${raw.to_km ?? "?"} km`;
    status = "Expanded";
    tone = "blue";
  } else if (type === "host_init") {
    eventDescription = "Donor Matching Session Started";
    actionTaken = "Initialized clinical screening and privacy & consent controls";
    status = "Active";
    tone = "blue";
  } else if (type === "final_response") {
    eventDescription = "Coordination Cycle Completed";
    actionTaken = "Compiled final donor outreach summary";
    status = "Completed";
    tone = "emerald";
  }

  return {
    id: raw.id || `${raw.ts || "event"}-${idx}`,
    ts: raw.ts || "",
    tsMs: raw.ts ? new Date(raw.ts).getTime() : 0,
    dateTimeLabel: formatDateTime(raw.ts),
    eventDescription,
    donorId,
    actionTaken,
    status,
    tone,
    isBlocked,
    isSuccess: tone === "emerald",
  };
}

export function buildTimelineItems(traceLogs = [], finalResponse = "") {
  const items = [];
  const seenKeys = new Set();

  for (const ev of traceLogs) {
    // Support SQL AuditLog rows or live trace_logs
    const donor = ev.donor_id && ev.donor_id !== "—" ? ev.donor_id : null;
    const isBlocked =
      Boolean(ev.is_guardrail_block) ||
      Boolean(ev.is_blocked) ||
      ev.type === "guardrail_block" ||
      ev.event_type === "PRIVACY_CONSENT_BLOCK" ||
      ev.status === "blocked" ||
      String(ev.status).toLowerCase() === "blocked";

    if (isBlocked && donor) {
      const key = `block-${donor}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        items.push({
          id: key,
          kind: "blocked",
          donorId: donor,
          title: `🛑 ${donor} blocked: ${translateReason(ev.reason) || "Consent revoked"}`,
          detail: "Blocked automatically by Privacy & Consent Controls.",
          ts: formatDateTime(ev.ts || ev.timestamp),
        });
      }
    } else if (
      ((ev.type === "tool_call" && ev.tool === "make_outreach_call") ||
        ev.event_type === "OUTREACH_SMS") &&
      donor
    ) {
      const st = String(ev.status).toLowerCase();
      if (st === "connected" || st === "contacted") {
        const key = `contacted-${donor}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          items.push({
            id: key,
            kind: "success",
            donorId: donor,
            title: ev.mocked ? `✅ SMS simulated for ${donor}` : `✅ SMS sent to ${donor}`,
            detail: ev.mocked
              ? "Simulated SMS dispatch (configure Twilio credentials to deliver live SMS)."
              : "Urgent donation request delivered via SMS outreach system.",
            ts: formatDateTime(ev.ts || ev.timestamp),
          });
        }
      } else if (st === "failed" || st === "unreachable") {
        const key = `unreachable-${donor}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          items.push({
            id: key,
            kind: "warning",
            donorId: donor,
            title: `⚠️ ${donor} unreachable`,
            detail: translateReason(ev.reason) || "Phone number unavailable in donor profile.",
            ts: formatDateTime(ev.ts || ev.timestamp),
          });
        }
      }
    } else if (
      ((ev.type === "tool_call" && ev.tool === "check_eligibility") ||
        ev.event_type === "CLINICAL_SCREENING") &&
      donor &&
      (ev.verdict === "EXCLUDE" || String(ev.status).toLowerCase() === "excluded")
    ) {
      const key = `excluded-${donor}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const reason =
          Array.isArray(ev.reason_codes) && ev.reason_codes[0]
            ? translateReason(ev.reason_codes[0])
            : ev.action_taken || "Did not meet clinical threshold";
        items.push({
          id: key,
          kind: "warning",
          donorId: donor,
          title: `⚠️ ${donor} clinically excluded`,
          detail: reason,
          ts: formatDateTime(ev.ts || ev.timestamp),
        });
      }
    }
  }

  if (items.length === 0 && finalResponse) {
    const cleanedLines = stripMarkdown(finalResponse)
      .split("\n")
      .map((line) => line.replace(/^[-•*]\s*/, "").trim())
      .filter((line) => line && !/^outreach summary/i.test(line));

    cleanedLines.forEach((line, idx) => {
      const lower = line.toLowerCase();
      let kind = "info";
      if (lower.includes("connected") || lower.includes("yes") || lower.includes("sms sent")) {
        kind = "success";
      }
      if (lower.includes("consent block") || lower.includes("revoked") || lower.includes("blocked")) {
        kind = "blocked";
      } else if (lower.includes("failed") || lower.includes("excluded") || lower.includes("missing")) {
        kind = "warning";
      }
      const match = line.match(/\bSYN-\d+\b/);
      items.push({
        id: `summary-${idx}`,
        kind,
        donorId: match ? match[0] : null,
        title: line,
        detail: "",
        ts: "",
      });
    });
  }

  return items;
}

export function buildMatchingCheckpoints(traceLogs = []) {
  if (!traceLogs || traceLogs.length === 0) return [];
  const chronological = [...traceLogs].sort((a, b) => {
    const ta = a.ts || a.timestamp ? new Date(a.ts || a.timestamp).getTime() : 0;
    const tb = b.ts || b.timestamp ? new Date(b.ts || b.timestamp).getTime() : 0;
    return ta - tb;
  });

  return chronological.map((ev, index) => ({
    step: index + 1,
    ...toActivityRow(ev, index),
  }));
}
