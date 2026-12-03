"""
Daily production test suites for /dashboard/ops (run by .github/workflows/ops-tests.yml).

Each suite measures one checklist area and stores a row in public.ops_test_results
(Supabase, service key). Standard library only.

  python scripts/ops/suites.py load spike stress soak integration ttft db tenant ci deploy
  python scripts/ops/suites.py upload-unit ops-results/unit.json
  python scripts/ops/suites.py upload-playwright ops-playwright.json ops-a11y
  python scripts/ops/suites.py upload-lighthouse ops-results/lighthouse.json

Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ACCESS_TOKEN,
     SUPABASE_PROJECT_REF, VERCEL_TOKEN, GITHUB_TOKEN, GITHUB_REPOSITORY
"""

import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone


def env(name):
    return (os.environ.get(name) or "").replace("\\n", "").strip()


SB_URL = env("NEXT_PUBLIC_SUPABASE_URL").rstrip("/")
SB_KEY = env("SUPABASE_SERVICE_ROLE_KEY")
MGMT_TOKEN = env("SUPABASE_ACCESS_TOKEN")
PROJECT_REF = env("SUPABASE_PROJECT_REF")
VERCEL_TOKEN = env("VERCEL_TOKEN")
VERCEL_TEAM = env("VERCEL_TEAM_ID") or "team_i0pHzDZD8xqRcd8TPvFy0TiF"
VERCEL_PROJECTS = {"website": "prj_gATMYrpoTA4Kp4OFm8y02hL7Tq7Y", "app": "prj_nosMipWv47sfzuq2gszeaPZnHJqc"}
GH_TOKEN = env("GITHUB_TOKEN")
GH_REPO = env("GITHUB_REPOSITORY") or "creAIveLabs-Test/DASHBOARD"
APP = "https://app.creaivelabs.com"
SITE = "https://creaivelabs.com"
PING = APP + "/api/ops/ping"


def http(url, headers=None, method="GET", body=None, timeout=15, raw=False):
    data = None
    if body is not None:
        data = body if raw else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    if body is not None and not raw:
        req.add_header("Content-Type", "application/json")
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), time.perf_counter() - t0
    except urllib.error.HTTPError as e:
        return e.code, e.read() if e.fp else b"", time.perf_counter() - t0
    except Exception as e:
        return 0, str(e).encode(), time.perf_counter() - t0


def pct(vals, p):
    if not vals:
        return None
    s = sorted(vals)
    return s[max(0, min(len(s) - 1, int(round(p / 100 * (len(s) - 1)))))]


def ms(x):
    return None if x is None else round(x * 1000)


def store(suite, passed, failed, details, duration_ms=None):
    row = {"suite": suite, "passed": passed, "failed": failed, "total": passed + failed,
           "duration_ms": duration_ms, "details": details}
    print(f"[{suite}] passed={passed} failed={failed} {json.dumps(details)[:400]}")
    if not (SB_URL and SB_KEY):
        print("  (not stored: Supabase env missing)")
        return
    status, body, _ = http(f"{SB_URL}/rest/v1/ops_test_results",
                           {"apikey": SB_KEY, "Authorization": "Bearer " + SB_KEY, "Prefer": "return=minimal"},
                           method="POST", body=row)
    if status not in (200, 201, 204):
        print(f"  (not stored: {status} {body[:200]!r} - run sql/migration_ops_metrics.sql)")


# ─── traffic suites ──────────────────────────────────────────────────────

def fire(n, concurrency, url=PING):
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        return list(pool.map(lambda _: http(url, timeout=20), range(n)))


def summarize(results):
    ok = [r[2] for r in results if 200 <= r[0] < 400]
    errors = len(results) - len(ok)
    return {"requests": len(results), "errors": errors, "error_rate": round(100 * errors / max(1, len(results)), 2),
            "p50_ms": ms(pct(ok, 50)), "p95_ms": ms(pct(ok, 95)), "p99_ms": ms(pct(ok, 99))}


def suite_load():
    # Expected traffic: 10 requests/second for 60 seconds.
    t0 = time.time()
    results = []
    for _ in range(60):
        start = time.time()
        results += fire(10, 10)
        time.sleep(max(0, 1 - (time.time() - start)))
    s = summarize(results)
    s["rps"] = round(len(results) / (time.time() - t0), 1)
    ok = s["error_rate"] <= 1 and (s["p95_ms"] or 1e9) <= 1000
    store("load", int(ok), int(not ok), s, ms(time.time() - t0))


def suite_spike():
    # Sudden jump: 60 simultaneous requests, then check recovery at normal pace.
    t0 = time.time()
    spike = summarize(fire(60, 60))
    t_rec = time.time()
    recovered = None
    for _ in range(30):
        if all(200 <= r[0] < 400 and r[2] < 1.0 for r in fire(5, 5)):
            recovered = round(time.time() - t_rec, 1)
            break
        time.sleep(1)
    s = {"spike": spike, "recovery_s": recovered}
    ok = spike["error_rate"] <= 2 and recovered is not None
    store("spike", int(ok), int(not ok), s, ms(time.time() - t0))


def suite_stress():
    # Beyond expected peak: raise concurrency until p95 > 1.5s or errors > 1%.
    t0 = time.time()
    steps, knee = [], None
    for c in [10, 20, 40, 80, 120]:
        s = summarize(fire(c * 4, c))
        s["concurrency"] = c
        steps.append(s)
        if s["error_rate"] > 1 or (s["p95_ms"] or 0) > 1500:
            knee = c
            break
    details = {"steps": steps, "capacity_knee": knee, "max_tested": steps[-1]["concurrency"]}
    store("stress", 1, 0, details, ms(time.time() - t0))


def suite_soak():
    # Sustained traffic: 3 requests/second for 5 minutes; compare first and last minute.
    t0 = time.time()
    minutes = []
    for _ in range(5):
        res = []
        for _ in range(60):
            start = time.time()
            res += fire(3, 3)
            time.sleep(max(0, 1 - (time.time() - start)))
        minutes.append(summarize(res))
    first, last = minutes[0]["p95_ms"] or 0, minutes[-1]["p95_ms"] or 0
    drift = round(100 * (last - first) / first, 1) if first else None
    errors = sum(m["errors"] for m in minutes)
    ok = errors == 0 and (drift is None or drift < 50)
    store("soak", int(ok), int(not ok), {"minutes": minutes, "p95_drift_pct": drift, "errors": errors}, ms(time.time() - t0))


# ─── API / integration / AI ─────────────────────────────────────────────────

def suite_integration():
    checks = []
    marker = "/__ops_integration_" + str(int(time.time()))
    st, _, _ = http(APP + "/api/ops/beacon", {"Content-Type": "text/plain", "Origin": APP}, method="POST",
                    body=json.dumps({"kind": "page", "path": marker, "session": "ops-integration"}).encode(), raw=True)
    checks.append(("beacon accepts a valid event", st == 204))
    time.sleep(2)
    st, body, _ = http(f"{SB_URL}/rest/v1/ops_events?select=id&path=eq.{marker}",
                       {"apikey": SB_KEY, "Authorization": "Bearer " + SB_KEY})
    checks.append(("event is readable from the database", st == 200 and len(json.loads(body or b"[]")) == 1))
    st, body, _ = http(APP + "/api/health")
    checks.append(("health reports database reachable", st in (200, 503) and b'"database","ok":true' in body.replace(b" ", b"")))
    st, _, _ = http(APP + "/api/email", method="POST", body={"to": "x@example.com", "type": "welcome"})
    checks.append(("email API refuses outside callers", st == 401))
    st, _, _ = http(APP + "/api/admin/builds", {"Authorization": "Bearer forged.token.value"})
    checks.append(("admin API refuses a forged token", st in (401, 403)))
    passed = sum(1 for _, ok in checks if ok)
    store("integration", passed, len(checks) - passed, {"checks": [{"name": n, "ok": ok} for n, ok in checks]})


def suite_ttft():
    # Website assistant (non-streaming): time to first byte of the answer.
    t0 = time.perf_counter()
    req = urllib.request.Request(SITE + "/api/chat", method="POST",
                                 data=json.dumps({"messages": [{"role": "user", "content": "In one sentence, what does creAIve Labs do?"}]}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            first = r.read(1)
            ttfb = time.perf_counter() - t0
            rest = r.read()
            ok = r.status == 200 and bool(first + rest)
    except Exception as e:
        store("ttft", 0, 1, {"error": str(e)[:200]})
        return
    store("ttft", int(ok), int(not ok), {"ttft_ms": ms(ttfb), "total_ms": ms(time.perf_counter() - t0), "streaming": False})


# ─── database (Supabase Management API) ────────────────────────────────────

def sql(query):
    status, body, _ = http(f"https://api.supabase.com/v1/projects/{PROJECT_REF}/database/query",
                           {"Authorization": "Bearer " + MGMT_TOKEN}, method="POST", body={"query": query}, timeout=40)
    if status not in (200, 201):
        raise RuntimeError(f"SQL {status}: {body[:200]!r}")
    return json.loads(body)


def safe_sql(query):
    try:
        return sql(query), None
    except Exception as e:
        return None, str(e)[:200]


def suite_db():
    if not (MGMT_TOKEN and PROJECT_REF):
        store("db", 0, 1, {"error": "SUPABASE_ACCESS_TOKEN or SUPABASE_PROJECT_REF missing"})
        return
    d = {}
    rows, err = safe_sql("select round(mean_exec_time::numeric,1) as mean_ms, calls, left(regexp_replace(query, '\\s+', ' ', 'g'), 120) as query "
                         "from pg_stat_statements where query not ilike '%pg_stat%' order by mean_exec_time desc limit 5")
    d["slowest_queries"] = rows if rows is not None else {"error": err}
    rows, _ = safe_sql("select relname, seq_scan, coalesce(idx_scan,0) as idx_scan, n_live_tup from pg_stat_user_tables "
                       "where n_live_tup > 500 and seq_scan > coalesce(idx_scan,0) order by seq_scan desc limit 5")
    d["seq_scan_heavy_tables"] = rows or []
    rows, err = safe_sql("select (select count(*) from pg_stat_activity)::int as used, "
                         "(select setting::int from pg_settings where name='max_connections') as max")
    if rows:
        d["connections"] = rows[0]
        d["connection_pct"] = round(100 * rows[0]["used"] / rows[0]["max"], 1)
    rows, _ = safe_sql("select xact_commit::bigint as commits, xact_rollback::bigint as rollbacks, "
                       "pg_database_size(current_database())::bigint as bytes, "
                       "round(100.0*blks_hit/nullif(blks_hit+blks_read,0),2) as cache_hit_pct "
                       "from pg_stat_database where datname = current_database()")
    if rows:
        r = rows[0]
        d.update(r)
        d["rollback_pct"] = round(100 * r["rollbacks"] / max(1, r["commits"] + r["rollbacks"]), 3)
    rows, err = safe_sql("select count(*)::int as n, max(version) as latest from supabase_migrations.schema_migrations")
    d["migrations"] = rows[0] if rows else {"tracked": False, "note": "SQL files in sql/ are applied by hand"}
    st, body, _ = http(f"https://api.supabase.com/v1/projects/{PROJECT_REF}/database/backups",
                       {"Authorization": "Bearer " + MGMT_TOKEN}, timeout=20)
    if st == 200:
        b = json.loads(body)
        backups = b.get("backups") or []
        done = [x for x in backups if (x.get("status") or "").upper() == "COMPLETED"]
        latest = max((x.get("inserted_at") for x in done), default=None)
        d["backups"] = {"count": len(backups), "completed": len(done), "latest": latest, "pitr_enabled": b.get("pitr_enabled"),
                        "walg_enabled": b.get("walg_enabled")}
        if latest:
            age = datetime.now(timezone.utc) - datetime.fromisoformat(latest.replace("Z", "+00:00"))
            d["backups"]["latest_age_h"] = round(age.total_seconds() / 3600, 1)
        d["rpo"] = "minutes (point-in-time recovery)" if b.get("pitr_enabled") else "up to 24 h (daily backups)"
    else:
        d["backups"] = {"error": st}
    ok = bool(d.get("connections")) and (d.get("backups", {}).get("completed", 0) > 0)
    store("db", int(ok), int(not ok), d)


def suite_tenant():
    # Tenant isolation: impersonate each business owner inside a transaction
    # and count rows from OTHER businesses they can read. Target: 0.
    if not (MGMT_TOKEN and PROJECT_REF):
        store("tenant", 0, 1, {"error": "SUPABASE_ACCESS_TOKEN or SUPABASE_PROJECT_REF missing"})
        return
    tables = sql("select c.table_name from information_schema.columns c join information_schema.tables t "
                 "on t.table_schema=c.table_schema and t.table_name=c.table_name "
                 "where c.table_schema='public' and c.column_name='tenant_id' and t.table_type='BASE TABLE' "
                 "and has_table_privilege('authenticated', 'public.'||quote_ident(c.table_name), 'select') order by 1")
    names = [r["table_name"] for r in tables]
    owners = sql("select id::text as uid, tenant_id::text as tid from public.profiles "
                 "where tenant_id is not null and role not in ('admin','superadmin','owner') "
                 "order by created_at desc limit 5")
    violations, per_table = 0, {}
    for o in owners:
        parts = [f"(select count(*) from public.{t} where tenant_id is distinct from '{o['tid']}')::int as \"{t}\"" for t in names]
        if not parts:
            break
        claims = json.dumps({"sub": o["uid"], "role": "authenticated"}).replace("'", "''")
        q = ("begin; set local role authenticated; "
             f"select set_config('request.jwt.claims', '{claims}', true); "
             f"select {', '.join(parts)};")
        try:
            res = sql(q)
            row = res[-1] if isinstance(res, list) and res else {}
            if isinstance(row, list):
                row = row[-1] if row else {}
        except Exception as e:
            store("tenant", 0, 1, {"error": str(e)[:300], "tables": len(names)})
            return
        for t, n in row.items():
            if isinstance(n, int) and n > 0:
                violations += n
                per_table[t] = per_table.get(t, 0) + n
    ok = violations == 0 and owners and names
    store("tenant", int(bool(ok)), int(not ok), {"tables_tested": len(names), "tenants_tested": len(owners),
                                                  "cross_tenant_rows_visible": violations, "leaking_tables": per_table})


# ─── delivery (GitHub + Vercel) ─────────────────────────────────────────────

def suite_ci():
    st, body, _ = http(f"https://api.github.com/repos/{GH_REPO}/actions/workflows/ci.yml/runs?per_page=30",
                       {"Authorization": "Bearer " + GH_TOKEN, "Accept": "application/vnd.github+json"})
    if st != 200:
        store("ci", 0, 1, {"error": f"GitHub API {st}"})
        return
    runs = [r for r in json.loads(body).get("workflow_runs", []) if r.get("status") == "completed"]
    good = sum(1 for r in runs if r.get("conclusion") == "success")
    durs = []
    for r in runs:
        try:
            a = datetime.fromisoformat(r["run_started_at"].replace("Z", "+00:00"))
            b = datetime.fromisoformat(r["updated_at"].replace("Z", "+00:00"))
            durs.append((b - a).total_seconds())
        except (KeyError, ValueError):
            pass
    store("ci", good, len(runs) - good, {"runs": len(runs), "pass_rate": round(100 * good / len(runs), 1) if runs else None,
                                         "median_duration_s": round(statistics.median(durs)) if durs else None})


def suite_scans():
    """Are the security scans running and passing? (Security workflow on main, Dependabot config + open alerts)"""
    gh = {"Authorization": "Bearer " + GH_TOKEN, "Accept": "application/vnd.github+json"}
    out, on = {}, []
    st, body, _ = http(f"https://api.github.com/repos/{GH_REPO}/actions/workflows/security.yml/runs?branch=main&per_page=5", gh)
    runs = [r for r in json.loads(body).get("workflow_runs", []) if r.get("status") == "completed"] if st == 200 else []
    out["security_workflow"] = runs[0].get("conclusion") if runs else ("not found" if st == 404 else None)
    on.append(out["security_workflow"] == "success")
    st, _, _ = http(f"https://api.github.com/repos/{GH_REPO}/contents/.github/dependabot.yml", gh)
    out["dependabot_config"] = st == 200
    on.append(st == 200)
    st, body, _ = http(f"https://api.github.com/repos/{GH_REPO}/dependabot/alerts?state=open&per_page=100", gh)
    if st == 200:
        alerts = json.loads(body)
        sev = [((a.get("security_advisory") or {}).get("severity") or "").lower() for a in alerts]
        out["dependabot_critical"], out["dependabot_high"] = sev.count("critical"), sev.count("high")
        out["dependabot_note"] = f"{len(alerts)} open alerts in total"
    else:
        out["dependabot_critical"] = out["dependabot_high"] = None
        out["dependabot_note"] = (f"GitHub API {st}: turn on Dependabot alerts (Settings > Code security) "
                                  "and give the ops workflow security-events: read")
    out["all_on"] = all(on)
    out["summary"] = f"{sum(on)} of {len(on)}"
    out["note"] = f'Security workflow on main: {out["security_workflow"]}; Dependabot config: {"yes" if out["dependabot_config"] else "no"}'
    store("scans", int(out["all_on"]), int(not out["all_on"]), out)


def suite_deploy():
    if not VERCEL_TOKEN:
        store("deploy", 0, 1, {"error": "VERCEL_TOKEN missing"})
        return
    since = int((datetime.now(timezone.utc) - timedelta(days=30)).timestamp() * 1000)
    out, total_ready, total_failed = {}, 0, 0
    for name, pid in VERCEL_PROJECTS.items():
        st, body, _ = http(f"https://api.vercel.com/v6/deployments?projectId={pid}&teamId={VERCEL_TEAM}&target=production&since={since}&limit=100",
                           {"Authorization": "Bearer " + VERCEL_TOKEN})
        if st != 200:
            out[name] = {"error": st}
            continue
        deps = json.loads(body).get("deployments", [])
        ready = [d for d in deps if d.get("state") == "READY"]
        failed = [d for d in deps if d.get("state") == "ERROR"]
        total_ready += len(ready)
        total_failed += len(failed)
        builds = [(d["ready"] - d["buildingAt"]) / 1000 for d in ready if d.get("ready") and d.get("buildingAt")]
        st2, pbody, _ = http(f"https://api.vercel.com/v9/projects/{pid}?teamId={VERCEL_TEAM}", {"Authorization": "Bearer " + VERCEL_TOKEN})
        proj = json.loads(pbody) if st2 == 200 else {}
        out[name] = {
            "deploys_30d": len(deps), "ready": len(ready), "failed": len(failed),
            "median_build_s": round(statistics.median(builds)) if builds else None,
            # Instant rollback needs a previous READY production build to promote.
            "rollback_ready": len(ready) >= 2,
            "rolling_release": bool(proj.get("rollingRelease")),
        }
    rate = round(100 * total_failed / (total_ready + total_failed), 1) if total_ready + total_failed else None
    store("deploy", total_ready, total_failed, {"projects": out, "failure_rate": rate,
                                                "deploys_30d": sum(p.get("deploys_30d", 0) for p in out.values())})


# ─── uploads from other tools ───────────────────────────────────────────────

def upload_unit(path):
    d = json.load(open(path))
    store("unit", d["passed"], d["failed"], {"metrics": d.get("metrics"), "failures": [r for r in d["results"] if not r["ok"]]})


def upload_playwright(path, a11y_dir):
    d = json.load(open(path))
    per = {"e2e": [0, 0, []], "fault": [0, 0, []], "a11y": [0, 0, []]}

    def walk(suite, file_name):
        for spec in suite.get("specs", []):
            key = "fault" if "fault" in file_name else "a11y" if "a11y" in file_name else "e2e"
            ok = all(t.get("status") in ("expected", "flaky") for t in spec.get("tests", []))
            per[key][0 if ok else 1] += 1
            if not ok:
                per[key][2].append(spec.get("title"))
        for child in suite.get("suites", []):
            walk(child, file_name)

    for s in d.get("suites", []):
        walk(s, s.get("file", ""))
    pages = []
    if os.path.isdir(a11y_dir):
        for f in os.listdir(a11y_dir):
            pages.append(json.load(open(os.path.join(a11y_dir, f))))
    store("e2e", per["e2e"][0], per["e2e"][1], {"failed": per["e2e"][2]})
    store("fault", per["fault"][0], per["fault"][1], {"failed": per["fault"][2]})
    store("a11y", per["a11y"][0], per["a11y"][1], {"pages": pages,
                                                   "critical": sum(p["critical"] for p in pages),
                                                   "serious": sum(p["serious"] for p in pages)})


def upload_lighthouse(path):
    d = json.load(open(path))
    a = d.get("audits", {})
    score = round(100 * (d.get("categories", {}).get("performance", {}).get("score") or 0))
    details = {"score": score, "lcp_ms": round(a.get("largest-contentful-paint", {}).get("numericValue", 0)),
               "cls": round(a.get("cumulative-layout-shift", {}).get("numericValue", 0), 3),
               "tbt_ms": round(a.get("total-blocking-time", {}).get("numericValue", 0)), "url": d.get("finalDisplayedUrl")}
    store("lighthouse", int(score >= 90), int(score < 90), details)


SUITES = {"load": suite_load, "spike": suite_spike, "stress": suite_stress, "soak": suite_soak,
          "integration": suite_integration, "ttft": suite_ttft, "db": suite_db, "tenant": suite_tenant,
          "ci": suite_ci, "deploy": suite_deploy, "scans": suite_scans}

if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "upload-unit":
        upload_unit(args[1])
    elif args and args[0] == "upload-playwright":
        upload_playwright(args[1], args[2] if len(args) > 2 else "ops-a11y")
    elif args and args[0] == "upload-lighthouse":
        upload_lighthouse(args[1])
    else:
        failed = False
        for name in args or list(SUITES):
            try:
                SUITES[name]()
            except Exception as e:
                failed = True
                store(name, 0, 1, {"error": f"{type(e).__name__}: {e}"[:300]})
        sys.exit(0)
