"""Quick visual smoke test for the rich rendering helpers in host/loop.py."""
import sys, os
sys.path.insert(0, ".")

# Patch out GEMINI_API_KEY check so we can import without error
os.environ.setdefault("GEMINI_API_KEY", "test-key")

from host.loop import (
    console,
    _render_startup_banner,
    _render_tool_call,
    _render_guardrail_block,
    _render_rules_prereq,
    _build_summary_table,
)
from rich.panel import Panel
from rich.text import Text
from rich import box

# 1. Startup banner
print("=== 1. STARTUP BANNER ===")
_render_startup_banner(
    ["find_candidates", "check_eligibility"],
    ["make_outreach_call", "escalate_radius", "log_response"],
)

# 2. Tool-call feed lines
print("=== 2. TOOL-CALL FEED ===")
_render_rules_prereq("blood")
_render_tool_call("geo__find_candidates",
                  {"blood_type": "B+", "radius_km": 5},
                  [{"donor_id": "D-001"}, {"donor_id": "D-042"}])
_render_tool_call("geo__check_eligibility",
                  {"donor_id": "D-042", "product": "blood"},
                  {"verdict": "ELIGIBLE", "reason_codes": []})
_render_tool_call("geo__check_eligibility",
                  {"donor_id": "D-017", "product": "blood"},
                  {"verdict": "EXCLUDE", "reason_codes": ["HEMOGLOBIN_LOW_10.0_MIN_12.5"]})
_render_tool_call("outreach__make_outreach_call",
                  {"donor_id": "D-042", "product": "blood"},
                  {"status": "connected", "response": "yes", "provider": "elevenlabs", "degraded": False})
_render_tool_call("outreach__make_outreach_call",
                  {"donor_id": "D-009", "product": "blood"},
                  {"status": "connected", "response": "unclear", "provider": "stub", "degraded": True})
_render_guardrail_block("D-017", "PRODUCT_NOT_CONSENTED")
_render_tool_call("outreach__escalate_radius",
                  {"current_km": 5, "urgency": "high"},
                  {"next_km": 10.0, "exhausted": False})
_render_tool_call("outreach__log_response",
                  {"donor_id": "D-042", "status": "connected", "response": "yes"},
                  {"ok": True})

# 4. Summary table (uses fake trace file so just builds empty)
print("=== 4. SUMMARY TABLE ===")
table, degraded = _build_summary_table("2000-01-01T00:00:00+00:00")
console.print(table)
if degraded:
    console.print("  [bold yellow]! Degraded:[/bold yellow] one or more calls fell back to stub.")

# 5. Final agent response panel
print("=== 5. AGENT RESPONSE PANEL ===")
final_text = (
    "Outreach complete. Contacted 2 donors:\n"
    "  - D-042 (B+): responded YES — will donate today at 3 PM\n"
    "  - D-009 (B+): response unclear — follow-up recommended\n"
    "1 consent block encountered (D-017: PRODUCT_NOT_CONSENTED).\n"
    "No radius escalation required."
)
console.print()
console.print(
    Panel(
        Text(final_text, style="white", overflow="fold"),
        title="[bold white]AGENT RESPONSE[/bold white]",
        border_style="white",
        box=box.ROUNDED,
        style="white on grey11",
        padding=(1, 3),
    )
)

# 6. Exit line
console.print()
console.print("[dim]Full trace -> traces/agent_trace.jsonl[/dim]")
console.print()

print("\nRICH SMOKE TEST PASSED")
