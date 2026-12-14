"""
voice/health.py
───────────────
Pre-demo health check.

Usage (run ~5 minutes before the demo):
    python -m voice.health

What it does:
  1. Pings each provider with a synthetic canary call.
  2. Marks providers as healthy / unhealthy.
  3. Reorders router.CHAIN so the first healthy provider is at the top.
  4. Stub always stays as the last (terminal) entry.
  5. Prints a clear report.

The reorder is in-process only — restart the host to reset to defaults.
"""

from __future__ import annotations

import logging
import time

log = logging.getLogger(__name__)

# Canary donor / product used purely for health pings — never a real donor.
_CANARY_DONOR   = "__health_check__"
_CANARY_PRODUCT = "blood"
_CANARY_QUESTION = "Health check ping — please ignore."


def _ping(name: str, fn, timeout: int) -> tuple[bool, str]:
    """
    Call a single adapter with the canary payload.
    Returns (is_healthy: bool, reason: str).
    Stub is always considered healthy.
    """
    if name == "stub":
        return True, "stub is always healthy (terminal)"

    try:
        start = time.perf_counter()
        result = fn(_CANARY_DONOR, _CANARY_PRODUCT, _CANARY_QUESTION, timeout)
        elapsed = time.perf_counter() - start

        # Any non-exception response that isn't an explicit "failed" is healthy
        if result.get("status") in ("connected", "no_answer"):
            return True, f"OK in {elapsed:.2f}s (status={result['status']})"

        # "failed" with a credentials-not-set reason → warn but treat as unhealthy
        reason = result.get("reason", "status=failed")
        return False, f"UNHEALTHY: {reason}"

    except Exception as exc:
        return False, f"EXCEPTION: {exc!s:.80}"


def run_health_check(verbose: bool = True) -> list[tuple[str, bool, str]]:
    """
    Ping every provider in router.CHAIN, reorder CHAIN, return a report list.

    Returns:
        [(name, is_healthy, reason), ...]  in original order
    """
    # Import here to avoid circular; router.CHAIN is the live mutable list.
    import voice.router as _router

    report: list[tuple[str, bool, str]] = []

    if verbose:
        print("\n══════════════════════════════════════════")
        print("  Lifeline Agent — Voice Provider Health Check")
        print("══════════════════════════════════════════\n")

    healthy_entries   = []
    unhealthy_entries = []

    for name, fn, timeout in _router.CHAIN:
        ok, reason = _ping(name, fn, timeout)
        report.append((name, ok, reason))

        icon = "✅" if ok else "❌"
        if verbose:
            print(f"  {icon}  {name:<14} {reason}")

        if name == "stub":
            # Stub always stays last regardless of ordering
            stub_entry = (name, fn, timeout)
        elif ok:
            healthy_entries.append((name, fn, timeout))
        else:
            unhealthy_entries.append((name, fn, timeout))

    # Reorder: healthy first, unhealthy after, stub last (terminal guaranteed)
    new_chain = healthy_entries + unhealthy_entries + [stub_entry]
    _router.CHAIN.clear()
    _router.CHAIN.extend(new_chain)

    if verbose:
        print()
        ordered = [n for n, _, __ in new_chain]
        print(f"  Chain reordered → {' → '.join(ordered)}")
        print("\n══════════════════════════════════════════\n")

    return report


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    run_health_check(verbose=True)
