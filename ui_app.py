import streamlit as st
import subprocess
import json
import sys
import os

st.set_page_config(page_title="Lifeline AI | Dashboard", layout="wide", page_icon="🩸")

# Modern SaaS CSS
st.markdown("""
<style>
    .stApp { background-color: #0b0f19; }
    .header-box {
        background: linear-gradient(135deg, #d32f2f 0%, #9c27b0 100%);
        padding: 30px; border-radius: 15px; color: white; margin-bottom: 30px;
        box-shadow: 0 10px 20px rgba(0,0,0,0.3);
    }
    .header-box h1 { margin: 0; font-size: 3rem; font-weight: 800; }
    .header-box p { margin: 5px 0 0 0; font-size: 1.2rem; opacity: 0.9; }
    .stButton>button {
        background: linear-gradient(90deg, #d32f2f 0%, #f44336 100%);
        color: white; border: none; padding: 12px 24px; border-radius: 8px;
        font-weight: bold; font-size: 1.1rem; transition: 0.3s;
    }
    .stButton>button:hover { transform: translateY(-2px); box-shadow: 0 5px 15px rgba(211, 47, 47, 0.4); }
    
    /* THE CUSTOM LOG BOXES YOU WANTED */
    .log-box { 
        background-color: #1a1f2e; padding: 12px; border-radius: 6px; 
        margin-bottom: 10px; border-left: 5px solid #1976d2; color: #e0e0e0; font-family: monospace;
    }
    .error-box { 
        background-color: #2e1a1a; padding: 12px; border-radius: 6px; 
        margin-bottom: 10px; border-left: 5px solid #d32f2f; color: #ffcccc; font-family: monospace;
    }
</style>
""", unsafe_allow_html=True)

st.markdown('''
<div class="header-box">
    <h1>🩸 Lifeline AI Platform</h1>
    <p>Consent-Aware Donor Activation via Model Context Protocol (MCP)</p>
</div>
''', unsafe_allow_html=True)

with st.container():
    col1, col2, col3 = st.columns([2, 2, 1.5])
    with col1:
        blood = st.text_input("Patient Blood Type", placeholder="e.g., B+, O-, A+")
    with col2:
        product = st.text_input("Required Product", placeholder="e.g., plasma, platelets")
    with col3:
        st.write("<br>", unsafe_allow_html=True)
        run_btn = st.button("🚀 Run Agentic Workflow", use_container_width=True)

if run_btn:
    if not blood or not product:
        prompt = "I need blood."
    else:
        prompt = f"I need {product} for a {blood} patient."
        
    with st.status("Initiating Agentic Workflow...", expanded=True) as status:
        st.write(f"📡 Sending Request: *'{prompt}'*")
        
        result = subprocess.run(
            [sys.executable, "-m", "host.loop"], 
            input=prompt + "\n", text=True, capture_output=True, encoding="utf-8", errors="replace", cwd=r"E:\Lifeline_agent"
        )
        
        if blood and product:
            st.write("🤖 Bridging Legacy System via Playwright...")
            pw_result = subprocess.run(
                [sys.executable, "playwright_bot.py", blood, product], 
                text=True, capture_output=True, encoding="utf-8", errors="replace", cwd=r"E:\Lifeline_agent"
            )
            if pw_result.returncode == 0:
                st.success("✅ Playwright successfully filled the Legacy Portal!")
            else:
                st.error(f"Playwright Error: {pw_result.stderr}")
        
        status.update(label="Workflow Complete!", state="complete", expanded=False)

    # --- DASHBOARD METRICS ---
    screened, eligible, contacted, blocked = 0, 0, 0, 0
    parsed_logs = []
    final_agent_text = "No final response generated."
    
    try:
        with open(r"E:\Lifeline_agent\traces\agent_trace.jsonl", "r", encoding="utf-8") as f:
            logs = f.read().strip().split("\n")[-15:]
            for log in logs:
                if log.strip():
                    parsed = json.loads(log)     
                    parsed_logs.append(parsed)
                    
                    if parsed.get("type") == "tool_call":
                        if parsed.get("tool") == "check_eligibility":
                            screened += 1
                            if parsed.get("verdict") == "ELIGIBLE":
                                eligible += 1
                        elif parsed.get("tool") == "make_outreach_call" and parsed.get("status") == "connected":
                            contacted += 1
                    elif parsed.get("type") == "guardrail_block":
                        blocked += 1
                    elif parsed.get("type") == "final_response":
                        final_agent_text = parsed.get("text", "")
    except Exception:
        pass

    st.write("---")
    st.subheader("System Metrics")
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Donors Screened", screened)
    m2.metric("Clinically Eligible", eligible)
    m3.metric("Successfully Contacted", contacted)
    m4.metric("Consent Blocks", blocked, delta="- Restricted", delta_color="inverse")

    st.write("---")
    
    # --- TABS ---
    tab1, tab2 = st.tabs(["🧠 Agent Execution Summary", "📊 Real-time MCP Audit Logs"])
    
    with tab1:
        # THIS REPLACES THE UGLY TERMINAL OUTPUT WITH CLEAN MARKDOWN
        st.markdown("### AI Agent Final Reasoning Summary")
        st.info(final_agent_text)
            
    with tab2:
        if parsed_logs:
            for parsed in reversed(parsed_logs): 
                if parsed.get("type") == "guardrail_block":
                    st.markdown(f'<div class="error-box">🚨 <b>GUARDRAIL BLOCK:</b> Consent Violation</div>', unsafe_allow_html=True)
                elif parsed.get("type") == "tool_call":
                    tool = parsed.get("tool")
                    
                    if tool == "check_eligibility":
                        status_val = parsed.get("verdict", "UNKNOWN")
                    else:
                        status_val = parsed.get("status", "UNKNOWN")
                        
                    st.markdown(f'<div class="log-box">🛠️ <b>Tool:</b> {tool} | <b>Status:</b> {status_val}</div>', unsafe_allow_html=True)
        else:
            st.info("No logs found for this run.")