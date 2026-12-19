"""
KrishiHub Gemini Voice Assistant
==================================
True LLM-powered conversational AI using Google Gemini 1.5 Flash.

Capabilities:
- Understands natural language in Hindi, Punjabi, Bengali, English, Hinglish
- Maintains multi-turn conversation history with structured state
- Performs tool-calling to fetch real data (bookings, machines, farmer profile, etc.)
- Handles corrections: "I said 4 acres not 14", "Change the village"
- Handles context: "my machine", "yesterday's booking", "that field"
- Never fabricates data — if tool returns no data, says so honestly
- Greets farmer by real name from profile (never hardcoded)

Tool-calling:
  Every tool maps to a real API endpoint on the Node.js backend.
  The LLM decides which tools to call based on the conversation.
  Results are injected back as context before generating the next response.

Voice flow:
  POST /voice/chat  → {farmer_id, session_id, text, language, page, farmer_name}
                    → {reply_text, reply_language, actions[], state, session_id}
"""
from __future__ import annotations

import os
import json
import logging
import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

# ─── Gemini client ────────────────────────────────────────────────────────────
try:
    import google.generativeai as genai
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    if GEMINI_API_KEY:
        genai.configure(api_key=GEMINI_API_KEY)
        _model = genai.GenerativeModel(
            model_name="gemini-1.5-flash",
            generation_config={
                "temperature": 0.3,      # low temp = consistent, factual
                "top_p": 0.9,
                "max_output_tokens": 512,
            },
        )
        HAS_GEMINI = True
        logger.info("✅ Gemini 1.5 Flash initialised")
    else:
        HAS_GEMINI = False
        logger.warning("⚠️  GEMINI_API_KEY not set — using rule-based fallback")
except ImportError:
    HAS_GEMINI = False
    logger.warning("google-generativeai not installed — using rule-based fallback")

# ─── In-memory session store ──────────────────────────────────────────────────
# In production: replace with Redis or Supabase voice_conversations table
_sessions: Dict[str, Dict] = {}


def _get_or_create_session(session_id: str, farmer_id: str, language: str) -> Dict:
    if session_id not in _sessions:
        _sessions[session_id] = {
            "session_id": session_id,
            "farmer_id": farmer_id,
            "language": language,
            "history": [],          # [{role, parts}] — Gemini format
            "state": {
                "current_task": None,         # 'booking', 'complaint', 'tracking', etc.
                "booking_draft": {},          # collected booking fields
                "confirmed": False,
                "greeted": False,
                "last_booking_id": None,
                "pending_question": None,
            },
            "created_at": datetime.now(timezone.utc).isoformat(),
            "last_active": datetime.now(timezone.utc).isoformat(),
        }
    _sessions[session_id]["last_active"] = datetime.now(timezone.utc).isoformat()
    return _sessions[session_id]


# ─── System prompt ────────────────────────────────────────────────────────────

def _build_system_prompt(farmer_name: str, language: str, page: str,
                          tool_results: str = "") -> str:
    lang_instruction = {
        "hi": "Reply in Hindi (Devanagari script). Use simple agricultural language.",
        "pa": "Reply in Punjabi (Gurmukhi script). Use simple farming terms.",
        "bn": "Reply in Bengali (Bengali script). Use simple farming language.",
        "en": "Reply in clear, simple English.",
        "hi-IN": "Reply in Hindi. Use simple language.",
        "pa-IN": "Reply in Punjabi (Gurmukhi).",
        "bn-IN": "Reply in Bengali.",
        "en-IN": "Reply in simple English.",
    }.get(language, "Reply in the same language the farmer used.")

    tool_section = f"\n\nTOOL RESULTS:\n{tool_results}" if tool_results else ""

    return f"""You are KrishiHub's agricultural assistant helping farmer {farmer_name}.
You help with machine bookings, tracking, complaints, and Green Credits.

LANGUAGE: {lang_instruction}

RULES:
1. Use the farmer's REAL name ({farmer_name}) — never invent names.
2. NEVER make up machine availability, prices, booking status, or arrival times.
3. If you don't have real data, say "Let me check that for you" and use a tool.
4. Keep replies SHORT and conversational (2-3 sentences max for voice).
5. For bookings: collect machine type, field/location, date, acreage. Ask for missing info one at a time.
6. When farmer corrects something: "I said 4 not 14 acres" — update ONLY that field.
7. For unfamiliar names/villages: ask them to repeat or spell it.
8. Current page: {page}
9. Today's date: {datetime.now().strftime("%d %B %Y")}

AVAILABLE ACTIONS (respond with JSON action when needed):
- navigate: {{"action": "navigate", "page": "/farmer/bookings"}}
- fill_form: {{"action": "fill_form", "fields": {{"machine": "...", "acres": 5, ...}}}}
- submit_booking: {{"action": "submit_booking", "data": {{...}}}}
- show_complaint_form: {{"action": "show_complaint_form"}}
- show_booking: {{"action": "show_booking", "booking_id": "..."}}

{tool_section}

If you need real data, say exactly: TOOL_CALL: <tool_name> <json_params>
Example: TOOL_CALL: get_farmer_bookings {{"farmer_id": "{farmer_name}"}}"""


# ─── Tool definitions + execution ─────────────────────────────────────────────

API_BASE = os.getenv("API_URL", "http://localhost:3001")

TOOLS = {
    "get_farmer_bookings": {
        "desc": "Get farmer's recent bookings",
        "params": ["farmer_id"],
        "url": lambda p: f"{API_BASE}/api/v1/bookings?farmer_id={p.get('farmer_id', '')}&limit=5",
        "method": "GET",
    },
    "get_booking_details": {
        "desc": "Get details of a specific booking",
        "params": ["booking_id"],
        "url": lambda p: f"{API_BASE}/api/v1/bookings/{p.get('booking_id', '')}",
        "method": "GET",
    },
    "search_available_machines": {
        "desc": "Search available machines by type and location",
        "params": ["machine_type", "district"],
        "url": lambda p: f"{API_BASE}/api/v1/machines/available?type={p.get('machine_type','')}&district={p.get('district','')}",
        "method": "GET",
    },
    "get_machine_location": {
        "desc": "Get current location and status of a machine",
        "params": ["machine_id"],
        "url": lambda p: f"{API_BASE}/api/v1/machines/{p.get('machine_id', '')}",
        "method": "GET",
    },
    "get_green_credit_balance": {
        "desc": "Get farmer's Green Credit wallet balance",
        "params": ["farmer_id"],
        "url": lambda p: f"{API_BASE}/api/v1/gc/wallet/balance/{p.get('farmer_id', '')}",
        "method": "GET",
    },
    "get_farmer_complaints": {
        "desc": "Get farmer's complaint history",
        "params": ["farmer_id"],
        "url": lambda p: f"{API_BASE}/api/v1/complaints?farmer_id={p.get('farmer_id', '')}&limit=5",
        "method": "GET",
    },
    "get_available_rewards": {
        "desc": "Get available reward redemption options",
        "params": [],
        "url": lambda p: f"{API_BASE}/api/v1/gc/wallet/catalogue/rewards",
        "method": "GET",
    },
    "calculate_booking_price": {
        "desc": "Calculate price for a booking",
        "params": ["machine_id", "acres"],
        "url": lambda p: f"{API_BASE}/api/v1/gc/payments/calculate",
        "method": "POST",
        "body": lambda p: {"machine_id": p.get("machine_id"), "acres": p.get("acres", 1)},
    },
    "get_farmer_fields": {
        "desc": "Get farmer's registered fields",
        "params": ["farmer_id"],
        "url": lambda p: f"{API_BASE}/api/v1/farmers/{p.get('farmer_id', '')}/fields",
        "method": "GET",
    },
}


async def _call_tool(tool_name: str, params: Dict) -> str:
    """Execute a tool call against the Node.js API. Returns string summary."""
    if tool_name not in TOOLS:
        return f"Unknown tool: {tool_name}"

    tool = TOOLS[tool_name]
    url = tool["url"](params)
    method = tool.get("method", "GET")

    try:
        async with httpx.AsyncClient(timeout=8) as client:
            if method == "GET":
                r = await client.get(url)
            else:
                body = tool.get("body", lambda p: p)(params)
                r = await client.post(url, json=body)

            if r.status_code == 200:
                data = r.json()
                # Summarise to avoid massive context
                if isinstance(data, list):
                    return json.dumps(data[:3], ensure_ascii=False, default=str)
                return json.dumps(data, ensure_ascii=False, default=str)[:800]
            else:
                return f"API returned {r.status_code}: {r.text[:200]}"
    except Exception as e:
        return f"Tool call failed: {str(e)}"


def _parse_tool_calls(text: str) -> List[Dict]:
    """Extract TOOL_CALL lines from LLM response."""
    calls = []
    for line in text.split("\n"):
        line = line.strip()
        if line.startswith("TOOL_CALL:"):
            parts = line[len("TOOL_CALL:"):].strip().split(" ", 1)
            tool_name = parts[0]
            params = {}
            if len(parts) > 1:
                try:
                    params = json.loads(parts[1])
                except Exception:
                    pass
            calls.append({"tool": tool_name, "params": params})
    return calls


def _parse_actions(text: str) -> List[Dict]:
    """Extract JSON action objects from LLM response."""
    actions = []
    import re
    matches = re.findall(r'\{[^{}]*"action"[^{}]*\}', text)
    for m in matches:
        try:
            obj = json.loads(m)
            if "action" in obj:
                actions.append(obj)
        except Exception:
            pass
    return actions


def _clean_response(text: str) -> str:
    """Remove TOOL_CALL lines and raw JSON from spoken reply."""
    import re
    lines = [l for l in text.split("\n") if not l.strip().startswith("TOOL_CALL:")]
    text = "\n".join(lines)
    text = re.sub(r'\{[^{}]*"action"[^{}]*\}', '', text)
    return text.strip()


# ─── Fallback rule-based responses (when Gemini unavailable) ──────────────────

_FALLBACK_REPLIES = {
    "hi": {
        "greeting": "नमस्ते {name}! आज मैं आपकी क्या मदद कर सकता हूं?",
        "booking":  "मशीन बुकिंग के लिए कौन सी मशीन चाहिए?",
        "complaint":"शिकायत दर्ज करने के लिए फॉर्म खोल रहा हूं।",
        "default":  "मैं समझ नहीं पाया। कृपया फिर से बोलें।",
    },
    "pa": {
        "greeting": "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ {name}! ਅੱਜ ਮੈਂ ਤੁਹਾਡੀ ਕੀ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?",
        "booking":  "ਕਿਹੜੀ ਮਸ਼ੀਨ ਬੁੱਕ ਕਰਨੀ ਹੈ?",
        "complaint":"ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰਨ ਲਈ ਫਾਰਮ ਖੋਲ੍ਹ ਰਿਹਾ ਹਾਂ।",
        "default":  "ਮੈਨੂੰ ਸਮਝ ਨਹੀਂ ਆਇਆ। ਕਿਰਪਾ ਕਰਕੇ ਦੁਬਾਰਾ ਬੋਲੋ।",
    },
    "bn": {
        "greeting": "নমস্কার {name}! আজ আমি আপনাকে কীভাবে সাহায্য করতে পারি?",
        "booking":  "কোন মেশিন বুক করতে চান?",
        "complaint":"অভিযোগ দায়ের করার ফর্ম খুলছি।",
        "default":  "আমি বুঝতে পারিনি। আবার বলুন।",
    },
    "en": {
        "greeting": "Hello {name}! How can I help you today?",
        "booking":  "Which machine would you like to book?",
        "complaint":"Opening the complaint form for you.",
        "default":  "I didn't understand that. Could you say it again?",
    },
}


def _fallback_reply(text: str, farmer_name: str, language: str) -> str:
    lang = language.split("-")[0] if "-" in language else language
    replies = _FALLBACK_REPLIES.get(lang, _FALLBACK_REPLIES["en"])
    t = text.lower()
    if any(w in t for w in ["book", "बुक", "ਬੁੱਕ", "বুক", "machine", "मशीन", "ਮਸ਼ੀਨ", "মেশিন"]):
        key = "booking"
    elif any(w in t for w in ["complaint", "शिकायत", "ਸ਼ਿਕਾਇਤ", "অভিযোগ", "problem", "issue", "late", "extra"]):
        key = "complaint"
    elif any(w in t for w in ["hello", "hi", "नमस्ते", "ਸਤਿ", "নমস্কার", "help", "मदद"]):
        key = "greeting"
    else:
        key = "default"
    return replies[key].replace("{name}", farmer_name.split()[0] if farmer_name else "")


# ─── Main chat function ───────────────────────────────────────────────────────

async def chat(
    farmer_id: str,
    session_id: str,
    text: str,
    language: str = "hi-IN",
    page: str = "/farmer",
    farmer_name: str = "",
) -> Dict[str, Any]:
    """
    Main entry point. Returns:
    {
        reply_text:     str   — text to speak/display,
        reply_language: str   — language code for TTS,
        actions:        list  — UI actions [{action, ...}],
        state:          dict  — updated conversation state,
        session_id:     str,
        model_used:     str,
    }
    """
    session = _get_or_create_session(session_id, farmer_id, language)
    state = session["state"]
    actions = []

    # ── Handle greeting (once per session) ────────────────────────────────────
    is_greeting_request = not state["greeted"] and not text.strip()
    if is_greeting_request:
        state["greeted"] = True
        name_first = farmer_name.split()[0] if farmer_name else ""
        lang = language.split("-")[0]
        greetings = {
            "hi": f"नमस्ते {name_first}! KrishiHub में आपका स्वागत है। क्या आज आप कोई मशीन बुक करना चाहते हैं?",
            "pa": f"ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ {name_first}! KrishiHub ਵਿੱਚ ਜੀ ਆਇਆਂ ਨੂੰ। ਕੀ ਅੱਜ ਤੁਸੀਂ ਕੋਈ ਮਸ਼ੀਨ ਬੁੱਕ ਕਰਨਾ ਚਾਹੁੰਦੇ ਹੋ?",
            "bn": f"নমস্কার {name_first}! KrishiHub-এ আপনাকে স্বাগতম। আজ কি কোনো মেশিন বুক করতে চান?",
            "en": f"Hello {name_first}! Welcome to KrishiHub. Would you like to book a machine today?",
        }
        reply = greetings.get(lang, greetings["en"])
        return {
            "reply_text": reply,
            "reply_language": language,
            "actions": [],
            "state": state,
            "session_id": session_id,
            "model_used": "greeting",
        }

    if not HAS_GEMINI:
        # Rule-based fallback
        reply = _fallback_reply(text, farmer_name, language)
        # Basic action detection
        t = text.lower()
        if any(w in t for w in ["my bookings", "बुकिंग", "ਬੁਕਿੰਗ", "আমার বুকিং"]):
            actions.append({"action": "navigate", "page": "/farmer/bookings"})
        if any(w in t for w in ["complaint", "शिकायत", "ਸ਼ਿਕਾਇਤ", "অভিযোগ"]):
            actions.append({"action": "show_complaint_form"})
        return {
            "reply_text": reply,
            "reply_language": language,
            "actions": actions,
            "state": state,
            "session_id": session_id,
            "model_used": "rule_based_fallback",
        }

    # ── Gemini conversation ───────────────────────────────────────────────────
    try:
        # Build conversation history for Gemini
        history = session["history"]

        # First pass: check if LLM wants to call tools
        system_prompt = _build_system_prompt(farmer_name or "Farmer", language, page)
        chat_obj = _model.start_chat(history=history)

        # Inject system as first user turn if history is empty
        if not history:
            full_input = f"{system_prompt}\n\nFarmer says: {text}"
        else:
            full_input = f"Farmer says: {text}"

        response1 = chat_obj.send_message(full_input)
        raw_reply = response1.text

        # Execute any tool calls
        tool_calls = _parse_tool_calls(raw_reply)
        tool_results_text = ""
        if tool_calls:
            results = []
            for tc in tool_calls[:3]:  # max 3 tool calls per turn
                result = await _call_tool(tc["tool"], tc["params"])
                results.append(f"[{tc['tool']}]: {result}")
            tool_results_text = "\n".join(results)

            # Second pass: regenerate with tool results
            system_with_tools = _build_system_prompt(
                farmer_name or "Farmer", language, page, tool_results_text
            )
            chat_obj2 = _model.start_chat(history=history)
            if not history:
                full_input2 = f"{system_with_tools}\n\nFarmer says: {text}"
            else:
                full_input2 = f"Tool results available:\n{tool_results_text}\n\nNow respond to: {text}"
            response2 = chat_obj2.send_message(full_input2)
            raw_reply = response2.text

        # Extract UI actions
        actions = _parse_actions(raw_reply)

        # Clean reply for TTS
        reply_text = _clean_response(raw_reply)

        # Update session history (keep last 10 turns to control context size)
        session["history"].append({"role": "user", "parts": [text]})
        session["history"].append({"role": "model", "parts": [reply_text]})
        if len(session["history"]) > 20:
            session["history"] = session["history"][-20:]

        # Update state from booking draft if present
        for action in actions:
            if action.get("action") == "fill_form":
                state["booking_draft"].update(action.get("fields", {}))
                state["current_task"] = "booking"
            if action.get("action") == "submit_booking":
                state["current_task"] = "booking_confirm"
            if action.get("action") == "show_complaint_form":
                state["current_task"] = "complaint"

        return {
            "reply_text": reply_text,
            "reply_language": language,
            "actions": actions,
            "state": state,
            "session_id": session_id,
            "model_used": "gemini-1.5-flash",
            "tool_calls_made": len(tool_calls),
        }

    except Exception as e:
        logger.error(f"Gemini error: {e}")
        reply = _fallback_reply(text, farmer_name, language)
        return {
            "reply_text": reply,
            "reply_language": language,
            "actions": [],
            "state": state,
            "session_id": session_id,
            "model_used": "fallback_after_error",
            "error": str(e),
        }


def reset_session(session_id: str) -> bool:
    if session_id in _sessions:
        del _sessions[session_id]
        return True
    return False


def get_session_state(session_id: str) -> Optional[Dict]:
    return _sessions.get(session_id)
