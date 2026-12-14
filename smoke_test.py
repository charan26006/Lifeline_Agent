import sys
sys.path.insert(0, '.')

from mcp_servers.geo_clinical_server import _run_rule_engine, _lab_age_days
from mcp_servers.outreach_server import escalate_radius
from voice.router import VoiceRouter, CHAIN
from voice.adapters import stub_call
import json, pathlib

# Test 1: rule engine - eligible (fresh labs)
donor_ok = {
    'donor_id': 'D-TEST',
    'last_lab_date': '2026-09-15',
    'labs': {'hemoglobin': 13.8, 'infection_flags': [], 'platelets': 240}
}
r = _run_rule_engine(donor_ok, 'blood')
print(f"[1] Fresh eligible donor: verdict={r['verdict']}")
assert r['verdict'] == 'ELIGIBLE', r

# Test 2: rule engine - stale labs -> REVERIFY_NEEDED
donor_stale = {
    'donor_id': 'D-TEST2',
    'last_lab_date': '2024-01-01',
    'labs': {'hemoglobin': 13.8, 'infection_flags': [], 'platelets': 240}
}
r2 = _run_rule_engine(donor_stale, 'blood')
print(f"[2] Stale labs: verdict={r2['verdict']}")
assert r2['verdict'] == 'REVERIFY_NEEDED', r2

# Test 3: rule engine - infected -> EXCLUDE
donor_inf = {
    'donor_id': 'D-TEST3',
    'last_lab_date': '2026-09-15',
    'labs': {'hemoglobin': 13.8, 'infection_flags': ['HBV'], 'platelets': 240}
}
r3 = _run_rule_engine(donor_inf, 'blood')
print(f"[3] Infected: verdict={r3['verdict']} codes={r3['reason_codes']}")
assert r3['verdict'] == 'EXCLUDE', r3

# Test 4: hgb low -> EXCLUDE
donor_hgb = {
    'donor_id': 'D-TEST4',
    'last_lab_date': '2026-09-15',
    'labs': {'hemoglobin': 10.0, 'infection_flags': [], 'platelets': 240}
}
r4 = _run_rule_engine(donor_hgb, 'blood')
print(f"[4] Low Hgb: verdict={r4['verdict']} codes={r4['reason_codes']}")
assert r4['verdict'] == 'EXCLUDE', r4

# Test 5: stub adapter - never raises
s = stub_call('D-TEST', 'blood', 'Can you donate?', 1)
print(f"[5] Stub call: status={s['status']} response={s['response']}")
assert s['status'] in ('connected', 'no_answer'), s

# Test 6: escalate radius
e = escalate_radius(5.0, 'medium')
print(f"[6] Escalate from 5km: next={e['next_km']} exhausted={e['exhausted']}")
assert e['next_km'] > 5.0, e

# Test 7: donors file
donors = json.loads(pathlib.Path('data/donors.json').read_text())
print(f"[7] Donors loaded: {len(donors)} records")
assert len(donors) == 50

print()
print("ALL SMOKE TESTS PASSED")
