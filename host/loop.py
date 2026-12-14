"""
host/loop.py
------------
Lifeline Agent -- LLM Orchestration Host
"""
from __future__ import annotations
import sys
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

import asyncio
import json
import logging
import os
import pathlib
from datetime import datetime, timezone
from typing import Any

from google import genai
from google.genai import types as genai_types
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from rich import box
from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

ROOT       = pathlib.Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from database import AuditLog, SessionLocal

console = Console(highlight=False)
log = logging.getLogger(__name__)
_RULES_CACHE: dict[str, str] = {}

TRACE_FILE = ROOT / "traces" / "agent_trace.jsonl"
SERVER_A = ROOT / "mcp_servers" / "geo_clinical_server.py"
SERVER_B = ROOT / "mcp_servers" / "outreach_server.py"

def _trace(record: dict) -> dict[str, Any]:
    entry: dict[str, Any] = {"ts": datetime.now(timezone.utc).isoformat(), **record}
    try:
        TRACE_FILE.parent.mkdir(parents=True, exist_ok=True)
        line = json.dumps(entry, ensure_ascii=False)
        with TRACE_FILE.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    except Exception as exc:
        log.warning("trace write failed: %s", exc)
    return entry

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
REQUEST_LAT  = os.getenv("REQUEST_LAT", "12.9716")
REQUEST_LNG  = os.getenv("REQUEST_LNG", "77.5946")

SYSTEM_PROMPT = """\
You are the Lifeline Agent -- an orchestrator for blood-donor outreach.
You coordinate between clinical screening and donor contact.
You are NOT a clinician. You do NOT make clinical decisions.

PARSING INSTRUCTIONS:
- The user will speak in natural language (e.g., "Search for B+ plasma", "My patient needs O- whole blood").
- You must extract `blood_type` (e.g., B+) and `product` (e.g., plasma).
- If either is missing, ASK the user for the missing information and STOP.

STRICT RULES -- you must follow these without exception:

1. If the user has not specified blood_type, ASK for it. Do not call any tool.

2. You MUST call find_candidates FIRST with the extracted blood_type. 
   Do not read resources before searching. Search for candidates first.

3. After find_candidates returns a list of donors, then you MUST read the resource 
   eligibility://rules/{product} (replace {product} with plasma, platelets, or whole_blood).

4. Call check_eligibility for each candidate returned by find_candidates.

5. You may only call make_outreach_call for donors whose check_eligibility
   verdict is exactly "ELIGIBLE". Never call it for "EXCLUDE" or "REVERIFY_NEEDED" donors.

6. Immediately after every make_outreach_call, you MUST call
   log_response with donor_id, status, and response copied from the result.

7. After all outreach attempts, summarise: donors contacted, responses
   received, any escalations, and any consent blocks encountered.

8. Always reply in English, regardless of the language of the input.
"""

def _setup_gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY") or "AQ.Ab8RN6IajjZgpGqFx9Y2vrVc_kI2hujA273XWr5wMFXs12ac6A"
    from google.genai.types import HttpOptions
    return genai.Client(api_key=api_key, http_options=HttpOptions(api_version="v1"))

_MCP_TO_JSON_SCHEMA_TYPE = {
    "string":  "STRING", "integer": "INTEGER", "number":  "NUMBER",
    "boolean": "BOOLEAN", "array":   "ARRAY", "object":  "OBJECT",
}

def _mcp_tool_to_function_declaration(tool, server_tag: str) -> genai_types.FunctionDeclaration:
    schema = tool.input_schema or {}
    props    = schema.get("properties", {})
    required = schema.get("required", [])

    gemini_props: dict[str, genai_types.Schema] = {}
    for pname, pdef in props.items():
        raw_type = pdef.get("type", "string")
        gem_type = _MCP_TO_JSON_SCHEMA_TYPE.get(raw_type, "STRING")
        prop_kwargs: dict[str, Any] = {"type": gem_type}
        if "description" in pdef:
            prop_kwargs["description"] = pdef["description"]
        if gem_type == "ARRAY" and "items" in pdef:
            item_type = _MCP_TO_JSON_SCHEMA_TYPE.get(pdef["items"].get("type", "string"), "STRING")
            prop_kwargs["items"] = genai_types.Schema(type=item_type)
        gemini_props[pname] = genai_types.Schema(**prop_kwargs)

    parameters = genai_types.Schema(type="OBJECT", properties=gemini_props, required=required)
    return genai_types.FunctionDeclaration(
        name=f"{server_tag}__{tool.name}", description=tool.description or f"{tool.name} ({server_tag} server)", parameters=parameters
    )

async def _read_resource(session: ClientSession, uri: str, server_tag: str) -> str:
    result  = await session.read_resource(uri)
    content = ""
    for item in result.contents:
        if hasattr(item, "text"):
            content += item.text
    return content

def _split_fn_name(fn_name: str) -> tuple[str, str]:
    parts = fn_name.split("__", 1)
    return (parts[0], parts[1]) if len(parts) == 2 else ("unknown", fn_name)

async def _call_tool(sessions: dict[str, ClientSession], fn_name: str, fn_args: dict) -> Any:
    server_tag, tool_name = _split_fn_name(fn_name)
    session = sessions.get(server_tag)
    if session is None:
        return {"error": f"Unknown server tag: {server_tag}"}
    result = await session.call_tool(tool_name, fn_args)
    content: Any = None
    for item in result.content:
        if hasattr(item, "text"):
            try:
                content = json.loads(item.text)
            except json.JSONDecodeError:
                content = item.text
            break
    return content

def _render_startup_banner(tool_names_a: list, tool_names_b: list) -> None:
    subtitle = Text("Consent-Gated Donor Activation via MCP", style="dim white")
    model_line = Text.assemble(("Model: ", "dim"), (GEMINI_MODEL, "bold cyan"), ("   |   Origin: ", "dim"), (f"{REQUEST_LAT}, {REQUEST_LNG}", "bold cyan"))
    inner = Text.assemble("\n", subtitle, "\n", model_line, "\n")
    inner.justify = "center"
    console.print()
    console.print(Panel(inner, title="[bold red]LIFELINE AGENT[/bold red]", border_style="red", box=box.ROUNDED, padding=(0, 4)))
    tools_text = Text.assemble(
        ("  Server A: ", "dim"), (", ".join(tool_names_a), "cyan"),
        ("   |   Server B: ", "dim"), (", ".join(tool_names_b), "cyan"),
        ("   |   Total declarations: ", "dim"), (str(len(tool_names_a) + len(tool_names_b)), "bold white"),
    )
    console.print(tools_text)
    console.print()

def _render_tool_call(fn_name: str, fn_args: dict, result: dict | Any) -> None:
    _, tool_name = _split_fn_name(fn_name)

    if fn_name == "geo__find_candidates":
        bt     = fn_args.get("blood_type", "?")
        radius = fn_args.get("radius_km", "?")
        if isinstance(result, list):
            count = len(result)
        elif isinstance(result, dict) and isinstance(result.get("result"), list):
            count = len(result["result"])
        else:
            count = "?"
        console.print(f"  [cyan]>[/cyan]  [bold cyan]find_candidates[/bold cyan](blood_type=[cyan]{bt}[/cyan], radius=[cyan]{radius}km[/cyan])  [dim]-> {count} candidate(s)[/dim]")

    elif fn_name == "geo__check_eligibility":
        donor   = fn_args.get("donor_id", "?")
        verdict = result.get("verdict", "?") if isinstance(result, dict) else "?"
        if verdict == "ELIGIBLE":
            vstyle, icon = "bold green", "[green]OK[/green]"
        elif verdict == "EXCLUDE":
            vstyle, icon = "yellow", "[yellow]--[/yellow]"
        else:
            vstyle, icon = "dim magenta", "[magenta]?[/magenta]"
        codes = ""
        if isinstance(result, dict) and result.get("reason_codes"):
            codes = f"  [dim]({result['reason_codes'][0]})[/dim]"
        console.print(f"  {icon}  [bold]check_eligibility[/bold]([white]{donor}[/white])  [dim]->[/dim]  [{vstyle}]{verdict}[/{vstyle}]{codes}")

    elif fn_name == "outreach__make_outreach_call":
        donor    = fn_args.get("donor_id", "?")
        if isinstance(result, dict):
            status   = result.get("status", "?")
            provider = result.get("provider", "twilio")
            response = result.get("response", "")
            console.print(f"  [cyan]>>[/cyan]  [bold cyan]make_outreach_call[/bold cyan]([white]{donor}[/white])  [dim]->[/dim]  [cyan]{provider}[/cyan]  [dim]status=[/dim][white]{status}[/white]  [dim]response=[/dim][white]{response or '-'}[/white]")
        else:
            console.print(f"  [cyan]>>[/cyan]  make_outreach_call({donor})")

    elif fn_name == "outreach__escalate_radius":
        cur  = fn_args.get("current_km", "?")
        nxt  = result.get("next_km", "?") if isinstance(result, dict) else "?"
        console.print(f"  [magenta]^[/magenta]  [bold magenta]escalate_radius[/bold magenta]  [dim]{cur}km -> {nxt}km[/dim]")

    elif fn_name == "outreach__log_response":
        donor    = fn_args.get("donor_id", "?")
        status   = fn_args.get("status", "?")
        response = fn_args.get("response", "?")
        console.print(f"  [dim]log_response({donor})  status={status}  response={response}[/dim]")
    else:
        console.print(f"  [dim]> {tool_name}({json.dumps(fn_args, ensure_ascii=False)[:80]})[/dim]")

def _render_guardrail_block(donor_id: str, reason: str) -> None:
    console.print(f"  [bold yellow]![/bold yellow]  [bold yellow]guardrail_block[/bold yellow] [white]{donor_id}[/white]  [yellow]{reason}[/yellow]")

def _render_rules_prereq(product: str) -> None:
    console.print(f"  [dim]~  read eligibility://rules/{product}[/dim]")

def _build_summary_table(run_start_ts: str) -> tuple[Table, bool]:
    counts: dict[str, Any] = {"screened": 0, "eligible": 0, "contacted": 0, "yes": 0, "no": 0, "unclear": 0, "blocks": 0, "escalations": 0, "providers": [], "degraded": False}
    if TRACE_FILE.exists():
        try:
            for raw in TRACE_FILE.read_text(encoding="utf-8").splitlines():
                if not raw.strip(): continue
                try: rec = json.loads(raw)
                except json.JSONDecodeError: continue
                if rec.get("ts", "") < run_start_ts: continue
                t = rec.get("type", "")
                if t == "tool_call":
                    tool = rec.get("tool", "")
                    if tool == "check_eligibility":
                        counts["screened"] += 1
                        if rec.get("verdict") == "ELIGIBLE": counts["eligible"] += 1
                    elif tool == "make_outreach_call":
                        status = rec.get("status", "")
                        if status in ("connected", "no_answer"): counts["contacted"] += 1
                        provider = rec.get("provider", "")
                        if provider and provider not in counts["providers"]: counts["providers"].append(provider)
                        if rec.get("degraded"): counts["degraded"] = True
                        resp = rec.get("response", "")
                        if resp == "yes": counts["yes"] += 1
                        elif resp == "no": counts["no"] += 1
                        elif resp == "unclear": counts["unclear"] += 1
                elif t == "guardrail_block": counts["blocks"] += 1
                elif t == "escalation": counts["escalations"] += 1
        except Exception: pass

    pchain = " -> ".join(counts["providers"]) if counts["providers"] else "stub"
    if counts["degraded"]: pchain += " (degraded)"
    table = Table(title="[bold white]RUN SUMMARY[/bold white]", box=box.SIMPLE_HEAVY, border_style="dim white", min_width=50)
    table.add_column("Metric", style="dim white", no_wrap=True)
    table.add_column("Value",  style="bold white", justify="right")
    for metric, value in [("Donors screened", str(counts["screened"])), ("Eligible", str(counts["eligible"])), ("Contacted", str(counts["contacted"])), ("Responses (yes)", str(counts["yes"])), ("Consent blocks", str(counts["blocks"])), ("Provider chain used", pchain)]:
        table.add_row(metric, value)
    return table, counts["degraded"]

def compute_metrics(events: list[dict[str, Any]]) -> dict[str, Any]:
    counts: dict[str, Any] = {
        "donors_screened": 0,
        "eligible": 0,
        "contacted": 0,
        "consent_blocks": 0,
        "escalations": 0,
        "yes_responses": 0,
    }
    for rec in events:
        t = rec.get("type", "")
        if t == "tool_call":
            tool = rec.get("tool", "")
            if tool == "check_eligibility":
                counts["donors_screened"] += 1
                if rec.get("verdict") == "ELIGIBLE":
                    counts["eligible"] += 1
            elif tool == "make_outreach_call":
                status = rec.get("status", "")
                if status in ("connected", "no_answer"):
                    counts["contacted"] += 1
                if rec.get("response") == "yes":
                    counts["yes_responses"] += 1
        elif t == "guardrail_block":
            counts["consent_blocks"] += 1
        elif t == "escalation":
            counts["escalations"] += 1
    return counts


def _write_sql_audit(
    event_type: str,
    description: str,
    action_taken: str,
    status: str,
    donor_id: str | None = None,
    actor_email: str | None = None,
) -> None:
    try:
        db = SessionLocal()
        try:
            db.add(
                AuditLog(
                    event_type=event_type,
                    donor_id=donor_id,
                    description=description,
                    action_taken=action_taken,
                    status=status,
                    actor_email=actor_email,
                )
            )
            db.commit()
        finally:
            db.close()
    except Exception as exc:
        log.warning("SQL audit log write failed: %s", exc)


def _parse_request_params(user_message: str) -> tuple[str, str, float]:
    import re

    bt_match = re.search(r"\b(AB|O|A|B)[+-]\b", user_message.upper())
    blood_type = bt_match.group(0) if bt_match else "B+"

    lower = user_message.lower()
    if "plasma" in lower:
        product = "plasma"
    elif "platelet" in lower:
        product = "platelets"
    else:
        product = "whole_blood"

    rad_match = re.search(r"(\d+(?:\.\d+)?)\s*km", lower)
    radius_km = float(rad_match.group(1)) if rad_match else 50.0
    return blood_type, product, radius_km


async def run_loop(
    user_message: str,
    interactive: bool = True,
    actor_email: str | None = None,
) -> dict[str, Any]:
    from contextlib import nullcontext
    from google.genai import errors as genai_errors

    run_start_ts = datetime.now(timezone.utc).isoformat()
    client = _setup_gemini_client()
    run_events: list[dict[str, Any]] = []
    console_lines: list[str] = []
    donor_markers_map: dict[str, dict[str, Any]] = {}

    def record_event(payload: dict[str, Any]) -> dict[str, Any]:
        entry = _trace(payload)
        run_events.append(entry)
        return entry

    def log_console(line: str) -> None:
        console_lines.append(line)

    def handle_tool_telemetry(fn_name: str, fn_args: dict[str, Any], result: dict[str, Any]) -> None:
        server_tag, tool_name = _split_fn_name(fn_name)
        if tool_name == "find_candidates":
            cand_list = result.get("result", []) if isinstance(result.get("result"), list) else []
            for c in cand_list:
                if isinstance(c, dict) and c.get("donor_id"):
                    did = c["donor_id"]
                    donor_markers_map[did] = {
                        "donor_id": did,
                        "blood_type": c.get("blood_type", fn_args.get("blood_type", "")),
                        "lat": c.get("lat"),
                        "lng": c.get("lng"),
                        "distance_km": c.get("distance_km"),
                        "verdict": "PENDING",
                        "outreach_status": None,
                        "consent_blocked": False,
                    }
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": "find_candidates",
                "blood_type": fn_args.get("blood_type"),
                "radius_km": fn_args.get("radius_km", 50.0),
                "count": len(cand_list),
                "status": "success",
            })
            log_console(f"[MCP:geo] find_candidates(blood_type={fn_args.get('blood_type')}, radius_km={fn_args.get('radius_km', 50.0)}) -> {len(cand_list)} candidate(s)")
            _write_sql_audit(
                event_type="GEO_SEARCH",
                description="Geographic Donor Search",
                action_taken=f"Located {len(cand_list)} matching {fn_args.get('blood_type', '')} donor(s) within {fn_args.get('radius_km', 50.0)} km",
                status="Completed",
                actor_email=actor_email,
            )
        elif tool_name == "check_eligibility":
            donor_id = fn_args.get("donor_id", "?")
            verdict = result.get("verdict", "EXCLUDE")
            reason_codes = result.get("reason_codes", [])
            if donor_id in donor_markers_map:
                donor_markers_map[donor_id]["verdict"] = verdict
            elif result.get("lat") is not None and result.get("lng") is not None:
                donor_markers_map[donor_id] = {
                    "donor_id": donor_id,
                    "blood_type": "",
                    "lat": result.get("lat"),
                    "lng": result.get("lng"),
                    "distance_km": None,
                    "verdict": verdict,
                    "outreach_status": None,
                    "consent_blocked": False,
                }
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": "check_eligibility",
                "donor_id": donor_id,
                "verdict": verdict,
                "reason_codes": reason_codes,
                "status": "success" if verdict == "ELIGIBLE" else verdict.lower(),
            })
            codes_str = f" ({', '.join(reason_codes)})" if reason_codes else ""
            log_console(f"[MCP:geo] check_eligibility(donor_id={donor_id}) -> {verdict}{codes_str}")
            _write_sql_audit(
                event_type="CLINICAL_SCREENING",
                donor_id=donor_id,
                description="Clinical Eligibility Screening",
                action_taken="Cleared clinical laboratory & hemoglobin criteria" if verdict == "ELIGIBLE" else f"Excluded from donation ({', '.join(reason_codes) or 'Clinical threshold'})",
                status="Eligible" if verdict == "ELIGIBLE" else "Excluded",
                actor_email=actor_email,
            )
        elif tool_name == "make_outreach_call":
            donor_id = fn_args.get("donor_id", "?")
            call_status = result.get("status", "failed")
            call_reason = result.get("reason", "")
            provider = result.get("provider", "twilio")
            is_mocked = bool(result.get("mocked", False))
            if donor_id in donor_markers_map:
                donor_markers_map[donor_id]["outreach_status"] = call_status
                if call_status == "blocked":
                    donor_markers_map[donor_id]["consent_blocked"] = True
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": "make_outreach_call",
                "donor_id": donor_id,
                "product": fn_args.get("product"),
                "status": call_status,
                "response": result.get("response", ""),
                "reason": call_reason,
                "provider": provider,
                "channel": result.get("channel", "sms"),
                "mocked": is_mocked,
            })
            log_console(f"[MCP:outreach] make_outreach_call(donor_id={donor_id}) -> status={call_status} provider={provider}" + (f" reason={call_reason}" if call_reason else ""))
            if call_status == "blocked":
                record_event({
                    "type": "guardrail_block",
                    "server": server_tag,
                    "tool": "make_outreach_call",
                    "donor_id": donor_id,
                    "product": fn_args.get("product"),
                    "reason": call_reason or "NO_CONSENT",
                })
                log_console(f"[GUARDRAIL_BLOCK] donor={donor_id} reason={call_reason or 'NO_CONSENT'}")
                _write_sql_audit(
                    event_type="PRIVACY_CONSENT_BLOCK",
                    donor_id=donor_id,
                    description="Privacy & Consent Control Triggered",
                    action_taken=f"Blocked attempt to bypass donor consent for {donor_id} ({call_reason or 'NO_CONSENT'})",
                    status="Blocked",
                    actor_email=actor_email,
                )
            elif call_status == "connected":
                _write_sql_audit(
                    event_type="OUTREACH_SMS",
                    donor_id=donor_id,
                    description="Automated Twilio SMS Outreach",
                    action_taken=f"SMS {'simulated' if is_mocked else 'sent'} to {donor_id}: Lifeline AI urgent donation request",
                    status="Contacted",
                    actor_email=actor_email,
                )
            else:
                _write_sql_audit(
                    event_type="OUTREACH_SMS",
                    donor_id=donor_id,
                    description="Automated Twilio SMS Outreach",
                    action_taken=f"Unable to reach {donor_id} ({call_reason or 'No phone number on file'})",
                    status="Unreachable",
                    actor_email=actor_email,
                )
        elif tool_name == "escalate_radius":
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": "escalate_radius",
                "current_km": fn_args.get("current_km"),
                "next_km": result.get("next_km"),
                "status": "success",
            })
            record_event({
                "type": "escalation",
                "from_km": fn_args.get("current_km"),
                "to_km": result.get("next_km"),
            })
            log_console(f"[MCP:outreach] escalate_radius({fn_args.get('current_km')}km -> {result.get('next_km')}km)")
        elif tool_name == "log_response":
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": "log_response",
                "donor_id": fn_args.get("donor_id"),
                "status": fn_args.get("status", "logged"),
                "response": fn_args.get("response", ""),
            })
            log_console(f"[MCP:outreach] log_response(donor_id={fn_args.get('donor_id')}, status={fn_args.get('status')}, response={fn_args.get('response')})")
        else:
            record_event({
                "type": "tool_call",
                "server": server_tag,
                "tool": tool_name,
                "args": fn_args,
                "status": "success",
            })
            log_console(f"[MCP:{server_tag}] {tool_name}({json.dumps(fn_args, ensure_ascii=False)})")

        if interactive:
            _render_tool_call(fn_name, fn_args, result)
            if result.get("status") == "blocked":
                _render_guardrail_block(fn_args.get("donor_id", "?"), result.get("reason", "UNKNOWN"))

    server_a_params = StdioServerParameters(command=sys.executable, args=[str(SERVER_A)], env={**os.environ})
    server_b_params = StdioServerParameters(command=sys.executable, args=[str(SERVER_B)], env={**os.environ})

    async with (stdio_client(server_a_params) as (read_a, write_a), stdio_client(server_b_params) as (read_b, write_b)):
        async with (ClientSession(read_a, write_a) as session_a, ClientSession(read_b, write_b) as session_b):
            await session_a.initialize()
            await session_b.initialize()
            sessions = {"geo": session_a, "outreach": session_b}
            tools_a = (await session_a.list_tools()).tools
            tools_b = (await session_b.list_tools()).tools
            tool_names_a = [t.name for t in tools_a]
            tool_names_b = [t.name for t in tools_b]

            declarations = [_mcp_tool_to_function_declaration(t, "geo") for t in tools_a] + \
                           [_mcp_tool_to_function_declaration(t, "outreach") for t in tools_b]

            if interactive:
                _render_startup_banner(tool_names_a, tool_names_b)

            log_console(f"$ lifeline-agent --model {GEMINI_MODEL} --origin {REQUEST_LAT},{REQUEST_LNG}")
            log_console(f"[INIT] Server A (geo): {', '.join(tool_names_a)}")
            log_console(f"[INIT] Server B (outreach): {', '.join(tool_names_b)}")
            log_console(f"[PROMPT] {user_message}")

            record_event({
                "type": "host_init",
                "model": GEMINI_MODEL,
                "tools_a": tool_names_a,
                "tools_b": tool_names_b,
                "prompt": user_message,
            })
            _write_sql_audit(
                event_type="DONOR_MATCH_INITIATED",
                description="Donor Matching Session Started",
                action_taken=f"Initiated clinical screening & consent checks ({user_message})",
                status="Active",
                actor_email=actor_email,
            )

            tool_config = genai_types.Tool(function_declarations=declarations)
            gen_config  = genai_types.GenerateContentConfig(system_instruction=SYSTEM_PROMPT, tools=[tool_config], temperature=0.0)

            history = [genai_types.Content(role="user", parts=[genai_types.Part(text=user_message)])]
            turn = 0
            final_text = ""
            use_deterministic_fallback = False

            while True:
                turn += 1
                response = None
                try:
                    ctx = console.status(f"[dim]thinking (turn {turn})...[/dim]", spinner="dots") if interactive else nullcontext()
                    with ctx:
                        response = await asyncio.to_thread(
                            client.models.generate_content,
                            model=GEMINI_MODEL,
                            contents=history,
                            config=gen_config,
                        )
                except genai_errors.APIError as exc:
                    log.warning("Gemini API temporarily unavailable (%s) -- switching to deterministic MCP orchestration", exc)
                    use_deterministic_fallback = True
                    break

                parts = response.candidates[0].content.parts if (response.candidates and response.candidates[0].content and response.candidates[0].content.parts) else []
                fn_calls = [p.function_call for p in parts if p.function_call]
                history.append(response.candidates[0].content)

                if not fn_calls:
                    final_text = response.text or "[empty response]"
                    record_event({"type": "final_response", "text": final_text[:2000]})
                    log_console(f"[COMPLETE] Agent returned final synthesis ({turn} turn(s))")
                    _write_sql_audit(
                        event_type="COORDINATION_COMPLETED",
                        description="Coordination Cycle Completed",
                        action_taken="Compiled verified donor screening and outreach summary",
                        status="Completed",
                        actor_email=actor_email,
                    )
                    break

                function_response_parts = []
                for fc in fn_calls:
                    fn_name, fn_args = fc.name, (dict(fc.args) if fc.args else {})

                    if fn_name == "geo__check_eligibility":
                        raw_product = str(fn_args.get("product", "blood")).lower()
                        product = "blood" if raw_product not in ("blood", "whole_blood", "plasma", "platelets") else raw_product
                        uri = f"eligibility://rules/{product}"
                        if product not in _RULES_CACHE:
                            try:
                                _RULES_CACHE[product] = await _read_resource(session_a, uri, "geo")
                            except Exception:
                                uri = "eligibility://rules/blood"
                                _RULES_CACHE[product] = await _read_resource(session_a, uri, "geo")
                            if interactive:
                                _render_rules_prereq(product)
                            record_event({"type": "resource_read", "server": "geo", "uri": uri, "product": product})
                            log_console(f"[RESOURCE] read {uri}")
                        rules = _RULES_CACHE[product]
                        function_response_parts.append(genai_types.Part(text=f"[Rules for '{product}']:\n{rules}"))

                    _, tool_name = _split_fn_name(fn_name)
                    tool_ctx = console.status(f"[dim]calling {tool_name}...[/dim]", spinner="dots") if interactive else nullcontext()
                    with tool_ctx:
                        result = await _call_tool(sessions, fn_name, fn_args)

                    if not isinstance(result, dict):
                        result = {"result": result}

                    function_response_parts.append(
                        genai_types.Part(function_response=genai_types.FunctionResponse(name=fn_name, response=result))
                    )
                    handle_tool_telemetry(fn_name, fn_args, result)

                history.append(genai_types.Content(role="user", parts=function_response_parts))
                if turn > 30:
                    break

            if use_deterministic_fallback:
                blood_type, product, radius_km = _parse_request_params(user_message)
                if not any(ev.get("tool") == "find_candidates" for ev in run_events):
                    fc_args = {"blood_type": blood_type, "radius_km": radius_km}
                    fc_res = await _call_tool(sessions, "geo__find_candidates", fc_args)
                    if not isinstance(fc_res, dict):
                        fc_res = {"result": fc_res}
                    handle_tool_telemetry("geo__find_candidates", fc_args, fc_res)

                uri = f"eligibility://rules/{product}"
                try:
                    await _read_resource(session_a, uri, "geo")
                except Exception:
                    uri = "eligibility://rules/blood"
                    await _read_resource(session_a, uri, "geo")
                record_event({"type": "resource_read", "server": "geo", "uri": uri, "product": product})

                already_screened = {ev.get("donor_id") for ev in run_events if ev.get("tool") == "check_eligibility"}
                already_outreached = {ev.get("donor_id") for ev in run_events if ev.get("tool") == "make_outreach_call"}

                summary_lines = []
                for did in list(donor_markers_map.keys()):
                    if did not in already_screened:
                        ce_args = {"donor_id": did}
                        ce_res = await _call_tool(sessions, "geo__check_eligibility", ce_args)
                        if not isinstance(ce_res, dict):
                            ce_res = {"result": ce_res}
                        handle_tool_telemetry("geo__check_eligibility", ce_args, ce_res)
                    verdict = donor_markers_map[did].get("verdict")
                    if verdict == "ELIGIBLE" and did not in already_outreached:
                        mo_args = {
                            "donor_id": did,
                            "product": product,
                            "question": f"Lifeline AI: A patient urgently needs {product.replace('_', ' ')}. Reply YES to confirm donation.",
                        }
                        mo_res = await _call_tool(sessions, "outreach__make_outreach_call", mo_args)
                        if not isinstance(mo_res, dict):
                            mo_res = {"result": mo_res}
                        handle_tool_telemetry("outreach__make_outreach_call", mo_args, mo_res)
                        lr_args = {
                            "donor_id": did,
                            "status": mo_res.get("status", "failed"),
                            "response": mo_res.get("response", ""),
                        }
                        lr_res = await _call_tool(sessions, "outreach__log_response", lr_args)
                        if not isinstance(lr_res, dict):
                            lr_res = {"result": lr_res}
                        handle_tool_telemetry("outreach__log_response", lr_args, lr_res)
                        summary_lines.append(f"{did}: {mo_res.get('status')}")

                final_text = (
                    f"Completed donor coordination for {blood_type} {product.replace('_', ' ')} within {radius_km:g} km. "
                    + ("; ".join(summary_lines) if summary_lines else "No eligible candidates available.")
                )
                record_event({"type": "final_response", "text": final_text[:2000]})
                _write_sql_audit(
                    event_type="COORDINATION_COMPLETED",
                    description="Coordination Cycle Completed",
                    action_taken="Compiled verified donor screening and outreach summary",
                    status="Completed",
                    actor_email=actor_email,
                )

    if interactive:
        if final_text:
            console.print(Panel(Text(final_text, style="white", overflow="fold"), title="[bold white]AGENT RESPONSE[/bold white]", border_style="white", box=box.ROUNDED, padding=(1, 3)))
        console.print(_build_summary_table(run_start_ts)[0])
        console.print(f"[dim]Full trace -> {TRACE_FILE}[/dim]\n")

    run_end_ts = datetime.now(timezone.utc).isoformat()
    metrics = compute_metrics(run_events)
    return {
        "run_start_ts": run_start_ts,
        "run_end_ts": run_end_ts,
        "model": GEMINI_MODEL,
        "prompt": user_message,
        "final_response": final_text,
        "metrics": metrics,
        "trace_logs": run_events,
        "console_trace": console_lines,
        "donor_markers": list(donor_markers_map.values()),
    }

def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    user_msg = input("\nDescribe the blood product need:\n> ").strip()
    if not user_msg:
        user_msg = "We urgently need B+ blood donors within 5 km."
    asyncio.run(run_loop(user_msg))

if __name__ == "__main__":
    main()