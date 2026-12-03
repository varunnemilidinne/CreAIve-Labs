# One image, four roles (selected by command):
#   creaive-chat-api   uvicorn creaive_chat.app:app
#   creaive-worker     python -m creaive_chat.monitor
#   temporal-worker    python -m creaive_chat.worker
#   evaluation-worker  python -m evals.run --gate --record
# Build from the repo root:  docker build -f services/chat/Dockerfile -t creaive-chat .
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app:/app/services/chat
WORKDIR /app
COPY services/chat/requirements.txt services/chat/requirements.txt
RUN pip install -r services/chat/requirements.txt
COPY backend/app backend/app
COPY services/chat/creaive_chat services/chat/creaive_chat
COPY services/chat/evals services/chat/evals
RUN useradd --uid 10001 --create-home app && chown -R app /app
USER 10001
ARG GIT_SHA=local
ENV GIT_SHA=${GIT_SHA}
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=2).status==200 else 1)" || exit 1
CMD ["uvicorn", "creaive_chat.app:app", "--host", "0.0.0.0", "--port", "8080", "--proxy-headers", "--no-server-header"]
