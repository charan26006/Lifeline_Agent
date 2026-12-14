"""
mcp_servers/outreach_server.py
------------------------------
MCP Server B: SQLite-backed Consent Guardrail & Twilio SMS/Voice outreach tool.
"""
from __future__ import annotations

import json
import os
import pathlib
import sys
import uuid

import requests
from dotenv import load_dotenv
load_dotenv()
ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from mcp.server.mcpserver import MCPServer

from database import DonorProfile, SessionLocal, init_db

mcp = MCPServer("outreach-server")
init_db()

TWILIO_ACCOUNT_SID = os.getenv("TWILIO_ACCOUNT_SID", "")
TWILIO_AUTH_TOKEN = os.getenv("TWILIO_AUTH_TOKEN", "")
TWILIO_FROM_NUMBER = os.getenv("TWILIO_FROM_NUMBER", "")


@mcp.tool()
def make_outreach_call(donor_id: str, product: str, question: str) -> dict:
    """
    Consent-gated Twilio SMS outreach.
    Queries DonorProfile in SQLite and blocks outreach whenever consent_active is False.
    """
    db = SessionLocal()
    try:
        donor = (
            db.query(DonorProfile)
            .filter(DonorProfile.donor_code == donor_id)
            .first()
        )
        if donor is None:
            return {
                "status": "blocked",
                "reason": "DONOR_NOT_FOUND",
                "provider": "twilio",
                "channel": "sms",
            }

        # Strict server-level Consent Guardrail below the LLM
        if not bool(donor.consent_active):
            return {
                "status": "blocked",
                "reason": "NO_CONSENT",
                "provider": "twilio",
                "channel": "sms",
            }

        try:
            allowed_components = json.loads(donor.consented_components or "[]")
        except json.JSONDecodeError:
            allowed_components = []

        norm_product = (product or "blood").strip().lower().replace(" ", "_")
        allowed_lower = [str(c).lower() for c in allowed_components]
        if not allowed_lower or (
            norm_product not in allowed_lower
            and not (norm_product == "blood" and "whole_blood" in allowed_lower)
        ):
            return {
                "status": "blocked",
                "reason": "PRODUCT_NOT_CONSENTED",
                "provider": "twilio",
                "channel": "sms",
            }
        if not donor.phone:
            return {
                "status": "failed",
                "reason": "NO_PHONE_NUMBER",
                "provider": "twilio",
                "channel": "sms",
            }

        product_label = norm_product.replace("_", "/")
        sms_body = (
            f"Lifeline demo: A coordinator is requesting availability for {product_label}. "
            "Reply YES to confirm donation."
            if product_label not in ("blood", "whole/blood")
            else "Lifeline demo: A coordinator is requesting availability. Reply YES only if you consent to be contacted."
        )

        # Use live Twilio REST API only if all credentials are configured
        if os.getenv("ENABLE_LIVE_SMS", "false").lower() == "true" and TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER:
            url = f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Messages.json"
            try:
                resp = requests.post(
                    url,
                    auth=(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN),
                    data={
                        "To": donor.phone,
                        "From": TWILIO_FROM_NUMBER,
                        "Body": sms_body,
                    },
                    timeout=10,
                )
                if 200 <= resp.status_code < 300:
                    payload = resp.json()
                    return {
                        "status": "connected",
                        "response": None,
                        "provider": "twilio",
                        "channel": "sms",
                        "mocked": False,
                        "sid": payload.get("sid", ""),
                        "message_body": sms_body,
                    }
                return {
                    "status": "failed",
                    "reason": resp.text,
                    "provider": "twilio",
                    "channel": "sms",
                }
            except Exception as exc:
                return {
                    "status": "failed",
                    "reason": str(exc),
                    "provider": "twilio",
                    "channel": "sms",
                }

        # Mocked Twilio SMS dispatch (safe default until user plugs in Twilio keys)
        mock_sid = f"SM_MOCK_{uuid.uuid4().hex[:12].upper()}"
        return {
            "status": "connected",
            "response": None,
            "provider": "twilio",
            "channel": "sms",
            "mocked": True,
            "sid": mock_sid,
            "message_body": sms_body,
        }
    finally:
        db.close()


@mcp.tool()
def escalate_radius(current_km: float, urgency: str = "medium") -> dict:
    try:
        km = float(current_km)
    except (TypeError, ValueError):
        return {"next_km": 0.0, "exhausted": True, "error": "Invalid radius"}
    return {"next_km": km + 5.0, "exhausted": False}


@mcp.tool()
def log_response(donor_id: str, status: str, response: str) -> dict:
    return {"ok": True, "donor_id": donor_id, "status": status, "response": response}


@mcp.resource("consent://tiers")
def resource_consent_tiers() -> str:
    return json.dumps({"sms_outreach": "active_consent_required"})


if __name__ == "__main__":
    mcp.run()
