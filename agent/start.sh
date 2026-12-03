#!/bin/bash
# CreativeLabs AI Agent — startup script
# Usage:
#   ./start.sh test       — run all tests (agent tests auto-included if OPENAI_API_KEY is set)
#   ./start.sh 10agents   — run all 10 specialized agents (step-by-step click simulation)
#   ./start.sh 10agents 3 — run only agent #3 (auto repair)
#   ./start.sh agent      — run GPT-4o conversation tests (requires OPENAI_API_KEY)
#   ./start.sh serve      — start the FastAPI server

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# Activate venv
if [ ! -d ".venv" ]; then
  echo "Creating venv with Python 3.11..."
  python3.11 -m venv .venv
  source .venv/bin/activate
  pip install -q --upgrade pip
  pip install -q -r requirements.txt
else
  source .venv/bin/activate
fi

# Load .env if present
if [ -f ".env" ]; then
  export $(grep -v '^#' .env | xargs)
fi

CMD="${1:-test}"

case "$CMD" in
  test)
    echo "=========================================="
    echo " CreativeLabs AI — Test Suite"
    echo "=========================================="
    echo ""

    echo "Running tool tests (no API key needed)..."
    FAKE_MODE=true python -m pytest app/tests/test_tools.py -v
    echo ""

    if [ -n "$OPENAI_API_KEY" ]; then
      echo "OPENAI_API_KEY detected — running agent flow tests too..."
      FAKE_MODE=true python -m pytest app/tests/test_agent_flows.py -v -s
      echo ""
    else
      echo "Tip: export OPENAI_API_KEY=sk-... to also run agent flow tests."
      echo ""
    fi

    echo "Running full accuracy report..."
    FAKE_MODE=true python -m app.tests.run_tests
    ;;

  agent)
    if [ -z "$OPENAI_API_KEY" ]; then
      echo "ERROR: OPENAI_API_KEY not set. Add it to agent/.env or run:"
      echo "  export OPENAI_API_KEY=sk-..."
      exit 1
    fi
    echo "Running agent flow tests (GPT-4o)..."
    FAKE_MODE=true python -m pytest app/tests/test_agent_flows.py -v -s
    echo ""
    echo "Running full accuracy report..."
    FAKE_MODE=true python -m app.tests.run_tests
    ;;

  10agents)
    AGENT_NUM="${2:-}"
    if [ -n "$AGENT_NUM" ]; then
      echo "Running Agent #${AGENT_NUM} only..."
      FAKE_MODE=true python -m app.agents.orchestrator "$AGENT_NUM"
    else
      echo "=========================================="
      echo " 10-Agent Step-by-Step Test Suite"
      echo "=========================================="
      FAKE_MODE=true python -m app.agents.orchestrator
    fi
    ;;

  serve)
    echo "Starting CreativeLabs AI server at http://localhost:8000"
    echo "Docs: http://localhost:8000/docs"
    FAKE_MODE="${FAKE_MODE:-true}" uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
    ;;

  *)
    echo "Usage: ./start.sh [test|10agents|10agents N|agent|serve]"
    echo ""
    echo "  test          — tool tests + GPT-4o agent tests if OPENAI_API_KEY set"
    echo "  10agents      — run all 10 agents step-by-step (no API key needed)"
    echo "  10agents N    — run only agent #N (1=dashboard 2=gym 3=auto 4=grooming"
    echo "                   5=spa 6=clinic 7=photography 8=landscaping 9=foodtruck 10=restaurant)"
    echo "  agent         — GPT-4o conversation tests (requires OPENAI_API_KEY)"
    echo "  serve         — FastAPI server at localhost:8000"
    ;;
esac
