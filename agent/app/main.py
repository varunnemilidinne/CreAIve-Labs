"""
CreativeLabs AI Front Desk — FastAPI server
Endpoints:
  GET  /           — health check + mode info
  POST /chat       — send a message to the agent
  GET  /state      — view in-memory fake data (fake mode only)
  GET  /sessions   — list active sessions
  DELETE /session/{id} — clear a conversation session
"""

from __future__ import annotations

import os
from uuid import uuid4
from typing import Optional, Dict, List

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()

from .agent import chat
from .tools.api_client import get_all_fake_state, FAKE_MODE

app = FastAPI(
    title="CreativeLabs AI Front Desk",
    description="AI agent for gyms, auto shops, spas, clinics, and more.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store (replace with Redis in production)
SESSIONS: Dict[str, List] = {}


#  Models 

class ChatRequest(BaseModel):
    session_id: Optional[str] = None
    message: str

class ChatResponse(BaseModel):
    session_id: str
    reply: str
    turn: int


#  Routes 

@app.get("/")
def health():
    return {
        "status": "ok",
        "service": "CreativeLabs AI Front Desk",
        "fake_mode": FAKE_MODE,
        "app_url": os.getenv("CL_APP_URL", "not set"),
        "model": os.getenv("AGENT_MODEL", "gpt-4o"),
    }

@app.post("/chat", response_model=ChatResponse)
async def chat_endpoint(req: ChatRequest):
    session_id = req.session_id or str(uuid4())
    history = SESSIONS.get(session_id)

    try:
        result = await chat(req.message, history)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    SESSIONS[session_id] = result["history"]
    turn = len([m for m in result["history"] if m.get("role") == "user"])

    return ChatResponse(
        session_id=session_id,
        reply=result["reply"],
        turn=turn,
    )

@app.get("/state")
def get_state():
    if not FAKE_MODE:
        return {"error": "state endpoint only available in FAKE_MODE=true"}
    return get_all_fake_state()

@app.get("/sessions")
def list_sessions():
    return {
        "count": len(SESSIONS),
        "sessions": [
            {
                "id": sid,
                "turns": len([m for m in hist if m.get("role") == "user"]),
            }
            for sid, hist in SESSIONS.items()
        ],
    }

@app.delete("/session/{session_id}")
def clear_session(session_id: str):
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
    del SESSIONS[session_id]
    return {"cleared": session_id}
