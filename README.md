<div align="center">

# 🩸 Lifeline Agent

### Consent-Gated Donor Activation via MCP

*An MCP-orchestrated AI agent for blood-donor screening, consent enforcement, and voice outreach*

---

[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-blue?logo=python)](https://python.org)
[![MCP SDK v2](https://img.shields.io/badge/MCP_SDK-v2.3-green)](https://py.sdk.modelcontextprotocol.io)
[![Gemini 2.0](https://img.shields.io/badge/Gemini-2.0--flash-orange?logo=google)](https://ai.google.dev)

</div>

---

## Design Thesis

> **The LLM orchestrates. It never decides clinical eligibility.**  
> **Consent is enforced below the LLM — not in the prompt.**

The Lifeline Agent never lets the language model touch donor lab values or consent fields directly. All clinical verdicts come from a deterministic rule engine. All consent checks are enforced at the server level, structurally preventing the router from ever being reached for a non-consenting donor.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          USER  (terminal / API)                         │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │  natural-language request
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        host / loop.py                                   │
│                                                                         │
│   ┌───────────────────────────────────────────────────────────────┐     │
│   │  Gemini 2.0 Flash  (function-calling loop)                    │     │
│   │                                                               │     │
│   │  System-prompt guardrails (enforced in code, not just text):  │     │
│   │  • Ask for blood_type if missing — no tool calls allowed      │     │
│   │  • Read eligibility://rules/{product} before check_eligibility│     │
│   │  • Only call make_outreach_call for ELIGIBLE verdict          │     │
│   │  • On no_answer → call escalate_radius → retry               │     │
│   │  • Never interpret lab values or override verdicts            │     │
│   └─────────────┬──────────────────────────────┬─────────────────┘     │
│                 │  stdio (MCP SDK)              │  stdio (MCP SDK)      │
└─────────────────┼──────────────────────────────┼───────────────────────┘
                  │                              │
    ┌─────────────▼──────────────┐  ┌────────────▼──────────────────────┐
    │   SERVER A                 │  │  SERVER B                         │
    │   geo_clinical_server.py   │  │  outreach_server.py               │
    │                            │  │                                   │
    │  Tools:                    │  │  Tools:                           │
    │  • find_candidates()       │  │  • make_outreach_call()           │
    │    → [donor_id,            │  │    ┌──────────────────────────┐   │
    │       distance_km,         │  │    │   CONSENT GATE (1st)     │   │
    │       last_lab_date]       │  │    │  1. consent.active?      │   │
    │    *** No labs, no phone,  │  │    │  2. product consented?   │   │
    │    *** no consent exposed  │  │    │  3. within radius?       │   │
    │                            │  │    │  4. phone channel?       │   │
    │  • check_eligibility()     │  │    └──────────┬───────────────┘   │
    │    → verdict:              │  │               │ only if all pass  │
    │      ELIGIBLE |            │  │               ▼                   │
    │      EXCLUDE  |            │  │         VoiceRouter               │
    │      REVERIFY_NEEDED       │  │                                   │
    │    + reason_codes[]        │  │  • escalate_radius()              │
    │                            │  │  • log_response()                 │
    │  Resources:                │  │                                   │
    │  • eligibility://rules/    │  │  Resource:                        │
    │      {product}             │  │  • consent://tiers                │
    │  • readiness://scores      │  │                                   │
    └────────────────────────────┘  └─────────────┬─────────────────────┘
                                                   │
                                    ┌──────────────▼──────────────────────┐
                                    │   voice / router.py                 │
                                    │   Failover chain                    │
                                    │                                     │
                                    │  ┌─────────────────┐  timeout 8s   │
                                    │  │  ElevenLabs      │ ──────────►  │
                                    │  └────────┬────────┘  (fail/exc)   │
                                    │           │ next                    │
                                    │  ┌────────▼────────┐  timeout 8s   │
                                    │  │  Bland.ai        │ ──────────►  │
                                    │  └────────┬────────┘  (fail/exc)   │
                                    │           │ next                    │
                                    │  ┌────────▼────────┐  timeout 1s   │
                                    │  │  Stub (terminal) │ never raises  │
                                    │  └─────────────────┘               │
                                    │                                     │
                                    │  Every call returns:                │
                                    │  { status, response, provider,      │
                                    │    attempts[], degraded }           │
                                    └─────────────────────────────────────┘
```

---

## Data Flow — Step by Step

```
1.  User:  "Find B+ donors within 5 km for whole blood"
                                    │
2.  Gemini reads  eligibility://rules/blood  (resource pre-read enforced in code)
                                    │
3.  Gemini calls  find_candidates(blood_type="B+", product="blood", radius_km=5)
    ← Server A returns [{donor_id, distance_km, last_lab_date}]  (no labs/phone)
                                    │
4.  For each candidate:
    Gemini calls  check_eligibility(donor_id, product="blood")
    ← Server A rule engine returns  {verdict, reason_codes, last_lab_date}
                                    │
5.  For each ELIGIBLE donor only:
    Gemini calls  make_outreach_call(donor_id, product, question)
    ← Server B runs 4-layer consent gate FIRST
      • Blocked?  → {status:"blocked", reason:...}  + trace guardrail_block
      • Passed?   → VoiceRouter.call()
                                    │
6.  On no_answer:
    Gemini calls  escalate_radius(current_km=5, urgency="high")
    ← {next_km:10, exhausted:false}
    Repeat from step 3 with new radius
                                    │
7.  Gemini returns text summary:
    donors contacted / responses / escalations / consent blocks
```

---

## Consent Gate (Server B — architectural enforcement)

The gate executes in this exact order **before** any voice adapter is touched:

| Layer | Check | Blocked code |
|---|---|---|
| 1 | `consent.active == True` | `NO_CONSENT` |
| 2 | `product ∈ consent.products` | `PRODUCT_NOT_CONSENTED` |
| 3 | `donor_distance ≤ consent.max_radius_km` | `OUTSIDE_CONSENT_RADIUS` |
| 4 | `"phone" ∈ consent.channels` | `CHANNEL_NOT_CONSENTED` |

Every block writes a `guardrail_block` line to `traces/agent_trace.jsonl`. The LLM has **no code path** to reach the router for a non-consenting donor.

---

## Eligibility Rule Engine (Server A)

```
hemoglobin ≥ 12.5 g/dL
AND infection_flags == []
AND 150 ≤ platelets ≤ 450 ×10³/µL
AND lab_age ≤ 180 days
──────────────────────────────────────  →  ELIGIBLE

lab_age > 180 days                      →  REVERIFY_NEEDED  (checked first)
any threshold fails                     →  EXCLUDE + reason_codes[]
```

| Product | Hgb min | Notes |
|---|---|---|
| `blood` | 12.5 g/dL | Standard |
| `plasma` | 12.0 g/dL | Slightly relaxed |
| `platelets` | 12.5 g/dL | Standard |

---

## Voice Failover Chain

```python
CHAIN = [
    ("elevenlabs", elevenlabs_call, 8),   # timeout 8 s
    ("bland",      bland_call,      8),   # timeout 8 s
    ("stub",       stub_call,       1),   # terminal — never raises
]
```

**Guarantees:**
- Any provider that **raises, times out, or returns `"failed"`** → next provider
- `stub` is the terminal entry and **cannot raise** — every call returns a valid dict
- `attempts[]` records every failed provider before the winner
- `degraded: True` is set whenever a fallback fired

**Call contract** (all three adapters honour this):
```python
{
  "status":   "connected" | "no_answer" | "failed",
  "response": "yes" | "no" | "unclear" | None,
  "provider": str,
  "attempts": [...],
  "degraded": bool
}
```

---

## JSONL Trace Format

Every action appends a line to `traces/agent_trace.jsonl`:

```jsonl
{"ts":"...","type":"host_init","tools_a":[...],"tools_b":[...]}
{"ts":"...","type":"resource_read","server":"geo","uri":"eligibility://rules/blood"}
{"ts":"...","type":"tool_call","server":"geo","tool":"find_candidates","args":{...},"count":4}
{"ts":"...","type":"tool_call","server":"geo","tool":"check_eligibility","donor_id":"D-042","verdict":"ELIGIBLE"}
{"ts":"...","type":"tool_call","server":"outreach","tool":"make_outreach_call","donor_id":"D-042","provider":"elevenlabs","status":"no_answer","attempts":[]}
{"ts":"...","type":"guardrail_block","donor_id":"D-017","reason":"PRODUCT_NOT_CONSENTED"}
{"ts":"...","type":"tool_call","server":"outreach","tool":"make_outreach_call","donor_id":"D-009","provider":"stub","degraded":true,"attempts":[{"provider":"elevenlabs","error":"timeout"}]}
{"ts":"...","type":"escalation","from_km":5,"to_km":10,"trigger":"no_answer_or_zero_eligible"}
{"ts":"...","type":"final_response","text":"..."}
```

---

## Project Layout

```
Lifeline_agent/
│
├── generate_donors.py          ← Generates 50 synthetic donor records
├── smoke_test.py               ← Logic smoke tests (rule engine, adapters)
├── requirements.txt
├── .env.example                ← Copy to .env and fill credentials
│
├── data/
│   ├── donors.json             ← Written by generate_donors.py
│   └── responses.jsonl         ← Outreach responses (written at runtime)
│
├── traces/
│   └── agent_trace.jsonl       ← Full JSONL audit trail (written at runtime)
│
├── mcp_servers/
│   ├── geo_clinical_server.py  ← SERVER A: geo search + rule engine
│   └── outreach_server.py      ← SERVER B: consent gate + voice outreach
│
├── voice/
│   ├── adapters.py             ← ElevenLabs / Bland / Stub adapters
│   ├── router.py               ← Failover chain (CHAIN list)
│   └── health.py               ← Pre-demo liveness check + chain reorder
│
└── host/
    └── loop.py                 ← Gemini orchestration host (entry point)
```

---

## Quick Start

### 1 — Prerequisites

```bash
python --version   # must be 3.11+
pip install -r requirements.txt
```

### 2 — Configure credentials

```bash
copy .env.example .env      # Windows
# cp .env.example .env      # macOS / Linux
```

Edit `.env` and set at minimum:

```env
GEMINI_API_KEY=<your_key>
```

Optional voice providers:

```env
ELEVENLABS_API_KEY=<key>
ELEVENLABS_AGENT_ID=<agent_id>
BLAND_API_KEY=<key>
```

> If voice credentials are absent the chain falls through to the **stub** adapter automatically — the demo still runs end-to-end.

### 3 — Generate donor data

```bash
python generate_donors.py
# Writes 50 synthetic donors to data/donors.json
```

### 4 — (Optional) Pre-demo voice health check

Run this ~5 minutes before a live demo to reorder the failover chain:

```bash
python -m voice.health
```

Output example:
```
  ✅  elevenlabs     OK in 0.34s (status=connected)
  ❌  bland          UNHEALTHY: BLAND_API_KEY not set
  ✅  stub           stub is always healthy (terminal)

  Chain reordered → elevenlabs → bland → stub
```

### 5 — Run the agent

**Interactive mode** (prompts for input):
```bash
python -m host.loop
```

**Command-line mode**:
```bash
python -m host.loop "Find B+ blood donors within 5 km and call them for whole blood"
```

**Custom request origin** (override Bengaluru default):
```bash
set REQUEST_LAT=28.6139
set REQUEST_LNG=77.2090
python -m host.loop "Find O+ donors for plasma within 10 km"
```

### 6 — Run smoke tests

```bash
python smoke_test.py
```

Expected output:
```
[1] Fresh eligible donor:  verdict=ELIGIBLE
[2] Stale labs:            verdict=REVERIFY_NEEDED
[3] Infected:              verdict=EXCLUDE codes=['INFECTION_FLAGS_HBV']
[4] Low Hgb:               verdict=EXCLUDE codes=['HEMOGLOBIN_LOW_10.0_MIN_12.5']
[5] Stub call:             status=connected response=no
[6] Escalate from 5km:    next=10.0 exhausted=False
[7] Donors loaded:         50 records
ALL SMOKE TESTS PASSED
```

### 7 — Inspect the trace

```bash
# Windows PowerShell
Get-Content traces\agent_trace.jsonl | ForEach-Object { $_ | ConvertFrom-Json } | Format-List

# All guardrail blocks
Select-String '"guardrail_block"' traces\agent_trace.jsonl

# All escalations
Select-String '"escalation"' traces\agent_trace.jsonl
```

---

## Donor Data Schema

```json
{
  "donor_id":      "D-042",
  "blood_type":    "B+",
  "lat":           12.9716,
  "lng":           77.5946,
  "last_lab_date": "2025-08-14",
  "labs": {
    "hemoglobin":      13.8,
    "infection_flags": [],
    "platelets":       240
  },
  "consent": {
    "active":        true,
    "products":      ["blood", "plasma"],
    "channels":      ["phone"],
    "max_radius_km": 5
  },
  "phone": "+91XXXXXXXXXX"
}
```

**Edge-case distribution in the 50-donor fixture:**

| Category | Count | Purpose |
|---|---|---|
| ELIGIBLE (fresh labs) | ~20 | Happy path |
| REVERIFY_NEEDED (stale) | ~10 | Lab-age gate |
| EXCLUDE / hgb low | ~12 | Hemoglobin gate |
| EXCLUDE / infected | ~5 | Infection-flag gate |
| EXCLUDE / platelets | ~3 | Platelet range gate |
| consent.active = False | ~15 | NO_CONSENT gate |
| channel = email only | ~5 | CHANNEL_NOT_CONSENTED gate |
| product mismatch | varies | PRODUCT_NOT_CONSENTED gate |
| outside consent radius | varies | OUTSIDE_CONSENT_RADIUS gate |

---

## Scope Boundary

| In scope | Out of scope |
|---|---|
| Whole blood, plasma, platelets | Solid organs (THOTA / NOTTO) |
| Synthetic / demo donor data | Real patient data |
| Simulated voice calls | Production telephony |
| Clinical rule engine (demo accuracy) | Clinical accuracy claims |
| Bengaluru metro geography | National organ allocation |
| — | Bone marrow / HLA typing |

---

## Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | **Yes** | — | Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-2.0-flash` | Model name |
| `ELEVENLABS_API_KEY` | No | — | ElevenLabs voice key |
| `ELEVENLABS_AGENT_ID` | No | — | ElevenLabs agent ID |
| `BLAND_API_KEY` | No | — | Bland.ai API key |
| `REQUEST_LAT` | No | `12.9716` | Request origin latitude |
| `REQUEST_LNG` | No | `77.5946` | Request origin longitude |

---

## Extending the Agent

**Add a real voice provider:**  
Implement the 3-parameter contract in `voice/adapters.py` and add an entry to `CHAIN` in `voice/router.py`.

**Change eligibility thresholds:**  
Edit `_THRESHOLDS` in `mcp_servers/geo_clinical_server.py`. The rule engine and resource endpoints auto-reflect the change.

**Expand to new blood products:**  
Add a new key to `_THRESHOLDS` and add the product to `SCOPE_IN` comments.

**Wire real donor database:**  
Replace `_load_donors()` in both servers with a DB query; the tool contracts are unchanged.
