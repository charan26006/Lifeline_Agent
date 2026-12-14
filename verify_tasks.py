"""Verify stub failover + VoiceRouter.health() in isolation."""
import sys
sys.path.insert(0, ".")

import os
# Remove voice provider keys to force stub path
os.environ.pop("ELEVENLABS_API_KEY", None)
os.environ.pop("ELEVENLABS_AGENT_ID", None)
os.environ.pop("BLAND_API_KEY", None)

from voice.router import VoiceRouter, CHAIN

print("=== VoiceRouter.health() test ===")
report = VoiceRouter().health()
for name, ok, reason in report:
    icon = "[OK]" if ok else "[!!]"
    print(f"  {icon} {name:<14} {reason}")

new_order = [n for n, _, __ in CHAIN]
print(f"\nCHAIN after health(): {new_order}")
assert new_order[-1] == "stub", "stub must always be last"

print("\n=== VoiceRouter.call() stub-only test ===")
result = VoiceRouter().call("D-042", "blood", "Can you donate?")
print(f"  provider : {result['provider']}")
print(f"  status   : {result['status']}")
print(f"  degraded : {result.get('degraded')}")
print(f"  attempts : {result.get('attempts')}")

assert result["provider"] == "stub",   f"Expected stub, got {result['provider']}"
assert result["status"] in ("connected", "no_answer"), f"Bad status: {result['status']}"
assert result.get("degraded") is True, "degraded must be True when providers skipped"

print("\n=== Task 9: escalate_radius coercion test ===")
from mcp_servers.outreach_server import escalate_radius
r_bad = escalate_radius("not_a_number", "medium")
print(f"  bad input  -> {r_bad}")
assert r_bad["exhausted"] is True and "error" in r_bad

r_str = escalate_radius("5", "medium")
print(f"  str '5' -> next={r_str['next_km']} exhausted={r_str['exhausted']}")
assert r_str["next_km"] == 10.0

print("\n=== Task 8: infection_flags None test ===")
from mcp_servers.geo_clinical_server import _run_rule_engine
donor_no_flags = {
    "donor_id": "D-X",
    "last_lab_date": "2026-09-15",
    "labs": {"hemoglobin": 14.0, "platelets": 250}  # infection_flags key absent
}
r8 = _run_rule_engine(donor_no_flags, "blood")
print(f"  no infection_flags key -> verdict={r8['verdict']} codes={r8['reason_codes']}")
assert r8["verdict"] == "EXCLUDE"
assert any("INFECTION_STATUS_UNKNOWN" in c for c in r8["reason_codes"])

print("\nALL VERIFICATION CHECKS PASSED")
