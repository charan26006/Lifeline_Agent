"""
mcp_servers/geo_clinical_server.py
----------------------------------
MCP Server A: Geographic donor search & deterministic clinical eligibility engine
backed by SQLite (DonorProfile via SQLAlchemy).
"""
from __future__ import annotations

import json
import math
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from mcp.server.mcpserver import MCPServer

from database import DonorProfile, SessionLocal, init_db

mcp = MCPServer("geo-clinical-server")
init_db()

HOSPITAL_LAT = 12.9716
HOSPITAL_LNG = 77.5946


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius_km = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return earth_radius_km * 2 * math.asin(math.sqrt(a))


@mcp.tool()
def find_candidates(blood_type: str, radius_km: float = 50.0) -> str:
    """Query SQLite DonorProfile table for matching blood type within radius_km."""
    normalized_bt = (blood_type or "").strip().upper()
    try:
        max_km = float(radius_km)
    except (TypeError, ValueError):
        max_km = 50.0

    db = SessionLocal()
    try:
        donors = (
            db.query(DonorProfile)
            .filter(DonorProfile.blood_type == normalized_bt)
            .all()
        )
        results = []
        for d in donors:
            dist = _haversine(HOSPITAL_LAT, HOSPITAL_LNG, d.lat, d.lng)
            if dist <= max_km:
                # Intentionally omit consent_active, phone, and raw lab values
                # so consent enforcement always occurs in Server B below the LLM.
                results.append(
                    {
                        "donor_id": d.donor_code,
                        "blood_type": d.blood_type,
                        "distance_km": round(dist, 2),
                        "lat": d.lat,
                        "lng": d.lng,
                        "last_lab_date": d.last_lab_date,
                    }
                )
        results.sort(key=lambda item: item["distance_km"])
        return json.dumps(results)
    finally:
        db.close()


@mcp.tool()
def check_eligibility(donor_id: str) -> dict:
    """Evaluate clinical eligibility from SQLite DonorProfile lab columns."""
    db = SessionLocal()
    try:
        donor = (
            db.query(DonorProfile)
            .filter(DonorProfile.donor_code == donor_id)
            .first()
        )
        if donor is None:
            return {"verdict": "EXCLUDE", "reason_codes": ["NOT_FOUND"], "donor_id": donor_id}

        if donor.hemoglobin_g_dl is None:
            return {"verdict": "EXCLUDE", "reason_codes": ["NO_LABS"], "donor_id": donor.donor_code}

        if donor.hemoglobin_g_dl < 12.5:
            return {"verdict": "EXCLUDE", "reason_codes": ["LOW_HEMOGLOBIN"], "donor_id": donor.donor_code}

        if donor.platelets_10e9_l is not None and donor.platelets_10e9_l < 100:
            return {"verdict": "EXCLUDE", "reason_codes": ["LOW_PLATELETS"], "donor_id": donor.donor_code}

        return {
            "verdict": "ELIGIBLE",
            "reason_codes": [],
            "donor_id": donor.donor_code,
            "lat": donor.lat,
            "lng": donor.lng,
        }
    finally:
        db.close()


@mcp.resource("eligibility://rules/blood")
def rule_blood() -> str:
    return json.dumps({"hemoglobin_min": 12.5, "products": ["whole_blood", "plasma", "platelets"]})


@mcp.resource("eligibility://rules/whole_blood")
def rule_whole_blood() -> str:
    return json.dumps({"hemoglobin_min": 12.5, "products": ["whole_blood"]})


@mcp.resource("eligibility://rules/plasma")
def rule_plasma() -> str:
    return json.dumps({"hemoglobin_min": 12.5, "products": ["plasma"]})


@mcp.resource("eligibility://rules/platelets")
def rule_platelets() -> str:
    return json.dumps({"hemoglobin_min": 12.5, "products": ["platelets"]})


if __name__ == "__main__":
    mcp.run()
