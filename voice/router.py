"""
voice/router.py
───────────────
Failover chain:  ElevenLabs (8 s) → Bland (8 s) → Stub (1 s, terminal)

Guarantees (per SPEC):
  • Any provider that raises, times-out, or returns "failed" → next provider.
  • Stub is terminal and cannot raise → every call returns a valid contract dict.
  • `attempts` list records every provider that failed before the winner.
  • `degraded: True` is set whenever a fallback occurred.
"""

from __future__ import annotations

import logging
from typing import Any

from voice.adapters import elevenlabs_call, bland_call, stub_call

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Chain definition  [name, callable, timeout_s]
# The list is intentionally module-level so health.py can reorder it.
# ---------------------------------------------------------------------------

CHAIN: list[tuple[str, Any, int]] = [
    ("elevenlabs", elevenlabs_call, 8),
    ("bland",      bland_call,      8),
    ("stub",       stub_call,       1),   # terminal — never raises
]


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------

class VoiceRouter:
    """
    Iterates CHAIN. For each entry:
      - calls fn(donor_id, product, question, timeout_s)
      - if result status is "connected" or "no_answer" -> return immediately
      - otherwise (status=="failed" OR exception) -> record in attempts, try next
    Terminal stub guarantees a response.
    """

    def call(self, donor_id: str, product: str, question: str) -> dict:
        attempts: list[dict] = []
        degraded = False

        for name, fn, timeout in CHAIN:
            try:
                result = fn(donor_id, product, question, timeout)

                if result.get("status") in ("connected", "no_answer"):
                    result["attempts"] = attempts
                    result["degraded"] = degraded
                    if degraded:
                        log.warning(
                            "provider chain fell back to %s -- "
                            "the contract is unchanged. attempts=%s",
                            name, attempts,
                        )
                    return result

                # Provider returned a bad / failed status -> record & try next
                err = result.get("reason", f"bad_status:{result.get('status')}")
                attempts.append({"provider": name, "error": err[:80]})
                degraded = True
                log.warning("router: %s -> failed (%s), trying next", name, err)

            except Exception as exc:
                err = str(exc)[:80]
                attempts.append({"provider": name, "error": err})
                degraded = True
                log.warning("router: %s -> exception (%s), trying next", name, exc)

        # -- Guaranteed terminal fallback -----------------------------------
        # We should never reach here because stub is the last entry in CHAIN
        # and stub never raises. This is a belt-and-braces safety net.
        log.error("router: exhausted CHAIN without a winner -- forcing stub")
        result = stub_call(donor_id, product, question, 1)
        result.update(provider="stub", attempts=attempts, degraded=True)
        return result

    # -----------------------------------------------------------------------
    # In-process health check (replaces voice/health.py CLI)
    # -----------------------------------------------------------------------

    def health(self) -> list[tuple[str, bool, str]]:
        """
        Ping each provider in CHAIN with a canary call.
        Reorders CHAIN so the first healthy non-stub provider leads.
        Stub always stays last (terminal guarantee).

        Returns:
            [(name, is_healthy, reason), ...] in original order.
        """
        _CANARY = "__health__"
        report: list[tuple[str, bool, str]] = []
        healthy: list[tuple[str, Any, int]] = []
        unhealthy: list[tuple[str, Any, int]] = []
        stub_entry: tuple[str, Any, int] | None = None

        for name, fn, timeout in list(CHAIN):
            if name == "stub":
                stub_entry = (name, fn, timeout)
                report.append((name, True, "stub is always healthy (terminal)"))
                continue
            try:
                result = fn(_CANARY, "blood", "health-check ping", timeout)
                if result.get("status") in ("connected", "no_answer"):
                    report.append((name, True, f"OK (status={result['status']})"))
                    healthy.append((name, fn, timeout))
                else:
                    reason = result.get("reason", f"status={result.get('status')}")
                    report.append((name, False, f"UNHEALTHY: {reason}"))
                    unhealthy.append((name, fn, timeout))
            except Exception as exc:
                report.append((name, False, f"EXCEPTION: {exc!s:.60}"))
                unhealthy.append((name, fn, timeout))

        # Reorder: healthy first, unhealthy after, stub last
        if stub_entry is None:
            stub_entry = ("stub", stub_call, 1)

        CHAIN.clear()
        CHAIN.extend(healthy + unhealthy + [stub_entry])

        for name, ok, reason in report:
            icon = "[OK]" if ok else "[!!]"
            log.info("health: %s %-14s %s", icon, name, reason)

        return report

