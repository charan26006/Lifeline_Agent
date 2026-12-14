import json
import os
from pathlib import Path
from typing import Optional

import requests
from dotenv import load_dotenv

load_dotenv()

ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "").strip()
ELEVENLABS_AGENT_ID = os.getenv("ELEVENLABS_AGENT_ID", "").strip()
ELEVENLABS_PHONE_NUMBER_ID = os.getenv("ELEVENLABS_PHONE_NUMBER_ID", "").strip()


def _base(provider: str, status: str, response: Optional[str], reason: str = "") -> dict:
    result = {"status": status, "response": response, "provider": provider}
    if reason:
        result["reason"] = reason
    return result


def elevenlabs_call(donor_id: str, product: str, question: str, timeout_s: int = 8) -> dict:
    if os.getenv("ENABLE_LIVE_VOICE", "false").lower() != "true":
        return _base("elevenlabs", "failed", None, "Live voice disabled")

    if not all((ELEVENLABS_API_KEY, ELEVENLABS_AGENT_ID, ELEVENLABS_PHONE_NUMBER_ID)):
        return _base("elevenlabs", "failed", None, "ElevenLabs credentials missing")

    phone = _donor_phone(donor_id)
    if not phone:
        return _base("elevenlabs", "failed", None, "No donor phone number available")

    url = "https://api.elevenlabs.io/v1/convai/twilio/outbound-call"
    headers = {"xi-api-key": ELEVENLABS_API_KEY, "Content-Type": "application/json"}
    payload = {
        "agent_id": ELEVENLABS_AGENT_ID,
        "agent_phone_number_id": ELEVENLABS_PHONE_NUMBER_ID,
        "to_number": phone,
    }

    try:
        response = requests.post(
            url, json=payload, headers=headers, timeout=max(1, int(timeout_s))
        )
        if response.status_code == 200:
            return _base("elevenlabs", "connected", None)
        return _base("elevenlabs", "failed", None, response.text[:300])
    except requests.RequestException as exc:
        return _base("elevenlabs", "failed", None, str(exc)[:200])


def bland_call(donor_id: str, product: str, question: str, timeout_s: int = 8) -> dict:
    return _base("bland", "failed", None, "Provider disabled")


def stub_call(donor_id: str, product: str, question: str, timeout_s: int = 1) -> dict:
    return _base("stub", "connected", None, "Simulated response; no donor contacted")


def _donor_phone(donor_id: str) -> Optional[str]:
    path = Path(__file__).resolve().parent.parent / "data" / "donors.json"
    try:
        donors = json.loads(path.read_text(encoding="utf-8"))
        for donor in donors:
            if donor.get("donor_id") == donor_id:
                return donor.get("phone")
    except (OSError, ValueError, TypeError):
        return None
    return None