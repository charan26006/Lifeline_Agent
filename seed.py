"""
seed.py
-------
Seeds SQLite (data/lifeline.db) with 1 Admin user, 50 synthetic donors,
and baseline compliance audit records.
"""
from __future__ import annotations

import os
from dotenv import load_dotenv
load_dotenv()

import json
import pathlib
from datetime import datetime, timedelta, timezone

from database import AuditLog, DonorProfile, ROOT, SessionLocal, User, init_db
from auth import hash_password

DONORS_JSON = ROOT / "data" / "donors.json"

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@lifeline.org")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")
DONOR_DEFAULT_PASSWORD = os.getenv("DONOR_DEFAULT_PASSWORD")


def _load_synthetic_donors() -> list[dict]:
    if DONORS_JSON.exists():
        try:
            data = json.loads(DONORS_JSON.read_text(encoding="utf-8"))
            if isinstance(data, list) and data:
                return data
        except Exception:
            pass
    from generate_donors import generate_donors
    return generate_donors()


def seed_database(force: bool = False) -> dict[str, int]:
    if not ADMIN_PASSWORD or not DONOR_DEFAULT_PASSWORD:
        raise RuntimeError(
            "ADMIN_PASSWORD and DONOR_DEFAULT_PASSWORD must be set in .env"
        )
    init_db()
    db = SessionLocal()
    created_users = 0
    created_donors = 0
    created_logs = 0

    try:
        existing_admin = db.query(User).filter(User.email == ADMIN_EMAIL).first()
        if existing_admin and not force:
            donor_count = db.query(DonorProfile).count()
            if donor_count >= 50:
                return {"users": 0, "donors": 0, "audit_logs": 0}

        if force:
            db.query(AuditLog).delete()
            db.query(DonorProfile).delete()
            db.query(User).delete()
            db.commit()

        # 1. Seed Admin User
        admin = db.query(User).filter(User.email == ADMIN_EMAIL).first()
        if admin is None:
            admin = User(
                email=ADMIN_EMAIL,
                password_hash=hash_password(ADMIN_PASSWORD),
                role="admin",
                full_name="Hospital Operations Administrator",
            )
            db.add(admin)
            db.flush()
            created_users += 1

        # 2. Seed 50 Synthetic Donors (User + DonorProfile)
        donors = _load_synthetic_donors()
        donor_pw_hash = hash_password(DONOR_DEFAULT_PASSWORD)

        for idx, rec in enumerate(donors, start=1):
            donor_code = rec.get("donor_id") or f"SYN-{idx:03d}"
            existing_profile = (
                db.query(DonorProfile)
                .filter(DonorProfile.donor_code == donor_code)
                .first()
            )
            if existing_profile is not None:
                continue

            email = f"{donor_code.lower()}@donors.lifeline.org"
            user = db.query(User).filter(User.email == email).first()
            if user is None:
                user = User(
                    email=email,
                    password_hash=donor_pw_hash,
                    role="donor",
                    full_name=f"Donor {donor_code}",
                )
                db.add(user)
                db.flush()
                created_users += 1

            loc = rec.get("location") or {}
            consent = rec.get("consent") or {}
            labs = rec.get("labs") or []
            latest_lab = labs[-1] if labs else None

            consent_active = (
                consent.get("status") == "active"
                and bool(consent.get("outreach_allowed", False))
            )
            consented_components = consent.get("components") or []

            profile = DonorProfile(
                user_id=user.id,
                donor_code=donor_code,
                blood_type=rec.get("blood_type", "O+"),
                phone=rec.get("phone"),
                lat=float(loc.get("latitude", 12.9716)),
                lng=float(loc.get("longitude", 77.5946)),
                consent_active=consent_active,
                consented_components=json.dumps(consented_components),
                hemoglobin_g_dl=float(latest_lab["hemoglobin_g_dl"]) if latest_lab and "hemoglobin_g_dl" in latest_lab else None,
                platelets_10e9_l=int(latest_lab["platelets_10e9_l"]) if latest_lab and "platelets_10e9_l" in latest_lab else None,
                last_lab_date=latest_lab.get("collected_on") if latest_lab else None,
                infectious_screen=latest_lab.get("infectious_screen", "clear") if latest_lab else None,
            )
            db.add(profile)
            created_donors += 1

        # 3. Seed baseline compliance audit entries if table is empty
        if db.query(AuditLog).count() == 0:
            now = datetime.now(timezone.utc)
            baseline = [
                AuditLog(
                    timestamp=now - timedelta(hours=3, minutes=12),
                    event_type="CLINICAL_SCREENING",
                    donor_id="SYN-021",
                    description="Clinical Eligibility Screening",
                    action_taken="Verified laboratory values and hemoglobin threshold (ELIGIBLE)",
                    status="Eligible",
                    actor_email=ADMIN_EMAIL,
                ),
                AuditLog(
                    timestamp=now - timedelta(hours=3, minutes=11),
                    event_type="PRIVACY_CONSENT_BLOCK",
                    donor_id="SYN-002",
                    description="Privacy & Consent Control Triggered",
                    action_taken="Blocked attempt to bypass donor consent for SYN-002",
                    status="Blocked",
                    actor_email=ADMIN_EMAIL,
                ),
                AuditLog(
                    timestamp=now - timedelta(hours=3, minutes=10),
                    event_type="OUTREACH_SMS",
                    donor_id="SYN-021",
                    description="Automated Twilio SMS Outreach",
                    action_taken="SMS sent to SYN-021 requesting urgent plasma donation",
                    status="Contacted",
                    actor_email=ADMIN_EMAIL,
                ),
                AuditLog(
                    timestamp=now - timedelta(days=2),
                    event_type="CLINICAL_SCREENING",
                    donor_id="SYN-004",
                    description="Clinical Eligibility Screening",
                    action_taken="Excluded donor due to missing recent clinical lab records",
                    status="Excluded",
                    actor_email=ADMIN_EMAIL,
                ),
            ]
            db.add_all(baseline)
            created_logs += len(baseline)

        db.commit()
    finally:
        db.close()

    return {
        "users": created_users,
        "donors": created_donors,
        "audit_logs": created_logs,
    }


if __name__ == "__main__":
    result = seed_database()
    print(f"Database seeded successfully: {result}")
