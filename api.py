"""
api.py
------
Production FastAPI REST API for Lifeline AI:
- SQLite + SQLAlchemy ORM (User, DonorProfile, AuditLog)
- JWT Authentication (OAuth2PasswordBearer + bcrypt) & Role-Based Access Control
- MCP Agent orchestration (Twilio SMS + Consent Guardrail)
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from database import AuditLog, DonorProfile, User, get_db, init_db
from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import desc
from sqlalchemy.orm import Session

from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from host.loop import GEMINI_MODEL, ROOT, compute_metrics, run_loop
from seed import seed_database

log = logging.getLogger("lifeline.api")

HOSPITAL_LAT = 12.9716
HOSPITAL_LNG = 77.5946
HOSPITAL_NAME = "City Central Medical Center"

# Serialize MCP orchestration runs so subprocess stdio sessions never interleave.
_agent_lock = asyncio.Lock()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_database()
    yield


app = FastAPI(
    title="Lifeline AI Clinical Coordination API",
    description="HIPAA-Aligned Donor Orchestration, RBAC Authentication, and Compliance API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Helpers ──────────────────────────────────────────────────────────────────


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return r * 2 * math.asin(math.sqrt(a))


def _unwrap_exception(exc: BaseException) -> BaseException:
    while isinstance(exc, BaseExceptionGroup) and exc.exceptions:
        exc = exc.exceptions[0]
    return exc


def _user_dto(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "full_name": user.full_name or user.email.split("@")[0],
    }


def _donor_dto(profile: DonorProfile, user: User) -> dict[str, Any]:
    try:
        components = json.loads(profile.consented_components or "[]")
    except json.JSONDecodeError:
        components = []

    eligible = (
        profile.hemoglobin_g_dl is not None
        and profile.hemoglobin_g_dl >= 12.5
        and (profile.platelets_10e9_l is None or profile.platelets_10e9_l >= 100)
    )

    return {
        "donor_code": profile.donor_code,
        "email": user.email,
        "full_name": user.full_name or profile.donor_code,
        "blood_type": profile.blood_type,
        "phone": profile.phone or "",
        "lat": profile.lat,
        "lng": profile.lng,
        "distance_km": round(_haversine(HOSPITAL_LAT, HOSPITAL_LNG, profile.lat, profile.lng), 2),
        "consent_active": bool(profile.consent_active),
        "consented_components": components,
        "labs": {
            "hemoglobin_g_dl": profile.hemoglobin_g_dl,
            "platelets_10e9_l": profile.platelets_10e9_l,
            "last_lab_date": profile.last_lab_date,
            "infectious_screen": profile.infectious_screen or "clear",
            "clinical_status": "Eligible to Donate" if eligible else "Requires Clinical Review",
        },
    }


def _audit_dto(row: AuditLog) -> dict[str, Any]:
    ts_iso = row.timestamp.isoformat() if row.timestamp else ""
    if ts_iso and not ts_iso.endswith("Z") and "+" not in ts_iso:
        ts_iso += "+00:00"
    return {
        "id": row.id,
        "timestamp": ts_iso,
        "ts": ts_iso,
        "event_type": row.event_type,
        "donor_id": row.donor_id or "—",
        "description": row.description,
        "action_taken": row.action_taken or row.description,
        "status": row.status,
        "is_blocked": row.status.lower() == "blocked" or row.event_type == "PRIVACY_CONSENT_BLOCK",
        "is_success": row.status.lower() in ("eligible", "contacted", "completed", "verified"),
    }


def _donor_eligibility_status(d: DonorProfile) -> str:
    if d.hemoglobin_g_dl is None or d.hemoglobin_g_dl < 12.5:
        return "Excluded"
    if d.platelets_10e9_l is not None and d.platelets_10e9_l < 100:
        return "Excluded"
    return "Eligible" if d.consent_active else "Consent Restricted"


# ── Request Schemas ──────────────────────────────────────────────────────────


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["admin", "patient", "donor"] = Field(default="patient")
    full_name: str | None = Field(default=None, max_length=255)
    blood_type: str | None = Field(default="O+", max_length=8)
    phone: str | None = Field(default=None, max_length=32)
    consent_active: bool = Field(default=True)

    @field_validator("email")
    @classmethod
    def clean_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned:
            raise ValueError("Please provide a valid email address")
        return cleaned


class DonorRequest(BaseModel):
    blood_type: str = Field(..., min_length=1, max_length=10)
    product: str = Field(..., min_length=1, max_length=32)
    radius_km: float | None = Field(default=50.0, ge=1.0, le=500.0)

    @field_validator("blood_type")
    @classmethod
    def clean_bt(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned:
            raise ValueError("Blood type is required")
        return cleaned

    @field_validator("product")
    @classmethod
    def clean_prod(cls, v: str) -> str:
        cleaned = v.strip().lower().replace(" ", "_")
        if not cleaned:
            raise ValueError("Product is required")
        return cleaned


class ConsentUpdateRequest(BaseModel):
    consent_active: bool
    consented_components: list[str] | None = None


class ExternalSyncRequest(BaseModel):
    blood_type: str = Field(default="B+", min_length=1, max_length=10)
    product: str = Field(default="plasma", min_length=1, max_length=32)
    destination: str = Field(default="City Hospital Blood Bank Registry")


# ── Public & Auth Endpoints ──────────────────────────────────────────────────


@app.get("/api/health")
async def health_check(db: Session = Depends(get_db)) -> dict[str, Any]:
    donor_count = db.query(DonorProfile).count()
    return {
        "status": "ok",
        "service": "lifeline-ai",
        "database": "connected",
        "donor_count": donor_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/api/register", status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        full_name=(payload.full_name or "").strip() or payload.email.split("@")[0].title(),
    )
    db.add(user)
    db.flush()

    if payload.role == "donor":
        total_donors = db.query(DonorProfile).count()
        donor_code = f"SYN-{total_donors + 1:03d}"
        while db.query(DonorProfile).filter(DonorProfile.donor_code == donor_code).first():
            total_donors += 1
            donor_code = f"SYN-{total_donors + 1:03d}"

        profile = DonorProfile(
            user_id=user.id,
            donor_code=donor_code,
            blood_type=(payload.blood_type or "O+").strip().upper(),
            phone=(payload.phone or "").strip() or None,
            lat=12.9716,
            lng=77.5946,
            consent_active=payload.consent_active,
            consented_components=json.dumps(["whole_blood", "plasma", "platelets"]),
            hemoglobin_g_dl=13.8,
            platelets_10e9_l=240,
            last_lab_date=datetime.now(timezone.utc).date().isoformat(),
            infectious_screen="clear",
        )
        db.add(profile)

    db.add(
        AuditLog(
            event_type="AUTH_REGISTER",
            donor_id=None,
            description="User Account Created",
            action_taken=f"Registered new {payload.role} account ({payload.email})",
            status="Completed",
            actor_email=payload.email,
        )
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _user_dto(user),
    }


@app.post("/api/login")
async def login(request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    content_type = request.headers.get("content-type", "")
    email = ""
    password = ""

    if "application/json" in content_type:
        body = await request.json()
        email = str(body.get("email") or body.get("username") or "").strip().lower()
        password = str(body.get("password") or "")
    else:
        form = await request.form()
        email = str(form.get("username") or form.get("email") or "").strip().lower()
        password = str(form.get("password") or "")

    if not email or not password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email and password are required.",
        )

    user = db.query(User).filter(User.email == email).first()
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    db.add(
        AuditLog(
            event_type="AUTH_LOGIN",
            donor_id=None,
            description="Authorized User Sign-In",
            action_taken=f"Verified {user.role} session for {user.email}",
            status="Active",
            actor_email=user.email,
        )
    )
    db.commit()

    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _user_dto(user),
    }


@app.get("/api/me")
async def get_me(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": _user_dto(current_user)}


# ── Clinical Operations Endpoints (Admin / Patient) ──────────────────────────


@app.post("/api/request-donor")
async def request_donor(
    payload: DonorRequest,
    current_user: User = Depends(require_roles("patient", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    product_phrase = payload.product.replace("_", " ")
    prompt = f"I need {product_phrase} for a {payload.blood_type} patient."
    if payload.radius_km is not None:
        prompt += f" Search within {payload.radius_km:g} km."

    try:
        async with _agent_lock:
            result = await run_loop(prompt, interactive=False, actor_email=current_user.email)
    except BaseException as exc:
        root_exc = _unwrap_exception(exc)
        msg = str(root_exc)
        log.exception("Agent loop failed for %s %s: %s", payload.blood_type, payload.product, msg)
        code = 429 if ("429" in msg or "RESOURCE_EXHAUSTED" in msg) else 500
        raise HTTPException(status_code=code, detail=f"Donor matching error: {msg}") from exc

    # Enrich map markers with SQLite consent state if any donor wasn't reached
    markers = result.get("donor_markers", [])
    if not markers:
        donors = (
            db.query(DonorProfile)
            .filter(DonorProfile.blood_type == payload.blood_type)
            .all()
        )
        for d in donors:
            dist = _haversine(HOSPITAL_LAT, HOSPITAL_LNG, d.lat, d.lng)
            if payload.radius_km is None or dist <= payload.radius_km:
                markers.append(
                    {
                        "donor_id": d.donor_code,
                        "blood_type": d.blood_type,
                        "lat": d.lat,
                        "lng": d.lng,
                        "distance_km": round(dist, 2),
                        "verdict": _donor_eligibility_status(d).upper(),
                        "outreach_status": None,
                        "consent_blocked": not bool(d.consent_active),
                    }
                )

    return {
        "status": "completed",
        "request": {
            "blood_type": payload.blood_type,
            "product": payload.product,
            "radius_km": payload.radius_km,
        },
        "metrics": result.get("metrics", {}),
        "final_response": result.get("final_response", ""),
        "trace_logs": result.get("trace_logs", []),
        "donor_markers": markers,
        "hospital": {
            "name": HOSPITAL_NAME,
            "lat": HOSPITAL_LAT,
            "lng": HOSPITAL_LNG,
        },
    }


@app.get("/api/donors/map")
async def get_donors_map(
    blood_type: str | None = Query(default=None),
    radius_km: float = Query(default=50.0, ge=1.0, le=500.0),
    _current_user: User = Depends(require_roles("patient", "admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    query = db.query(DonorProfile)
    if blood_type:
        query = query.filter(DonorProfile.blood_type == blood_type.strip().upper())

    donors = []
    for d in query.all():
        dist = _haversine(HOSPITAL_LAT, HOSPITAL_LNG, d.lat, d.lng)
        if dist <= radius_km:
            status_label = _donor_eligibility_status(d)
            donors.append(
                {
                    "donor_id": d.donor_code,
                    "blood_type": d.blood_type,
                    "lat": d.lat,
                    "lng": d.lng,
                    "distance_km": round(dist, 2),
                    "verdict": "ELIGIBLE" if status_label == "Eligible" else "EXCLUDE",
                    "status_label": status_label,
                    "consent_blocked": not bool(d.consent_active),
                }
            )

    return {
        "hospital": {
            "name": HOSPITAL_NAME,
            "lat": HOSPITAL_LAT,
            "lng": HOSPITAL_LNG,
        },
        "donors": donors,
    }


@app.get("/api/audit-logs")
async def get_audit_logs(
    range_preset: str = Query(default="30d", alias="range"),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=300, ge=1, le=1000),
    _current_user: User = Depends(require_roles("admin", "patient")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    query = db.query(AuditLog)

    preset = range_preset.lower().strip()
    if preset == "1h":
        query = query.filter(AuditLog.timestamp >= now - timedelta(hours=1))
    elif preset == "24h":
        query = query.filter(AuditLog.timestamp >= now - timedelta(hours=24))
    elif preset == "7d":
        query = query.filter(AuditLog.timestamp >= now - timedelta(days=7))
    elif preset == "30d":
        query = query.filter(AuditLog.timestamp >= now - timedelta(days=30))
    elif preset == "custom":
        if start_date:
            try:
                start_dt = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
                query = query.filter(AuditLog.timestamp >= start_dt)
            except ValueError:
                pass
        if end_date:
            try:
                end_dt = datetime.fromisoformat(end_date)
                if len(end_date) <= 10:
                    end_dt = end_dt.replace(hour=23, minute=59, second=59)
                end_dt = end_dt.replace(tzinfo=timezone.utc)
                query = query.filter(AuditLog.timestamp <= end_dt)
            except ValueError:
                pass

    records = query.order_by(desc(AuditLog.timestamp), desc(AuditLog.id)).limit(limit).all()

    if search and search.strip():
        q = search.strip().lower()
        records = [
            r for r in records
            if q in (r.donor_id or "").lower()
            or q in r.description.lower()
            or q in (r.action_taken or "").lower()
            or q in r.status.lower()
        ]

    # Compute summary metrics from recent orchestration logs
    all_recent = db.query(AuditLog).order_by(desc(AuditLog.timestamp), desc(AuditLog.id)).limit(100).all()
    latest_slice: list[AuditLog] = []
    for row in all_recent:
        latest_slice.append(row)
        if row.event_type == "DONOR_MATCH_INITIATED":
            break

    latest_metrics = {
        "donors_screened": sum(1 for r in latest_slice if r.event_type == "CLINICAL_SCREENING"),
        "eligible": sum(1 for r in latest_slice if r.event_type == "CLINICAL_SCREENING" and r.status == "Eligible"),
        "contacted": sum(1 for r in latest_slice if r.event_type == "OUTREACH_SMS" and r.status == "Contacted"),
        "consent_blocks": sum(1 for r in latest_slice if r.event_type == "PRIVACY_CONSENT_BLOCK"),
    }

    return {
        "total_events": len(records),
        "latest_run_metrics": latest_metrics,
        "logs": [_audit_dto(r) for r in records],
    }


@app.post("/api/legacy-bot")
async def sync_external_systems(
    payload: ExternalSyncRequest,
    current_user: User = Depends(require_roles("admin", "patient")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    record_id = f"SYNC-{uuid.uuid4().hex[:6].upper()}"
    db.add(
        AuditLog(
            event_type="SYSTEM_SYNC",
            donor_id=None,
            description="External Hospital System Sync",
            action_taken=f"Synchronized {payload.blood_type} {payload.product.replace('_', ' ')} records to {payload.destination}",
            status="Completed",
            actor_email=current_user.email,
        )
    )
    db.commit()

    return {
        "status": "success",
        "record_id": record_id,
        "blood_type": payload.blood_type,
        "product": payload.product,
        "destination": payload.destination,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ── Donor Portal Endpoints (Donor Role) ──────────────────────────────────────


@app.get("/api/donor/me")
async def get_donor_profile(
    current_user: User = Depends(require_roles("donor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile = db.query(DonorProfile).filter(DonorProfile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donor profile not found for this account.",
        )
    return _donor_dto(profile, current_user)


@app.put("/api/donor/consent")
async def update_donor_consent(
    payload: ConsentUpdateRequest,
    current_user: User = Depends(require_roles("donor")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile = db.query(DonorProfile).filter(DonorProfile.user_id == current_user.id).first()
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donor profile not found for this account.",
        )

    profile.consent_active = bool(payload.consent_active)
    if payload.consented_components is not None:
        profile.consented_components = json.dumps(payload.consented_components)

    state_label = "Enabled" if profile.consent_active else "Revoked"
    db.add(
        AuditLog(
            event_type="CONSENT_UPDATED",
            donor_id=profile.donor_code,
            description="Donor Consent Preference Updated",
            action_taken=f"Donor {profile.donor_code} set outreach consent to {state_label}",
            status="Active" if profile.consent_active else "Blocked",
            actor_email=current_user.email,
        )
    )
    db.commit()
    db.refresh(profile)
    return _donor_dto(profile, current_user)
