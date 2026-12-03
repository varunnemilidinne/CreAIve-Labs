#!/usr/bin/env bash
# Deploy the chat stack to Docker Desktop's Kubernetes. Needs: Kubernetes enabled in Docker Desktop, .env.chat at repo root.
set -euo pipefail
cd "$(dirname "$0")/../../../.."
kubectl config use-context docker-desktop >/dev/null
# a unique tag per build: the cluster caches images by tag, so reusing ":local" would keep running old code
tag="local-$(git rev-parse --short HEAD)-$(date +%s)"
docker build -q -f services/chat/Dockerfile --build-arg GIT_SHA="$(git rev-parse HEAD)" -t "creaive-chat:$tag" -t creaive-chat:local . >/dev/null
kubectl apply -f services/chat/k8s/base/namespace.yaml >/dev/null
envf=$(mktemp); trap 'rm -f "$envf"' EXIT
# kubectl keeps quotes that docker compose strips: remove surrounding quotes from values
grep -vE '^(REDIS_URL|TEMPORAL_ADDRESS)=' .env.chat | sed -E 's/^([A-Za-z_][A-Za-z0-9_]*)="(.*)"$/\1=\2/' > "$envf"
printf 'REDIS_URL=redis://redis:6379/0\nTEMPORAL_ADDRESS=temporal:7233\n' >> "$envf"
kubectl -n creaive-chat create secret generic chat-secrets --from-env-file="$envf" \
  --dry-run=client -o yaml | kubectl apply -f - >/dev/null
# metrics-server, so the HorizontalPodAutoscaler can read CPU (kind clusters ship without it)
if ! kubectl -n kube-system get deploy metrics-server >/dev/null 2>&1; then
  kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml >/dev/null
  kubectl -n kube-system patch deploy metrics-server --type=json \
    -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]' >/dev/null
fi
kubectl apply -k services/chat/k8s/local
for d in chat-api temporal-worker chat-worker; do kubectl -n creaive-chat set image "deploy/$d" "*=creaive-chat:$tag" >/dev/null; done
kubectl -n creaive-chat set image cronjob/evaluation-worker "*=creaive-chat:$tag" >/dev/null
kubectl -n creaive-chat rollout status deploy/redis deploy/temporal --timeout=180s
kubectl -n creaive-chat rollout status deploy/chat-api deploy/temporal-worker deploy/chat-worker --timeout=300s
kubectl -n creaive-chat get pods
echo "API: kubectl -n creaive-chat port-forward svc/chat-api 8081:80   then   curl localhost:8081/healthz"
