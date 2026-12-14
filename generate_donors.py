#!/usr/bin/env python3
"""Generate 50 deterministic, entirely synthetic donor records.

The supplied project brief does not define a canonical DATA schema or edge-case
counts. This inferred fixture contract should be reconciled with the server spec.
"""
from __future__ import annotations
import argparse
import json
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Any

SEED = 20261027
ROW_COUNT = 50
BLOOD_TYPES = ("O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-")
COMPONENTS = ("whole_blood", "plasma", "platelets")
TODAY = date(2026, 10, 27)

def _labs(rng: random.Random, n: int = 4) -> list[dict[str, Any]]:
    hb, platelets = rng.randint(12, 16), rng.randint(150, 350)
    rows = []
    for offset in reversed(range(n)):
        observed = TODAY - timedelta(days=offset * 90 + rng.randint(0, 14))
        rows.append({
            "collected_on": observed.isoformat(),
            "hemoglobin_g_dl": round(hb + rng.uniform(-0.8, 0.8), 1),
            "platelets_10e9_l": platelets + rng.randint(-25, 25),
            "infectious_screen": "synthetic_clear",
        })
    return rows

def generate_donors(seed: int = SEED) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    donors = []
    for i in range(1, ROW_COUNT + 1):
        donation_age = rng.choice([None, 14, 35, 56, 84, 120, 240])
        donors.append({
            "donor_id": f"SYN-{i:03d}",
            "blood_type": rng.choice(BLOOD_TYPES),
            "components": sorted(rng.sample(COMPONENTS, rng.randint(1, len(COMPONENTS)))),
            "location": {"latitude": round(12.65 + rng.random() * 0.7, 6),
                          "longitude": round(77.25 + rng.random() * 0.8, 6)},
            "consent": {"status": "active", "outreach_allowed": True,
                         "components": list(COMPONENTS), "expires_on": "2027-10-27"},
            "labs": _labs(rng),
            "last_donation_on": (TODAY - timedelta(days=donation_age)).isoformat()
                                if donation_age is not None else None,
        })
    # Explicit workflow edge cases. Counts are inferred because none were supplied.
    for index, status in ((0, "missing"), (1, "revoked"), (2, "expired")):
        donors[index]["consent"] = {"status": status, "outreach_allowed": False,
                                     "components": [], "expires_on": None}
    donors[3]["labs"] = []
    donors[4]["labs"][-1]["hemoglobin_g_dl"] = 8.0
    donors[5]["labs"][-1]["platelets_10e9_l"] = 40
    donors[6]["last_donation_on"] = (TODAY - timedelta(days=7)).isoformat()
    donors[7]["components"] = ["plasma"]
    donors[8]["location"] = {"latitude": 0.0, "longitude": 0.0}
    return donors

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("data/donors.json"))
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()
    rows = generate_donors(args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} synthetic donor records to {args.output}")

if __name__ == "__main__":
    main()
