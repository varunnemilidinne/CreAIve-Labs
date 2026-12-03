"""
Ops metrics collector — Vercel Python serverless function.
Endpoint: GET /api/ops_metrics

Collects the production-health measurements shown on /dashboard/ops.
Every collector runs in parallel (ThreadPoolExecutor), uses only the Python
standard library, and fails soft: one broken source never hides the rest.

Auth:
  - Authorization: Bearer <CRON_SECRET>      (Vercel cron; also stores a snapshot)
  - Authorization: Bearer <Supabase JWT>     (signed-in admin; ?store=1 to store)

Sources:
  Supabase REST + Auth admin API (counts, activity, AI runs, DB latency)
  Synthetic HTTP probes of the live site and app (availability, latency)
  Anonymous-key probes (tenant isolation / data exposure)
  Google PageSpeed Insights (Core Web Vitals; lab + field when available)
  Vercel API, only if VERCEL_TOKEN is set (deployment frequency and failures)
"""

from http.server import BaseHTTPRequestHandler
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse, parse_qs, quote
import json
import re
import os
import statistics
import time
import urllib.error
import urllib.request


def env(name: str) -> str:
    # `vercel env pull` can leave a literal "\n" on the end of values.
    return (os.environ.get(name) or "").replace("\\n", "").strip()


SUPABASE_URL = env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY")
ANON_KEY = env("NEXT_PUBLIC_SUPABASE_ANON_KEY")
CRON_SECRET = env("CRON_SECRET")
VERCEL_TOKEN = env("VERCEL_TOKEN")
PAGESPEED_KEY = env("PAGESPEED_API_KEY")
TWILIO_SID = env("TWILIO_ACCOUNT_SID")
TWILIO_TOKEN = env("TWILIO_AUTH_TOKEN")
TWILIO_FROM = env("TWILIO_PHONE_NUMBER")
ALERT_TO = env("OWNER_ALERT_PHONE")
VERCEL_TEAM = env("VERCEL_TEAM_ID") or "team_i0pHzDZD8xqRcd8TPvFy0TiF"
VERCEL_PROJECTS = {"website": "prj_gATMYrpoTA4Kp4OFm8y02hL7Tq7Y", "app": "prj_nosMipWv47sfzuq2gszeaPZnHJqc"}
ADMIN_ROLES = {"admin", "superadmin", "owner"}
ADMIN_EMAILS = {"hello@creaivelabs.com", "admin@example.com"}

SITE = "https://creaivelabs.com"
APP = "https://app.creaivelabs.com"
PROBE_TARGETS = [
    ("Company site", SITE + "/"),
    ("Company site (www)", "https://www.creaivelabs.com/"),
    ("App home", APP + "/"),
    ("App signup", APP + "/signup"),
    ("App login", APP + "/login"),
    ("API health", APP + "/api/health"),
]
PROBE_SAMPLES = 5
BURST = 20                # concurrent requests for the concurrency check
TIMEOUT = 10              # seconds per probe request
ACTIVITY_TABLES = ["tenants", "calls", "orders", "leads", "pipeline_runs", "business_build_queue", "profiles"]
EXPOSURE_TABLES = ["tenants", "profiles", "calls", "orders", "leads", "pipeline_runs", "business_build_queue"]
ADMIN_ROUTES = ["/api/admin/builds", "/api/admin/tenants", "/api/admin/pending"]


# ─── helpers ──────────────────────────────────────────────────────────────

def http(url, headers=None, method="GET", body=None, timeout=TIMEOUT):
    """Returns (status, headers, body_bytes, seconds). Never raises."""
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if data is not None:
        req.add_header("Content-Type", "application/json")
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read(), time.perf_counter() - t0
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read() if e.fp else b"", time.perf_counter() - t0
    except Exception as e:  # timeout, DNS, TLS, reset
        return 0, {}, str(e).encode(), time.perf_counter() - t0


def sb(path, key=None, count=False, method="GET", body=None, extra=None):
    key = key or SERVICE_KEY
    h = {"apikey": key, "Authorization": "Bearer " + key}
    if count:
        h["Prefer"] = "count=exact"
        h["Range"] = "0-0"
    if extra:
        h.update(extra)
    return http(f"{SUPABASE_URL}/rest/v1/{path}", h, method=method, body=body, timeout=15)


def sb_count(table, filt=""):
    status, headers, _, _ = sb(f"{table}?select=*{filt}", count=True)
    if status not in (200, 206):
        return None
    cr = {k.lower(): v for k, v in headers.items()}.get("content-range", "")
    try:
        return int(cr.split("/")[-1])
    except ValueError:
        return None


def sb_rows(path):
    status, _, body, _ = sb(path)
    if status != 200:
        return None
    try:
        return json.loads(body)
    except ValueError:
        return None


def pct(values, p):
    if not values:
        return None
    s = sorted(values)
    k = max(0, min(len(s) - 1, int(round(p / 100 * (len(s) - 1)))))
    return s[k]


def ms(sec):
    return None if sec is None else round(sec * 1000)


def iso_ago(**kw):
    return (datetime.now(timezone.utc) - timedelta(**kw)).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_ts(v):
    if not v:
        return None
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None


def item(label, value=None, unit="", status="off", target="", note=""):
    """status: ok | warn | bad | off (not measured yet)"""
    return {"label": label, "value": value, "unit": unit, "status": status, "target": target, "note": note}


def off(label, how, target=""):
    return item(label, None, "", "off", target, how)


def grade(value, good, warn, higher_is_better=False):
    if value is None:
        return "off"
    if higher_is_better:
        return "ok" if value >= good else "warn" if value >= warn else "bad"
    return "ok" if value <= good else "warn" if value <= warn else "bad"


# ─── collectors (each returns a dict of raw results) ──────────────────────

def collect_product():
    out = {}
    out["tenants_total"] = sb_count("tenants")
    out["tenants_active"] = sb_count("tenants", "&status=eq.active")
    out["tenants_pending"] = sb_count("tenants", "&status=eq.pending")
    out["signups_1d"] = sb_count("tenants", "&created_at=gte." + iso_ago(days=1))
    out["signups_7d"] = sb_count("tenants", "&created_at=gte." + iso_ago(days=7))
    out["signups_30d"] = sb_count("tenants", "&created_at=gte." + iso_ago(days=30))
    out["customers_supported"] = sb_count("calls")
    # Auth users: total, DAU, MAU from last_sign_in_at
    users, page = [], 1
    while page <= 20:
        status, _, body, _ = http(
            f"{SUPABASE_URL}/auth/v1/admin/users?page={page}&per_page=1000",
            {"apikey": SERVICE_KEY, "Authorization": "Bearer " + SERVICE_KEY}, timeout=15)
        if status != 200:
            break
        batch = json.loads(body).get("users", [])
        users.extend(batch)
        if len(batch) < 1000:
            break
        page += 1
    if users:
        now = datetime.now(timezone.utc)
        seen = [parse_ts(u.get("last_sign_in_at")) for u in users]
        out["users_total"] = len(users)
        out["dau"] = sum(1 for s in seen if s and now - s <= timedelta(days=1))
        out["mau"] = sum(1 for s in seen if s and now - s <= timedelta(days=30))
    return out


def collect_data():
    out = {"records_24h": {}, "freshness_min": {}}
    since = iso_ago(days=1)
    for t in ACTIVITY_TABLES:
        out["records_24h"][t] = sb_count(t, "&created_at=gte." + since)
    for t in ["calls", "orders", "tenants", "pipeline_runs"]:
        rows = sb_rows(f"{t}?select=created_at&order=created_at.desc&limit=1")
        ts = parse_ts(rows[0]["created_at"]) if rows else None
        out["freshness_min"][t] = None if ts is None else round((datetime.now(timezone.utc) - ts).total_seconds() / 60)
    q = sb_rows("business_build_queue?select=status") or []
    done = sum(1 for r in q if str(r.get("status", "")).lower() == "complete")
    failed = sum(1 for r in q if str(r.get("status", "")).lower() == "failed")
    stuck = sum(1 for r in q if str(r.get("status", "")).lower() in ("deploying", "building", "researching"))
    out["build_queue"] = {"complete": done, "failed": failed, "in_progress": stuck}
    out["pipeline_success"] = round(100 * done / (done + failed), 1) if done + failed else None
    return out


def collect_ai():
    rows = sb_rows("pipeline_runs?select=status,created_at,completed_at,total_cost_usd,total_input_tokens,total_output_tokens,error_message&order=created_at.desc&limit=500") or []
    done = [r for r in rows if r.get("status") == "done"]
    err = [r for r in rows if r.get("status") == "error"]
    finished = done + err
    costs = [float(r["total_cost_usd"]) for r in finished if r.get("total_cost_usd") is not None]
    tokens = [(r.get("total_input_tokens") or 0) + (r.get("total_output_tokens") or 0) for r in finished]
    durations = []
    for r in done:
        a, b = parse_ts(r.get("created_at")), parse_ts(r.get("completed_at"))
        if a and b:
            durations.append((b - a).total_seconds())
    return {
        "runs": len(rows),
        "success_rate": round(100 * len(done) / len(finished), 1) if finished else None,
        "cost_per_run": round(statistics.mean(costs), 4) if costs else None,
        "tokens_per_run": round(statistics.mean(tokens)) if tokens else None,
        "duration_p95_s": round(pct(durations, 95)) if durations else None,
        "running": sum(1 for r in rows if r.get("status") == "running"),
        # Share of finished runs whose model output parsed (no JSON / parse failure).
        "structured_validity": round(100 * (1 - sum(1 for r in err if any(k in (r.get("error_message") or "").lower()
                                                   for k in ("json", "parse", "unexpected token", "schema"))) / len(finished)), 1) if finished else None,
    }


def collect_probes():
    jobs = [(name, url) for name, url in PROBE_TARGETS for _ in range(PROBE_SAMPLES)]
    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(lambda j: (j[0], j[1], http(j[1])), jobs))
    per, health_body = {}, None
    for name, url, (status, headers, body, secs) in results:
        # /api/health answers 503 "degraded" when a data check fails; the
        # service is still up, so count it as reachable and report the checks.
        degraded = status == 503 and b'"degraded"' in body
        if name == "API health" and (status == 200 or degraded):
            health_body = body
        p = per.setdefault(name, {"url": url, "lat": [], "ok": 0, "err": 0, "timeout": 0, "n": 0, "codes": {}})
        p["n"] += 1
        p["codes"][str(status)] = p["codes"].get(str(status), 0) + 1
        if status == 0:
            p["timeout" if secs >= TIMEOUT - 0.5 else "err"] += 1
        elif status >= 400 and not degraded:
            p["err"] += 1
        else:
            p["ok"] += 1
            p["lat"].append(secs)
    for p in per.values():
        lat = p.pop("lat")
        p["p50_ms"], p["p95_ms"], p["p99_ms"] = ms(pct(lat, 50)), ms(pct(lat, 95)), ms(pct(lat, 99))
        p["availability"] = round(100 * p["ok"] / p["n"], 1)
    # Concurrency burst against the API health route
    health = APP + "/api/health"
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=BURST) as pool:
        burst = list(pool.map(lambda _: http(health), range(BURST)))
    wall = time.perf_counter() - t0
    good = [r for r in burst if 200 <= r[0] < 400 or (r[0] == 503 and b'"degraded"' in r[2])]
    health_checks = None
    if health_body:
        try:
            checks = json.loads(health_body).get("checks", [])
            health_checks = {"passing": sum(1 for c in checks if c.get("ok")), "total": len(checks),
                             "failing": [c.get("name") for c in checks if not c.get("ok")]}
        except ValueError:
            pass
    # Security headers on the live site
    status, headers, _, _ = http(SITE + "/")
    h = {k.lower() for k in headers}
    sec_headers = {k: (k in h) for k in ["strict-transport-security", "x-content-type-options", "x-frame-options", "content-security-policy", "referrer-policy"]}
    return {
        "targets": per,
        "burst": {"n": BURST, "success": len(good), "p95_ms": ms(pct([r[3] for r in good], 95)), "rps": round(BURST / wall, 1) if wall else None},
        "security_headers": sec_headers,
        "health_checks": health_checks,
    }


def collect_db():
    lat = []
    for _ in range(8):
        status, _, _, secs = sb("tenants?select=id&limit=1")
        if status == 200:
            lat.append(secs)
    return {"p50_ms": ms(pct(lat, 50)), "p95_ms": ms(pct(lat, 95)), "p99_ms": ms(pct(lat, 99)), "samples": len(lat)}


def collect_security():
    exposed, checked = [], 0
    if ANON_KEY:
        for t in EXPOSURE_TABLES:
            status, _, body, _ = sb(f"{t}?select=*&limit=1", key=ANON_KEY)
            checked += 1
            try:
                if status == 200 and json.loads(body):
                    exposed.append(t)
            except ValueError:
                pass
    passed, results = 0, {}
    for route in ADMIN_ROUTES:
        status, _, _, _ = http(APP + route)
        results[route] = status
        if status in (401, 403):
            passed += 1
    return {
        "stripe_webhook_secret_set": bool(os.environ.get("STRIPE_WEBHOOK_SECRET", "").replace("\\n", "").strip()),
        "oauth_state_secret_set": bool((os.environ.get("OAUTH_STATE_SECRET") or os.environ.get("CRON_SECRET") or "").strip()),
        "anon_tables_checked": checked,
        "anon_exposed_tables": exposed,
        "admin_routes": results,
        "auth_pass_rate": round(100 * passed / len(ADMIN_ROUTES), 1),
    }


def collect_vitals():
    url = ("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=" + quote(SITE + "/", safe="")
           + "&strategy=mobile&category=performance" + ("&key=" + PAGESPEED_KEY if PAGESPEED_KEY else ""))
    status, _, body, _ = http(url, timeout=50)
    if status != 200:
        hint = " (rate limited: add a PAGESPEED_API_KEY environment variable)" if status == 429 and not PAGESPEED_KEY else ""
        return {"error": f"PageSpeed Insights returned {status}{hint}"}
    d = json.loads(body)
    audits = d.get("lighthouseResult", {}).get("audits", {})
    field = d.get("loadingExperience", {}).get("metrics", {})
    fv = lambda k: (field.get(k) or {}).get("percentile")
    return {
        "score": round(100 * (d.get("lighthouseResult", {}).get("categories", {}).get("performance", {}).get("score") or 0)),
        "lab_lcp_ms": round(audits.get("largest-contentful-paint", {}).get("numericValue", 0)) or None,
        "lab_cls": round(audits.get("cumulative-layout-shift", {}).get("numericValue", 0), 3),
        "lab_tbt_ms": round(audits.get("total-blocking-time", {}).get("numericValue", 0)),
        "field_lcp_ms": fv("LARGEST_CONTENTFUL_PAINT_MS"),
        "field_inp_ms": fv("INTERACTION_TO_NEXT_PAINT"),
        "field_cls": (fv("CUMULATIVE_LAYOUT_SHIFT_SCORE") or 0) / 100 if fv("CUMULATIVE_LAYOUT_SHIFT_SCORE") is not None else None,
    }


def collect_deploys():
    if not VERCEL_TOKEN:
        return {"configured": False}
    since = int((datetime.now(timezone.utc) - timedelta(days=30)).timestamp() * 1000)
    out = {"configured": True, "projects": {}}
    for name, pid in VERCEL_PROJECTS.items():
        status, _, body, _ = http(
            f"https://api.vercel.com/v6/deployments?projectId={pid}&teamId={VERCEL_TEAM}&target=production&since={since}&limit=100",
            {"Authorization": "Bearer " + VERCEL_TOKEN}, timeout=15)
        if status != 200:
            out["projects"][name] = {"error": status}
            continue
        deps = json.loads(body).get("deployments", [])
        ready = sum(1 for d in deps if d.get("state") == "READY")
        failed = sum(1 for d in deps if d.get("state") == "ERROR")
        last = max((d.get("created", 0) for d in deps), default=0)
        out["projects"][name] = {
            "deploys_30d": len(deps), "ready": ready, "failed": failed,
            "failure_rate": round(100 * failed / (ready + failed), 1) if ready + failed else None,
            "last_deploy_hours": round((time.time() * 1000 - last) / 3_600_000, 1) if last else None,
        }
    return out


def collect_history():
    rows = sb_rows("ops_metrics_snapshots?select=created_at,summary&order=created_at.desc&limit=30")
    return {"available": rows is not None, "rows": rows or []}



# ─── extended collectors (real-user events, code audit, integrity, tests) ──

ROOT_CANDIDATES = [os.getcwd(), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
CRITICAL_ROUTES = {"signup": "app/api/signup/route.ts", "order submit": "app/api/order/submit/route.ts",
                   "business build": "app/api/build-business/route.ts", "phone webhook": "app/api/retell-webhook/route.ts"}
# Public on purpose: they must work without login and validate input themselves.
PUBLIC_ROUTES = {"signup", "health", "ops/beacon", "ops/ping", "order/submit", "order/menu", "book", "stripe/checkout",
                 "retell-webhook", "contractor-webhook", "landscaping-webhook", "chat"}
GUARD_PATTERNS = ["requireAdmin", "requireAuth", "verifyAdmin", "auth.getUser", "CRON_SECRET", "x-admin-secret",
                  "Retell.verify", "constructEvent", "getSession", "isAdmin", "x-retell-secret"]
PROVIDER_CALL = ["api.retellai.com", "retell", "twilio", "anthropic", "graph.facebook.com", "googleapis.com", "clover"]
TOKEN_COLUMNS = ["clover_api_token", "facebook_access_token", "google_ads_refresh_token"]
# Same rule as tests/security/route-identity.mjs (CI blocks on it; the dashboard shows the live count).
READS_ID = re.compile(r"""searchParams\.get\(\s*["'](tenant_?id|tenantId|user_?id|userId|owner_id)["']|\{[^}]*\b(tenant_id|tenantId|user_id|userId|owner_id)\b[^}]*\}\s*=\s*(await\s+req\.json\(\)|body)|form(Data)?\.get\(\s*["'](tenantId|tenant_id)["']""")
BOUND = re.compile(r"tenantFor\(|userFor\(|pinIdentity\(|sessionTenant\(|sessionUser\(|isPlatformAdmin\(|readState\(|requireAdmin|CRON_SECRET|x-retell-secret|constructEvent|auth\.tenantId\s*(!==|===)|!==\s*auth\.tenantId|tenant_id\s*!==|tenant_id:\s*auth\.tenantId")
PUBLIC_BY_DESIGN = {"book", "order/submit", "order/menu", "services", "build-business/status"}
# A password inside an SMS or email body (new accounts get a one-time set-password link instead).
PASSWORD_IN_MESSAGE = re.compile(r"Password:\s*\$\{\s*password|credBox\(\s*[\"']Password")


def repo_file(rel):
    for root in ROOT_CANDIDATES:
        path = os.path.join(root, rel)
        if os.path.exists(path):
            return path
    return None


def list_routes():
    for root in ROOT_CANDIDATES:
        base = os.path.join(root, "app", "api")
        if os.path.isdir(base):
            out = []
            for dirpath, _, files in os.walk(base):
                if "route.ts" in files:
                    out.append(os.path.join(dirpath, "route.ts"))
            return root, sorted(out)
    return None, []


def collect_code():
    root, routes = list_routes()
    if not routes:
        return {"available": False}
    unprotected, public, protected = [], [], 0
    trusting, password_msgs = [], []
    provider_calls = retried = 0
    for path in routes:
        rel = os.path.relpath(path, os.path.join(root, "app", "api")).replace(os.sep, "/")[:-len("/route.ts")]
        try:
            src = open(path, encoding="utf-8").read()
        except OSError:
            continue
        low = src.lower()
        if ("SERVICE_ROLE" in src or "SECRET_KEY" in src) and READS_ID.search(src) and not BOUND.search(src) \
                and rel not in PUBLIC_BY_DESIGN:
            trusting.append(rel)
        if PASSWORD_IN_MESSAGE.search(src):
            password_msgs.append(rel)
        if any(g in src for g in GUARD_PATTERNS):
            protected += 1
        elif rel in PUBLIC_ROUTES or rel.split("/")[0] in PUBLIC_ROUTES:
            public.append(rel)
        else:
            unprotected.append(rel)
        calls = sum(low.count(k) for k in PROVIDER_CALL if k in low)
        if calls:
            provider_calls += 1
            if "retry" in low or "attempt" in low:
                retried += 1
    traced = []
    for name, rel in CRITICAL_ROUTES.items():
        f = repo_file(rel)
        if f and "withSpan(" in open(f, encoding="utf-8").read():
            traced.append(name)
    return {"available": True, "routes": len(routes), "protected": protected, "public": sorted(public),
            "unprotected": sorted(unprotected), "trusting_request_ids": sorted(trusting),
            "password_in_messages": sorted(password_msgs), "provider_routes": provider_calls, "provider_routes_retried": retried,
            "traced": traced, "critical": list(CRITICAL_ROUTES)}


def collect_vulns():
    lock = repo_file("package-lock.json")
    if not lock:
        return {"available": False}
    pkgs = json.load(open(lock, encoding="utf-8")).get("packages", {})
    deps = {}
    for key, meta in pkgs.items():
        if not key.startswith("node_modules/") or meta.get("dev") or not meta.get("version"):
            continue
        deps[key.split("node_modules/")[-1]] = meta["version"]
    names = sorted(deps)
    vuln_ids = {}
    for i in range(0, len(names), 500):
        chunk = names[i:i + 500]
        body = {"queries": [{"package": {"name": n, "ecosystem": "npm"}, "version": deps[n]} for n in chunk]}
        status, _, raw, _ = http("https://api.osv.dev/v1/querybatch", method="POST", body=body, timeout=25)
        if status != 200:
            return {"available": False, "error": f"OSV returned {status}"}
        for n, res in zip(chunk, json.loads(raw).get("results", [])):
            for v in res.get("vulns") or []:
                vuln_ids.setdefault(v["id"], n)
    sev = {"CRITICAL": [], "HIGH": [], "MODERATE": [], "LOW": [], "UNKNOWN": []}
    ids = list(vuln_ids)[:60]
    with ThreadPoolExecutor(max_workers=10) as pool:
        details = list(pool.map(lambda vid: http(f"https://api.osv.dev/v1/vulns/{vid}", timeout=15), ids))
    for vid, (status, _, raw, _) in zip(ids, details):
        level = "UNKNOWN"
        if status == 200:
            level = (json.loads(raw).get("database_specific") or {}).get("severity", "UNKNOWN").upper()
        sev.setdefault(level, []).append(f"{vuln_ids[vid]} ({vid})")
    return {"available": True, "packages": len(deps), "critical": sev["CRITICAL"], "high": sev["HIGH"],
            "moderate": len(sev["MODERATE"]), "low": len(sev["LOW"])}


def collect_integrity():
    tenants = {r["id"] for r in (sb_rows("tenants?select=id") or [])}
    profiles = sb_rows("profiles?select=id,tenant_id,role") or []
    calls = sb_rows("calls?select=call_id,tenant_id,transcript") or []
    orders = sb_rows("orders?select=id,call_id,tenant_id") or []
    t_rows = sb_rows("tenants?select=id,phone," + ",".join(TOKEN_COLUMNS)) or []
    orphan = sum(1 for r in calls + orders if r.get("tenant_id") and r["tenant_id"] not in tenants)
    orphan += sum(1 for r in profiles if r.get("tenant_id") and r["tenant_id"] not in tenants)
    unassigned = sum(1 for r in calls + orders if not r.get("tenant_id"))
    call_ids = [r["call_id"] for r in calls if r.get("call_id")]
    order_calls = [r["call_id"] for r in orders if r.get("call_id")]
    dup_calls = len(call_ids) - len(set(call_ids))
    dup_orders = len(order_calls) - len(set(order_calls))
    owners = {r["tenant_id"] for r in profiles if r.get("tenant_id")}
    partial = sum(1 for t in tenants if t not in owners)
    missing_phone = sum(1 for r in t_rows if not r.get("phone"))
    missing_transcript = sum(1 for r in calls if not (r.get("transcript") or "").strip())
    plaintext = sum(1 for r in t_rows for c in TOKEN_COLUMNS if r.get(c))
    total_writes = len(calls) + len(orders)
    return {
        "orphans": orphan, "unassigned": unassigned, "records": total_writes,
        "duplicate_writes": dup_calls + dup_orders,
        "duplicate_rate": round(100 * (dup_calls + dup_orders) / total_writes, 2) if total_writes else 0.0,
        "partial_signups": partial, "tenants": len(tenants),
        "missing_pct": round(100 * (missing_phone + missing_transcript) / max(1, len(t_rows) + len(calls)), 1),
        "missing_phone": missing_phone, "missing_transcript": missing_transcript,
        "plaintext_tokens": plaintext,
    }


def collect_contracts():
    checks = []

    def check(name, fn):
        try:
            checks.append((name, bool(fn())))
        except Exception:
            checks.append((name, False))

    def js(url, **kw):
        status, _, body, _ = http(url, **kw)
        try:
            return status, json.loads(body or b"null")
        except ValueError:
            return status, None

    check("health returns status and checks", lambda: (lambda r: r[0] in (200, 503) and isinstance(r[1], dict) and "status" in r[1] and isinstance(r[1].get("checks"), list))(js(APP + "/api/health")))
    check("signup rejects missing fields with 400", lambda: (lambda r: r[0] == 400 and isinstance(r[1], dict) and "error" in r[1])(js(APP + "/api/signup", method="POST", body={})))
    check("admin API rejects anonymous with 401", lambda: (lambda r: r[0] == 401 and isinstance(r[1], dict))(js(APP + "/api/admin/builds")))
    check("beacon rejects bad JSON with 400", lambda: http(APP + "/api/ops/beacon", {"Content-Type": "text/plain"}, method="POST", body="not json")[0] == 400)
    check("ping returns ok", lambda: (lambda r: r[0] == 200 and (r[1] or {}).get("ok") is True)(js(APP + "/api/ops/ping")))
    check("health endpoint shows no business names", lambda: b"missing phone:" not in http(APP + "/api/health")[2])
    # Rate limit: signup allows 5 per 10 minutes per address; the 7th must be refused.
    codes = [http(APP + "/api/signup", method="POST", body={})[0] for _ in range(7)]
    return {"checks": checks, "passed": sum(1 for _, ok in checks if ok), "total": len(checks),
            "rate_limit_codes": codes, "rate_limited": 429 in codes}


def collect_events():
    probe = sb_rows("ops_events?select=id&limit=1")
    if probe is None:
        return {"available": False}
    day, week, five = iso_ago(days=1), iso_ago(days=7), iso_ago(minutes=5)
    out = {"available": True}
    out["pages_24h"] = sb_count("ops_events", f"&kind=eq.page&ts=gte.{day}") or 0
    out["api_24h"] = sb_count("ops_events", f"&kind=eq.api&ts=gte.{day}") or 0
    ts_rows = sb_rows(f"ops_events?select=ts&kind=in.(page,api)&ts=gte.{day}&limit=50000") or []
    per_sec = {}
    for r in ts_rows:
        k = str(r["ts"])[:19]
        per_sec[k] = per_sec.get(k, 0) + 1
    out["peak_rps"] = max(per_sec.values()) if per_sec else 0
    all_24h = sb_count("ops_events", f"&ts=gte.{day}") or 0
    out["events_per_sec"] = round(all_24h / 86400, 4)
    recent = sb_rows(f"ops_events?select=session&kind=eq.page&ts=gte.{five}&limit=5000") or []
    out["concurrent_users"] = len({r["session"] for r in recent if r.get("session")})
    vitals = {}
    for name in ["LCP", "INP", "CLS"]:
        rows = sb_rows(f"ops_events?select=value&kind=eq.vital&name=eq.{name}&ts=gte.{week}&limit=20000") or []
        vals = [r["value"] for r in rows if r.get("value") is not None]
        vitals[name] = {"p75": pct(vals, 75), "n": len(vals)}
    out["vitals"] = vitals
    out["js_errors_24h"] = sb_count("ops_events", f"&kind=eq.js_error&ts=gte.{day}") or 0
    sess = sb_rows(f"ops_events?select=session,kind&kind=in.(page,js_error)&ts=gte.{week}&limit=50000") or []
    all_s = {r["session"] for r in sess if r.get("session")}
    err_s = {r["session"] for r in sess if r.get("session") and r["kind"] == "js_error"}
    out["sessions_7d"] = len(all_s)
    out["crash_free"] = round(100 * (len(all_s) - len(err_s)) / len(all_s), 2) if all_s else None
    spans = sb_rows(f"ops_events?select=name,value,ok&kind=eq.span&ts=gte.{week}&limit=20000") or []
    out["spans_7d"] = len(spans)
    out["span_errors_7d"] = sum(1 for s_ in spans if s_.get("ok") is False)
    out["span_p95_ms"] = round(pct([s_["value"] for s_ in spans if s_.get("value") is not None], 95) or 0) if spans else None
    sig = sb_rows(f"ops_events?select=ok&kind=eq.webhook_sig&ts=gte.{week}&limit=5000") or []
    out["webhook_sig_total"] = len(sig)
    out["webhook_sig_ok"] = sum(1 for r in sig if r.get("ok"))
    return out


def collect_tests():
    rows = sb_rows("ops_test_results?select=suite,ts,passed,failed,total,duration_ms,details&order=ts.desc&limit=200")
    if rows is None:
        return {"available": False}
    latest = {}
    for r in rows:
        latest.setdefault(r["suite"], r)
    return {"available": True, "suites": latest}


COLLECTORS = {
    "product": collect_product, "data": collect_data, "ai": collect_ai, "probes": collect_probes,
    "db": collect_db, "security": collect_security, "vitals": collect_vitals, "deploys": collect_deploys,
    "history": collect_history, "code": collect_code, "vulns": collect_vulns, "integrity": collect_integrity,
    "contracts": collect_contracts, "events": collect_events, "tests": collect_tests,
}


def run_all():
    raw, errors = {}, {}

    def safe(name):
        try:
            return name, COLLECTORS[name](), None
        except Exception as e:  # keep the rest of the report alive
            return name, None, f"{type(e).__name__}: {e}"

    with ThreadPoolExecutor(max_workers=len(COLLECTORS)) as pool:
        for name, value, err in pool.map(safe, COLLECTORS):
            raw[name] = value or {}
            if err:
                errors[name] = err
    return raw, errors


# ─── report: the two checklists from the ops brief ────────────────────────

SQL_HOW = "Storage is created by the first daily GitHub run (Ops tests), or run sql/migration_ops_metrics.sql in Supabase."
TESTS_HOW = "Measured by the daily GitHub run (Ops tests workflow), 11:00 UTC. Start it now from GitHub Actions."


def build_groups(r):
    p, d, a, pr, db, s, v, dep = (r.get(k, {}) for k in ["product", "data", "ai", "probes", "db", "security", "vitals", "deploys"])
    ev, code, vul, integ, con, tst = (r.get(k, {}) for k in ["events", "code", "vulns", "integrity", "contracts", "tests"])
    suites = tst.get("suites", {}) if tst.get("available") else {}

    def T(name):
        row = suites.get(name)
        if not row:
            return None
        row = dict(row)
        ts = parse_ts(row.get("ts"))
        row["stale"] = bool(ts and datetime.now(timezone.utc) - ts > timedelta(days=3))
        row["d"] = row.get("details") or {}
        return row

    def from_test(label, suite, value_fn, status_fn, target="", note_fn=None, unit=""):
        row = T(suite)
        if not row:
            return off(label, TESTS_HOW, target)
        if row["d"].get("error"):
            return item(label, None, "", "warn", target, "Last run failed: " + str(row["d"]["error"])[:160])
        try:
            val = value_fn(row)
            st = status_fn(row)
        except Exception as e:
            return item(label, None, "", "warn", target, f"Could not read result: {e}")
        note = (note_fn(row) if note_fn else "") or ""
        if row["stale"]:
            st = "warn" if st == "ok" else st
            note = ("Result older than 3 days. " + note).strip()
        return item(label, val, unit, st, target, note)

    t = pr.get("targets", {})
    health = t.get("API health", {})
    all_targets = list(t.values())
    total_n = sum(x["n"] for x in all_targets) or 0
    total_ok = sum(x["ok"] for x in all_targets)
    total_err = sum(x["err"] for x in all_targets)
    total_to = sum(x["timeout"] for x in all_targets)
    availability = round(100 * total_ok / total_n, 2) if total_n else None
    err_rate = round(100 * total_err / total_n, 2) if total_n else None
    to_rate = round(100 * total_to / total_n, 2) if total_n else None
    burst = pr.get("burst", {})
    hc = pr.get("health_checks")
    exposed = s.get("anon_exposed_tables")
    records_24h = sum(x for x in (d.get("records_24h") or {}).values() if x)
    fresh = [x for x in (d.get("freshness_min") or {}).values() if x is not None]
    vit = ev.get("vitals") or {}
    ev_ok = ev.get("available")
    sec_h = pr.get("security_headers") or {}
    lh = T("lighthouse")

    def vital(label, key, good, warn, target, unit="ms"):
        real = (vit.get(key) or {})
        if ev_ok and real.get("n", 0) >= 5:
            val = real["p75"]
            val = round(val, 3) if key == "CLS" else round(val)
            return item(label, val, unit, grade(val, good, warn), target, f'Real users, p75 of {real["n"]} readings (7 days)')
        lab = None
        if key == "LCP":
            lab = v.get("lab_lcp_ms") or (lh and lh["d"].get("lcp_ms"))
        if key == "CLS":
            lab = v.get("lab_cls") if v.get("lab_cls") is not None else (lh and lh["d"].get("cls"))
        if key == "INP":
            lab = lh and lh["d"].get("tbt_ms")
        if lab is not None:
            note = "Lab (Lighthouse, mobile) until 5 real-user readings arrive"
            if key == "INP":
                note = "Lab proxy: Total Blocking Time. Real INP appears once visitors interact."
            return item(label, lab, unit, grade(lab, good, warn), target, note)
        return off(label, "Collecting: real-user readings start after the tracker is live. " + ("" if ev_ok else SQL_HOW), target)

    def ev_item(label, value, unit="", status=None, target="", note=""):
        if not ev_ok:
            return off(label, "Real-user tracker is live; storage is off. " + SQL_HOW, target)
        return item(label, value, unit, status or "ok", target, note)

    unprot = code.get("unprotected") or []
    crit = len(vul.get("critical") or [])
    high = len(vul.get("high") or [])
    sig_total, sig_ok = ev.get("webhook_sig_total", 0), ev.get("webhook_sig_ok", 0)
    alert_ready = all([TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM, ALERT_TO])
    snaps = r.get("history", {}).get("rows", [])
    avail_hist = [x.get("summary", {}).get("availability") for x in snaps if (x.get("summary") or {}).get("availability") is not None]
    slo_avail = round(statistics.mean(avail_hist), 3) if avail_hist else availability
    budget = None
    if avail_hist:
        allowed = 100 - 99.9
        burned = max(0.0, 100 - slo_avail)
        budget = round(max(0.0, 100 * (1 - burned / allowed)), 1)

    return [
        {"id": "users", "title": "Users / product", "items": [
            item("Registered users", p.get("users_total"), "", "ok" if p.get("users_total") is not None else "off"),
            item("MAU / DAU", f'{p.get("mau")} / {p.get("dau")}' if p.get("mau") is not None else None, "", "ok" if p.get("mau") is not None else "off", note="From last sign-in time"),
            item("Active businesses", p.get("tenants_active"), f'of {p.get("tenants_total")}' if p.get("tenants_total") is not None else "", "ok" if p.get("tenants_active") is not None else "off", note=f'{p.get("tenants_pending")} pending approval'),
            item("Signups 24h / 7d / 30d", f'{p.get("signups_1d")} / {p.get("signups_7d")} / {p.get("signups_30d")}', "", "ok" if p.get("signups_30d") is not None else "off"),
            item("Customers supported (AI calls handled)", p.get("customers_supported"), "", "ok" if p.get("customers_supported") is not None else "off"),
        ]},
        {"id": "traffic", "title": "Traffic", "items": [
            ev_item("Requests/day", (ev.get("pages_24h") or 0) + (ev.get("api_24h") or 0), "", note=f'{ev.get("pages_24h")} page views + {ev.get("api_24h")} API calls, last 24 h'),
            ev_item("Peak RPS", ev.get("peak_rps"), "req/s", note="Busiest second in the last 24 h"),
            ev_item("Concurrent users", ev.get("concurrent_users"), "", note="Distinct visitors in the last 5 minutes"),
            item(f"Burst test: {BURST} parallel requests", f'{burst.get("success")}/{burst.get("n")}' if burst else None, "succeeded",
                 grade(burst.get("success"), BURST, BURST - 1, True) if burst else "off", f"{BURST}/{BURST}", f'p95 {burst.get("p95_ms")} ms, {burst.get("rps")} req/s'),
        ]},
        {"id": "performance", "title": "Performance", "items": [
            item("API p95", health.get("p95_ms"), "ms", grade(health.get("p95_ms"), 500, 1000), "≤ 500 ms", "Synthetic probe of /api/health"),
            item("API p99", health.get("p99_ms"), "ms", grade(health.get("p99_ms"), 1000, 2000), "≤ 1000 ms"),
            item("DB query p95", db.get("p95_ms"), "ms", grade(db.get("p95_ms"), 300, 800), "≤ 300 ms", f'Round trip through the Supabase REST API, p50 {db.get("p50_ms")} ms'),
            vital("LCP", "LCP", 2500, 4000, "≤ 2500 ms"),
            vital("INP", "INP", 200, 500, "≤ 200 ms"),
            vital("CLS", "CLS", 0.1, 0.25, "≤ 0.1", ""),
            item("PageSpeed performance score", v.get("score") if v.get("score") else (lh["d"].get("score") if lh else None), "/100",
                 grade(v.get("score") if v.get("score") else (lh["d"].get("score") if lh else None), 90, 50, True), "≥ 90",
                 "PageSpeed Insights" if v.get("score") else ("Lighthouse in the daily GitHub run" if lh else (v.get("error") or TESTS_HOW))),
        ]},
        {"id": "reliability", "title": "Reliability", "items": [
            item("Availability (synthetic)", availability, "%", grade(availability, 99.9, 99, True), "≥ 99.9%", f"{total_ok}/{total_n} probe requests succeeded"),
            item("Error rate", err_rate, "%", grade(err_rate, 0.1, 1), "≤ 0.1%"),
            item("Timeout rate", to_rate, "%", grade(to_rate, 0.1, 1), "≤ 0.1%", f"Timeout = no answer in {TIMEOUT}s"),
            item("App health checks passing", f'{hc["passing"]}/{hc["total"]}' if hc else None, "",
                 "off" if not hc else ("ok" if hc["passing"] == hc["total"] else "warn"), "all",
                 ("Failing: " + ", ".join(hc["failing"])) if hc and hc["failing"] else "From /api/health"),
            ev_item("Crash-free sessions", ev.get("crash_free"), "%", grade(ev.get("crash_free"), 99.5, 98, True) if ev.get("crash_free") is not None else "ok",
                    "≥ 99.5%", f'{ev.get("sessions_7d")} sessions in 7 days, {ev.get("js_errors_24h")} browser errors in 24 h'),
            from_test("Rollback readiness", "deploy",
                      lambda x: "instant" if all(pj.get("rollback_ready") for pj in x["d"].get("projects", {}).values()) else "not ready",
                      lambda x: "ok" if all(pj.get("rollback_ready") for pj in x["d"].get("projects", {}).values()) else "bad",
                      "instant", lambda x: "A previous production build is ready to promote on both projects (Vercel instant rollback)"),
        ]},
        {"id": "data", "title": "Data", "items": [
            item("Records created (24h)", records_24h, "", "ok", note=", ".join(f"{k} {v2}" for k, v2 in (d.get("records_24h") or {}).items() if v2)),
            ev_item("Events/sec", ev.get("events_per_sec"), "/s", note="All monitoring events, 24 h average"),
            item("Queue lag (build queue)", (d.get("build_queue") or {}).get("in_progress"), "in progress",
                 grade((d.get("build_queue") or {}).get("in_progress"), 0, 2), "0",
                 "No Kafka in the stack; the build queue is the async system. Items still in progress, including stuck ones."),
            item("Data freshness (newest record)", min(fresh) if fresh else None, "min ago", grade(min(fresh) if fresh else None, 1440, 10080), "≤ 24 h",
                 ", ".join(f"{k} {v2} min" for k, v2 in (d.get("freshness_min") or {}).items() if v2 is not None)),
            item("Build pipeline success rate", d.get("pipeline_success"), "%", grade(d.get("pipeline_success"), 95, 80, True), "≥ 95%",
                 f'{(d.get("build_queue") or {}).get("complete")} complete, {(d.get("build_queue") or {}).get("failed")} failed, {(d.get("build_queue") or {}).get("in_progress")} still in progress'),
        ]},
        {"id": "security", "title": "Security", "items": [
            item("Admin routes that reject anonymous calls", s.get("auth_pass_rate"), "%", grade(s.get("auth_pass_rate"), 100, 99.9, True), "100%",
                 ", ".join(f"{k} → {v2}" for k, v2 in (s.get("admin_routes") or {}).items())),
            item("Tables readable without login", len(exposed) if exposed is not None else None, f'of {s.get("anon_tables_checked")}',
                 "off" if exposed is None else ("ok" if not exposed else "bad"), "0",
                 ("Exposed: " + ", ".join(exposed) + ". Fix: run sql/migration_security_rls.sql") if exposed else "Row-level security blocks the public key"),
            item("Security headers on the site", sum(1 for x in sec_h.values() if x), f"of {len(sec_h)}",
                 grade(sum(1 for x in sec_h.values() if x), 5, 3, True) if sec_h else "off", "5 of 5",
                 ("Missing: " + ", ".join(k for k, x in sec_h.items() if not x)) if sec_h and not all(sec_h.values()) else "All present"),
            item("Routes audited", code.get("routes"), "routes", "off" if not code.get("available") else ("ok" if not unprot else "bad"), "0 unprotected",
                 (f"{len(unprot)} have no auth check: " + ", ".join(unprot[:12]) + (" …" if len(unprot) > 12 else "")) if unprot else "Every non-public route has an auth check"),
            item("Critical / high vulnerabilities", f"{crit} / {high}" if vul.get("available") else None, "",
                 "off" if not vul.get("available") else ("bad" if crit else "warn" if high else "ok"), "0 / 0",
                 ("High: " + ", ".join(vul.get("high")[:4])) if high else (vul.get("error") or f'{vul.get("packages")} production packages checked against OSV')),
            from_test("Cross-tenant violations", "tenant", lambda x: x["d"].get("cross_tenant_rows_visible"),
                      lambda x: "ok" if x["d"].get("cross_tenant_rows_visible") == 0 else "bad", "0",
                      lambda x: f'{x["d"].get("tables_tested")} tables × {x["d"].get("tenants_tested")} businesses. Leaking: ' + (", ".join(x["d"].get("leaking_tables") or {}) or "none"), "rows"),
            item("Routes trusting a business id from the browser",
                 len(code.get("trusting_request_ids") or []) if code.get("available") else None, "routes",
                 "off" if not code.get("available") else ("ok" if not code.get("trusting_request_ids") else "bad"), "0",
                 ("Use tenantFor / pinIdentity in: " + ", ".join(code["trusting_request_ids"][:10])) if code.get("trusting_request_ids")
                 else "Every service-role route ties ids to the signed-in user (CI blocks new ones)"),
            item("Passwords sent by SMS or email", (len(code.get("password_in_messages") or []) or "no") if code.get("available") else None, "",
                 "off" if not code.get("available") else ("ok" if not code.get("password_in_messages") else "bad"), "no",
                 ("Found in: " + ", ".join(code["password_in_messages"])) if code.get("password_in_messages")
                 else "New accounts get a one-time set-password link"),
            from_test("Security scans on every change", "scans", lambda x: x["d"].get("summary"),
                      lambda x: "ok" if x["d"].get("all_on") else "warn", "on",
                      lambda x: x["d"].get("note") or "", ""),
            from_test("Open Dependabot alerts (critical / high)", "scans",
                      lambda x: None if x["d"].get("dependabot_critical") is None else f'{x["d"].get("dependabot_critical")} / {x["d"].get("dependabot_high")}',
                      lambda x: "off" if x["d"].get("dependabot_critical") is None else ("bad" if x["d"]["dependabot_critical"] else "warn" if x["d"].get("dependabot_high") else "ok"),
                      "0 / 0", lambda x: x["d"].get("dependabot_note") or ""),
            item("Stripe webhook secret configured", "yes" if s.get("stripe_webhook_secret_set") else ("no" if s else None), "",
                 "off" if not s else ("ok" if s.get("stripe_webhook_secret_set") else "warn"), "yes",
                 "Payments are processed only from Stripe-signed events" if s.get("stripe_webhook_secret_set")
                 else "Unsigned events are rejected, so no payment events are processed until STRIPE_WEBHOOK_SECRET is set"),
            item("Owner to-do (dashboards, not code)", 3, "items", "warn", "0",
                 "1) Revoke the old GitHub token (GitHub > Settings > Developer settings > Tokens). "
                 "2) Turn on Dependabot alerts (GitHub > Settings > Code security). "
                 "3) Decide on Supabase point-in-time restore (paid). Edit this list in api/ops_metrics.py when done."),
            item("Phone webhook signatures valid", round(100 * sig_ok / sig_total, 1) if sig_total else None, "%",
                 "off" if not ev_ok else ("ok" if sig_total and sig_ok == sig_total else "warn"), "100%",
                 (f"{sig_ok}/{sig_total} Retell webhooks signed in 7 days. Watch mode; set RETELL_WEBHOOK_ENFORCE=true once this reads 100%." if sig_total
                  else ("No calls received yet since the check went live." if ev_ok else SQL_HOW))),
        ]},
        {"id": "deployment", "title": "Deployment", "items": [
            from_test("Deployments (30 days)", "deploy", lambda x: x["d"].get("deploys_30d"), lambda x: "ok"),
            from_test("Deployment failure rate", "deploy", lambda x: x["d"].get("failure_rate"),
                      lambda x: grade(x["d"].get("failure_rate"), 5, 15), "≤ 5%", unit="%"),
            from_test("CI pass rate", "ci", lambda x: x["d"].get("pass_rate"), lambda x: grade(x["d"].get("pass_rate"), 95, 80, True), "≥ 95%",
                      lambda x: f'{x["d"].get("runs")} runs, median {x["d"].get("median_duration_s")} s', "%"),
            from_test("Canary / staged rollout", "deploy",
                      lambda x: "on" if any(pj.get("rolling_release") for pj in x["d"].get("projects", {}).values()) else "off",
                      lambda x: "ok" if any(pj.get("rolling_release") for pj in x["d"].get("projects", {}).values()) else "warn",
                      "on", lambda x: "Vercel rolling releases send a new build to a slice of traffic first."),
        ]},
        {"id": "ai", "title": "AI", "items": [
            item("Task success (build runs)", a.get("success_rate"), "%", grade(a.get("success_rate"), 90, 70, True), "≥ 90%", f'{a.get("runs")} runs, {a.get("running")} still running'),
            item("Cost / request", a.get("cost_per_run"), "USD", "ok" if a.get("cost_per_run") is not None else "off", note="Average per finished build run"),
            item("Tokens / request", a.get("tokens_per_run"), "", "ok" if a.get("tokens_per_run") is not None else "off"),
            item("AI p95 (build run duration)", a.get("duration_p95_s"), "s", "ok" if a.get("duration_p95_s") is not None else "off"),
            from_test("Routing accuracy (business type)", "unit", lambda x: (x["d"].get("metrics") or {}).get("routing_accuracy"),
                      lambda x: grade((x["d"].get("metrics") or {}).get("routing_accuracy"), 95, 85, True), "≥ 95%",
                      lambda x: "Signup picks the right trade from free text (labeled set)", "%"),
            from_test("Recall@1 (industry knowledge)", "unit", lambda x: (x["d"].get("metrics") or {}).get("recall_at_1"),
                      lambda x: grade((x["d"].get("metrics") or {}).get("recall_at_1"), 90, 75, True), "≥ 90%",
                      lambda x: "Misses: " + (", ".join((x["d"].get("metrics") or {}).get("recall_misses") or []) or "none"), "%"),
            item("Structured-output validity", a.get("structured_validity"), "%", grade(a.get("structured_validity"), 98, 90, True) if a.get("structured_validity") is not None else "off", "≥ 98%",
                 "Finished build runs whose model output parsed (no JSON/parse errors)"),
            from_test("TTFT (website assistant)", "ttft", lambda x: x["d"].get("ttft_ms"), lambda x: grade(x["d"].get("ttft_ms"), 3000, 8000), "≤ 3 s",
                      lambda x: "Non-streaming: time to the first byte of the answer", "ms"),
        ]},
        {"id": "ops", "title": "Tests, data safety, operations", "items": [
            from_test("E2E journeys", "e2e", lambda x: f'{x["passed"]}/{x["total"]}', lambda x: "ok" if not x["failed"] else "bad", "all pass",
                      lambda x: ("Failed: " + ", ".join(x["d"].get("failed") or [])) if x["failed"] else "Site, search hand-off, signup, login"),
            from_test("Unit tests", "unit", lambda x: f'{x["passed"]}/{x["total"]}', lambda x: "ok" if not x["failed"] else "bad", "all pass"),
            from_test("Integration tests", "integration", lambda x: f'{x["passed"]}/{x["total"]}', lambda x: "ok" if not x["failed"] else "bad", "all pass",
                      lambda x: ", ".join(c["name"] for c in x["d"].get("checks", []) if not c["ok"]) and "Failed: " + ", ".join(c["name"] for c in x["d"].get("checks", []) if not c["ok"])),
            item("API contract checks", f'{con.get("passed")}/{con.get("total")}' if con.get("total") else None, "",
                 "off" if not con.get("total") else ("ok" if con.get("passed") == con.get("total") else "bad"), "all pass",
                 "Failed: " + ", ".join(n for n, ok in con.get("checks", []) if not ok) if con.get("total") and con.get("passed") != con.get("total") else "Status codes and response shapes of key APIs"),
            item("Rate limiting", "enforced" if con.get("rate_limited") else ("not triggered" if con.get("rate_limit_codes") else None), "",
                 "off" if not con.get("rate_limit_codes") else ("ok" if con.get("rate_limited") else "warn"), "enforced",
                 f'7 rapid signup calls returned {con.get("rate_limit_codes")}. Limits are per server instance.' if con.get("rate_limit_codes") else ""),
            item("Duplicate-write rate", integ.get("duplicate_rate"), "%", grade(integ.get("duplicate_rate"), 0.1, 1) if "duplicate_rate" in integ else "off", "≤ 0.1%",
                 f'{integ.get("duplicate_writes")} duplicate call/order writes out of {integ.get("records")}'),
            item("Data integrity violations", integ.get("orphans"), "", grade(integ.get("orphans"), 0, 0) if "orphans" in integ else "off", "0",
                 f'Rows pointing at a business that no longer exists. {integ.get("unassigned")} calls/orders have no business assigned.'),
            item("Partial signups (transactions)", integ.get("partial_signups"), f'of {integ.get("tenants")}', grade(integ.get("partial_signups"), 0, 2) if "partial_signups" in integ else "off", "0",
                 "Businesses created without an owner account: signup writes are not one transaction"),
            item("Missing data", integ.get("missing_pct"), "%", grade(integ.get("missing_pct"), 5, 20) if "missing_pct" in integ else "off", "≤ 5%",
                 f'{integ.get("missing_phone")} businesses without a phone, {integ.get("missing_transcript")} calls without a transcript'),
            item("Plaintext third-party tokens", integ.get("plaintext_tokens"), "", "ok" if integ.get("plaintext_tokens") == 0 else ("bad" if integ.get("plaintext_tokens") else "off"), "0",
                 "Clover, Facebook and Google Ads tokens stored unencrypted in tenants"),
            item("Retry coverage (provider calls)", f'{code.get("provider_routes_retried")}/{code.get("provider_routes")}' if code.get("available") else None, "routes",
                 "off" if not code.get("available") else ("ok" if code.get("provider_routes") and code.get("provider_routes_retried") == code.get("provider_routes") else "warn"), "all",
                 "Routes calling Retell, Twilio, Anthropic, Meta or Google that retry on failure"),
            item("Trace coverage", f'{len(code.get("traced") or [])}/{len(code.get("critical") or [])}' if code.get("available") else None, "critical flows",
                 "off" if not code.get("available") else ("ok" if len(code.get("traced") or []) == len(code.get("critical") or []) else "warn"), "all",
                 "Traced: " + ", ".join(code.get("traced") or []) if code.get("available") else ""),
            ev_item("Traced requests (7 days)", ev.get("spans_7d"), "spans", "ok" if (ev.get("span_errors_7d") or 0) == 0 else "warn",
                    note=f'{ev.get("span_errors_7d")} failed, p95 {ev.get("span_p95_ms")} ms'),
            ev_item("Server errors logged (7 days)", ev.get("span_errors_7d"), "", grade(ev.get("span_errors_7d"), 0, 5) if ev.get("span_errors_7d") is not None else "ok", "0",
                    note="Structured error events from traced routes"),
            item("Alert coverage", "SMS on problems" if alert_ready else "not configured", "", "ok" if alert_ready else "bad", "on",
                 "The daily scheduled run texts OWNER_ALERT_PHONE when any item is red"),
            item("SLO: 30-day availability", slo_avail, "%", grade(slo_avail, 99.9, 99, True), "≥ 99.9%",
                 f"Average of {len(avail_hist)} saved snapshots" if avail_hist else "From this run until snapshots are saved"),
            item("Error budget remaining", budget, "%", grade(budget, 50, 10, True) if budget is not None else "off", "> 50%",
                 "Share of the 0.1% monthly downtime allowance still unused" if budget is not None else "Needs saved snapshots. " + SQL_HOW),
            from_test("Accessibility (WCAG 2.2 AA)", "a11y", lambda x: f'{x["d"].get("critical")} critical / {x["d"].get("serious")} serious',
                      lambda x: "bad" if x["d"].get("critical") else ("warn" if x["d"].get("serious") else "ok"), "0 / 0",
                      lambda x: "; ".join(f'{pg.get("url","").replace("https://","")}: {", ".join(pg.get("rules") or [])}' for pg in x["d"].get("pages") or [])),
            from_test("Fault injection", "fault", lambda x: f'{x["passed"]}/{x["total"]}', lambda x: "ok" if not x["failed"] else "bad", "all pass",
                      lambda x: "Signup survives a failing and an unreachable backend"),
            from_test("Load test (10 req/s, 60 s)", "load", lambda x: x["d"].get("p95_ms"), lambda x: "ok" if x["passed"] else "bad", "p95 ≤ 1000 ms",
                      lambda x: f'{x["d"].get("requests")} requests, {x["d"].get("error_rate")}% errors, {x["d"].get("rps")} req/s', "ms p95"),
            from_test("Stress test (capacity knee)", "stress",
                      lambda x: x["d"].get("capacity_knee") or f'> {x["d"].get("max_tested")}', lambda x: "ok" if not x["d"].get("capacity_knee") or x["d"]["capacity_knee"] >= 40 else "warn",
                      "≥ 40", lambda x: "Concurrent requests before p95 > 1.5 s or errors > 1%", "concurrent"),
            from_test("Spike test (recovery)", "spike", lambda x: x["d"].get("recovery_s"), lambda x: "ok" if x["passed"] else "bad", "recovers",
                      lambda x: f'60 simultaneous requests: {(x["d"].get("spike") or {}).get("error_rate")}% errors', "s"),
            from_test("Soak test (5 min drift)", "soak", lambda x: x["d"].get("p95_drift_pct"), lambda x: "ok" if x["passed"] else "bad", "< 50%",
                      lambda x: f'{x["d"].get("errors")} errors over 5 minutes', "% p95 drift"),
            from_test("DB slow queries", "db", lambda x: (x["d"].get("slowest_queries") or [{}])[0].get("mean_ms") if isinstance(x["d"].get("slowest_queries"), list) else None,
                      lambda x: grade((x["d"].get("slowest_queries") or [{}])[0].get("mean_ms") if isinstance(x["d"].get("slowest_queries"), list) else None, 100, 500), "≤ 100 ms",
                      lambda x: f'Seq-scan-heavy tables: {", ".join(t2["relname"] for t2 in x["d"].get("seq_scan_heavy_tables") or []) or "none"}', "ms slowest mean"),
            from_test("DB connection pool", "db", lambda x: x["d"].get("connection_pct"), lambda x: grade(x["d"].get("connection_pct"), 60, 85), "≤ 60%",
                      lambda x: f'{(x["d"].get("connections") or {}).get("used")} of {(x["d"].get("connections") or {}).get("max")} connections', "% used"),
            from_test("DB transaction rollbacks", "db", lambda x: x["d"].get("rollback_pct"), lambda x: grade(x["d"].get("rollback_pct"), 1, 5), "≤ 1%",
                      lambda x: f'{x["d"].get("rollbacks")} rollbacks, {x["d"].get("commits")} commits', "%"),
            from_test("DB saturation (cache hit)", "db", lambda x: x["d"].get("cache_hit_pct"), lambda x: grade(x["d"].get("cache_hit_pct"), 99, 95, True), "≥ 99%",
                      lambda x: f'Database size {round((x["d"].get("bytes") or 0) / 1e6)} MB', "%"),
            from_test("Migrations tracked", "db", lambda x: (x["d"].get("migrations") or {}).get("n", "no"),
                      lambda x: "ok" if (x["d"].get("migrations") or {}).get("n") else "warn", "tracked",
                      lambda x: (x["d"].get("migrations") or {}).get("note") or f'latest {(x["d"].get("migrations") or {}).get("latest")}'),
            from_test("Backups", "db", lambda x: (x["d"].get("backups") or {}).get("latest_age_h"),
                      lambda x: grade((x["d"].get("backups") or {}).get("latest_age_h"), 26, 48), "≤ 26 h old",
                      lambda x: f'{(x["d"].get("backups") or {}).get("completed")} completed backups. Restore drill not yet recorded.', "h since last"),
            from_test("Disaster recovery (RPO)", "db", lambda x: x["d"].get("rpo"),
                      lambda x: "ok" if "minutes" in (x["d"].get("rpo") or "") else "warn", "minutes",
                      lambda x: "Point-in-time recovery shortens RPO from a day to minutes (Supabase add-on)."),
            item("Privacy: data in public endpoints", "clean" if con.get("checks") and dict(con["checks"]).get("health endpoint shows no business names") else ("leaking" if con.get("checks") else None), "",
                 "off" if not con.get("checks") else ("ok" if dict(con["checks"]).get("health endpoint shows no business names") else "bad"), "clean",
                 "Public health check exposes no business names; monitoring stores no personal data"),
        ]},
    ]


# The 50-area production checklist, each mapped to the measured item above.
CHECKLIST = [
    (1, "Critical user journeys", "Signup, login, booking, save, delete, logout", "E2E pass rate", ("ops", "E2E journeys")),
    (2, "Page performance", "Real browser performance", "LCP p75 ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1", ("performance", "LCP")),
    (3, "Frontend reliability", "Loading, empty, error, offline states", "JS errors, failed renders", ("reliability", "Crash-free sessions")),
    (4, "Mobile stability", "Crashes, native modules, permissions", "Crash-free sessions ≥ 99.5%", ("reliability", "Crash-free sessions")),
    (5, "API correctness", "Schemas, validation, status codes", "Contract pass rate", ("ops", "API contract checks")),
    (6, "Authentication", "Identity correctly verified", "Unauthorized route access", ("security", "Admin routes that reject anonymous calls")),
    (7, "Authorization", "User/tenant/object permissions", "0 bypasses / tenant escapes", ("security", "Routes audited")),
    (8, "API latency", "Speed per endpoint", "p50, p90, p95, p99", ("performance", "API p95")),
    (9, "API throughput", "Traffic the backend handles", "Requests/sec", ("ops", "Load test (10 req/s, 60 s)")),
    (10, "Concurrency", "Simultaneous users/requests", "Concurrent requests", ("traffic", f"Burst test: {BURST} parallel requests")),
    (11, "API reliability", "4xx/5xx/timeouts", "Error rate, timeout rate", ("reliability", "Error rate")),
    (12, "Rate limiting", "Abuse/cost protection", "Requests blocked", ("ops", "Rate limiting")),
    (13, "Retries", "Transient failures recover", "Retry success", ("ops", "Retry coverage (provider calls)")),
    (14, "Idempotency", "Duplicate POSTs do not duplicate state", "Duplicate-write rate", ("ops", "Duplicate-write rate")),
    (15, "Database latency", "Hot SQL queries", "DB p50/p95/p99", ("performance", "DB query p95")),
    (16, "Database indexing", "Expensive scans / index use", "Slowest query mean", ("ops", "DB slow queries")),
    (17, "Connection pool", "DB connection capacity", "Connections used", ("ops", "DB connection pool")),
    (18, "Transactions", "Multi-step writes stay consistent", "Rollbacks, partial writes", ("ops", "Partial signups (transactions)")),
    (19, "Data integrity", "PK/FK/unique constraints", "Integrity violations", ("ops", "Data integrity violations")),
    (20, "Database migrations", "Forward/backward safety", "Migrations tracked", ("ops", "Migrations tracked")),
    (21, "Backups", "Backup and restore work", "Latest backup age", ("ops", "Backups")),
    (22, "Disaster recovery", "Recovery after an outage", "RPO, RTO", ("ops", "Disaster recovery (RPO)")),
    (23, "Data quality", "Completeness, uniqueness, freshness", "Missing %", ("ops", "Missing data")),
    (24, "Load testing", "Normal and peak traffic", "p95/p99 under load", ("ops", "Load test (10 req/s, 60 s)")),
    (25, "Stress testing", "Beyond expected peak", "Breaking point", ("ops", "Stress test (capacity knee)")),
    (26, "Spike testing", "Sudden traffic jump", "Recovery time", ("ops", "Spike test (recovery)")),
    (27, "Soak testing", "Sustained traffic", "Latency drift", ("ops", "Soak test (5 min drift)")),
    (28, "CPU / memory", "Infrastructure saturation", "Saturation", ("ops", "DB saturation (cache hit)")),
    (29, "Queues / Kafka", "Async systems", "Queue lag / depth", ("data", "Queue lag (build queue)")),
    (30, "Availability", "User-visible availability", "Uptime SLI", ("reliability", "Availability (synthetic)")),
    (31, "SLOs", "Target reliability level", "Availability vs target", ("ops", "SLO: 30-day availability")),
    (32, "Error budgets", "Acceptable failure", "Budget remaining", ("ops", "Error budget remaining")),
    (33, "Logging", "Failures diagnosable", "Structured error events", ("ops", "Server errors logged (7 days)")),
    (34, "Distributed tracing", "Request path visible", "Spans recorded", ("ops", "Traced requests (7 days)")),
    (35, "Trace coverage", "Critical flows instrumented", "% flows traced", ("ops", "Trace coverage")),
    (36, "Alerts", "Failures notify you", "Alert coverage", ("ops", "Alert coverage")),
    (37, "Security", "XSS, IDOR, secrets, injection", "Critical vulnerabilities", ("security", "Critical / high vulnerabilities")),
    (38, "Tenant isolation", "Tenant A cannot see tenant B", "Cross-tenant failures: 0", ("security", "Cross-tenant violations")),
    (39, "Privacy", "PII and secrets not leaked", "Sensitive data exposed", ("ops", "Privacy: data in public endpoints")),
    (40, "Accessibility", "Keyboard / screen reader", "WCAG 2.2 AA issues", ("ops", "Accessibility (WCAG 2.2 AA)")),
    (41, "Unit tests", "Deterministic code", "Pass %", ("ops", "Unit tests")),
    (42, "Integration tests", "DB/cache/API interactions", "Pass rate", ("ops", "Integration tests")),
    (43, "Contract tests", "Frontend/backend compatibility", "Breaking changes", ("ops", "API contract checks")),
    (44, "E2E tests", "Whole user journey", "Journey pass rate", ("ops", "E2E journeys")),
    (45, "Fault injection", "DB/provider/queue failures", "Fallback success", ("ops", "Fault injection")),
    (46, "CI/CD", "Tests and security before deploy", "Pipeline success", ("deployment", "CI pass rate")),
    (47, "Deployment reliability", "Releases do not break prod", "Deployment failure rate", ("deployment", "Deployment failure rate")),
    (48, "Rollback", "Previous version recoverable", "Rollback readiness", ("reliability", "Rollback readiness")),
    (49, "Canary / feature flags", "Small controlled rollout", "Staged rollout", ("deployment", "Canary / staged rollout")),
    (50, "Business outcome", "Software helps the user", "Signups, task success", ("users", "Signups 24h / 7d / 30d")),
]


def build_checklist(groups):
    index = {(g["id"], i["label"]): i for g in groups for i in g["items"]}
    out = []
    for n, area, check, measure, ref in CHECKLIST:
        linked = index.get(ref) or {}
        value = linked.get("value")
        shown = None if value is None else f'{value} {linked.get("unit", "")}'.strip()
        out.append({"n": n, "area": area, "check": check, "measure": measure, "status": linked.get("status", "off"),
                    "value": shown, "how": linked.get("note", "")})
    return out


def summarize(groups):
    counts = {"ok": 0, "warn": 0, "bad": 0, "off": 0}
    for g in groups:
        for i in g["items"]:
            counts[i["status"]] = counts.get(i["status"], 0) + 1
    pick = {i["label"]: i["value"] for g in groups for i in g["items"]}
    return {
        "counts": counts,
        "availability": pick.get("Availability (synthetic)"),
        "api_p95_ms": pick.get("API p95"),
        "active_businesses": pick.get("Active businesses"),
        "signups": pick.get("Signups 24h / 7d / 30d"),
    }


def build_report(store):
    t0 = time.perf_counter()
    raw, errors = run_all()
    groups = build_groups(raw)
    checklist = build_checklist(groups)
    summary = summarize(groups)
    history = raw.get("history", {})
    stored = None
    if store:
        status, _, body, _ = sb("ops_metrics_snapshots", method="POST", body={"summary": summary, "groups": groups},
                                extra={"Prefer": "return=minimal"})
        stored = status in (200, 201, 204)
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "duration_ms": ms(time.perf_counter() - t0),
        "summary": summary,
        "groups": groups,
        "checklist": checklist,
        "history": history.get("rows", []),
        "history_available": history.get("available", False),
        "stored": stored,
        "errors": errors,
        "probes": raw.get("probes", {}).get("targets", {}),
    }


# ─── alerts ────────────────────────────────────────────────────────────────

def send_alert(report):
    """Text the owner when the scheduled run finds problems. Returns a short status."""
    bad = [i["label"] for g in report["groups"] for i in g["items"] if i["status"] == "bad"]
    if not bad:
        return "no problems"
    if not (TWILIO_SID and TWILIO_TOKEN and TWILIO_FROM and ALERT_TO):
        return "Twilio or OWNER_ALERT_PHONE not configured"
    shown = ", ".join(bad[:4]) + (f" and {len(bad) - 4} more" if len(bad) > 4 else "")
    body = f"creAIve Labs health: {len(bad)} problem(s): {shown}. Details: https://app.creaivelabs.com/dashboard/ops"
    import base64
    from urllib.parse import urlencode
    auth = base64.b64encode(f"{TWILIO_SID}:{TWILIO_TOKEN}".encode()).decode()
    req = urllib.request.Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_SID}/Messages.json",
        data=urlencode({"To": ALERT_TO, "From": TWILIO_FROM, "Body": body[:600]}).encode(),
        headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return f"sent ({r.status})"
    except urllib.error.HTTPError as e:
        return f"Twilio error {e.code}"
    except Exception as e:
        return f"Twilio unreachable: {type(e).__name__}"


# ─── auth + handler ───────────────────────────────────────────────────────

def is_admin(token):
    status, _, body, _ = http(f"{SUPABASE_URL}/auth/v1/user", {"apikey": SERVICE_KEY, "Authorization": "Bearer " + token}, timeout=10)
    if status != 200:
        return False
    user = json.loads(body)
    rows = sb_rows(f'profiles?select=role&id=eq.{user.get("id")}') or []
    role = (rows[0].get("role") if rows else "") or ""
    if not (role in ADMIN_ROLES or (user.get("email") or "").lower() in ADMIN_EMAILS):
        return False
    # Same rule as lib/admin-auth.ts: enrolled two-factor means the session must be aal2.
    if any(f.get("status") == "verified" for f in (user.get("factors") or [])):
        import base64
        try:
            part = token.split(".")[1]
            claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        except Exception:
            return False
        return claims.get("aal") == "aal2"
    return True


class handler(BaseHTTPRequestHandler):
    def _send(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not SUPABASE_URL or not SERVICE_KEY:
            return self._send(500, {"error": "Supabase environment variables are missing"})
        token = (self.headers.get("Authorization") or "").replace("Bearer ", "").strip()
        if not token:
            return self._send(401, {"error": "Admin access required"})
        from_cron = bool(CRON_SECRET) and token == CRON_SECRET
        if not from_cron and not is_admin(token):
            return self._send(403, {"error": "Admin access required"})
        store = from_cron or parse_qs(urlparse(self.path).query).get("store") == ["1"]
        report = build_report(store)
        if from_cron:
            report["alert"] = send_alert(report)
        return self._send(200, report)
