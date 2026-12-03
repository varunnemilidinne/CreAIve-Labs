#!/usr/bin/env bash
# Deploy to production only when the Release gate passed for this exact commit.
set -euo pipefail
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
if [ "$(git rev-parse origin/main)" != "$sha" ]; then echo "HEAD is not pushed to origin/main."; exit 1; fi
echo "Waiting for the Release gate on $sha ..."
for i in $(seq 1 90); do
  line=$(gh run list --workflow "Release gate" --commit "$sha" --limit 1 --json status,conclusion,databaseId -q '.[0] | "\(.status) \(.conclusion) \(.databaseId)"' 2>/dev/null || true)
  status=$(echo "$line" | cut -d' ' -f1); conclusion=$(echo "$line" | cut -d' ' -f2); id=$(echo "$line" | cut -d' ' -f3)
  if [ "$status" = "completed" ]; then
    if [ "$conclusion" = "success" ]; then
      # Deploy exactly the gated commit from a clean checkout, never the working folder.
      tmp=$(mktemp -d)
      git worktree add --detach "$tmp" "$sha" >/dev/null
      cp -R .vercel "$tmp/"
      echo "Release gate passed (run $id). Deploying $sha from a clean checkout."
      # 1. Staging: a production build with production settings, not yet serving the live domain.
      live=$(vercel ls creaivelabs-app --prod 2>/dev/null | grep -oE "https://[a-z0-9-]+\.vercel\.app" | head -1 || true)
      staged=$(cd "$tmp" && vercel deploy --prod --skip-domain --yes --env VERCEL_GIT_COMMIT_SHA="$sha" --build-env VERCEL_GIT_COMMIT_SHA="$sha" 2>/dev/null \
        | grep -oE "https://[a-z0-9-]+\.vercel\.app" | tail -1) || true
      git worktree remove --force "$tmp" >/dev/null 2>&1 || true
      [ -n "$staged" ] || { echo "Staged deploy failed."; exit 1; }
      echo "Staged: $staged"
      # 2. Smoke test the staged deployment (needs VERCEL_AUTOMATION_BYPASS_SECRET when deployment protection is on).
      if [ -n "${VERCEL_AUTOMATION_BYPASS_SECRET:-}" ]; then
        scripts/smoke.sh "$staged" "$VERCEL_AUTOMATION_BYPASS_SECRET" || { echo "Staged smoke test failed. Live site unchanged."; exit 1; }
      else
        echo "No VERCEL_AUTOMATION_BYPASS_SECRET: staged smoke test skipped; the live smoke test below still guards the release."
      fi
      # 3. Promote, then smoke test the live site; roll back automatically on failure.
      vercel promote "$staged" --yes >/dev/null
      sleep 10
      mode=$(vercel env ls production 2>/dev/null | grep -q "API_AUTH_MODE" && echo "${API_AUTH_MODE:-report}" || echo enforce)
      if ! API_AUTH_MODE="$mode" scripts/smoke.sh "https://app.creaivelabs.com"; then
        echo "Live smoke test failed. Rolling back to $live."
        [ -n "$live" ] && vercel rollback "$live" --yes >/dev/null
        exit 1
      fi
      echo "Released $sha: $staged is live and healthy."
      exit 0
    fi
    echo "Release gate $conclusion (run $id). Not deploying."; gh run view "$id" --log-failed | tail -40; exit 1
  fi
  sleep 20
done
echo "Release gate did not finish in time."; exit 1
