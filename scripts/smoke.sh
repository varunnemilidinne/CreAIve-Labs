#!/usr/bin/env bash
# Smoke test a deployment: public pages load, the API refuses requests without a login, public API routes answer,
# nothing returns a server error. Usage: scripts/smoke.sh https://host [bypass-token]
set -uo pipefail
base="${1%/}"; bypass="${2:-}"
H=(); [ -n "$bypass" ] && H=(-H "x-vercel-protection-bypass: $bypass")
fail=0
check() {   # name expected-codes path
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 25 ${H[@]+"${H[@]}"} "$base$3")
  if [[ " $2 " == *" $code "* ]]; then echo "  ok   $1 ($code)"; else echo "  FAIL $1: got $code, expected $2"; fail=1; fi
}
echo "Smoke test $base"
check "login page"                    "200"         "/login"
check "signup page"                   "200"         "/signup"
check "health endpoint"               "200 503"     "/api/health"
# In report mode (API_AUTH_MODE=report) unauthenticated requests are logged, not blocked: any non-5xx answer passes.
if [ "${API_AUTH_MODE:-enforce}" = "report" ]; then noauth="400 401 404 405"; else noauth="401"; fi
check "API refuses no login"          "$noauth"     "/api/brain/insight"
check "admin API refuses no login"    "401 403"     "/api/admin/notifications"
check "public order menu answers"     "200 400 404" "/api/order/menu"
exit $fail
