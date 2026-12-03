#!/bin/bash

BASE="https://app.creaivelabs.com"
SUPABASE_URL="${SUPABASE_URL:-https://wsomjwuiikueipempfiv.supabase.co}"
ANON_KEY="${SUPABASE_ANON_KEY}"

# Credentials — must be set as GitHub secrets (TEST_EMAIL, TEST_PASSWORD)
EMAIL="${TEST_EMAIL}"
PASSWORD="${TEST_PASSWORD}"

if [ -z "$EMAIL" ] || [ -z "$PASSWORD" ]; then
  echo "× TEST_EMAIL and TEST_PASSWORD must be set as environment variables"
  exit 1
fi

if [ -z "$ANON_KEY" ]; then
  echo "× SUPABASE_ANON_KEY must be set as an environment variable"
  exit 1
fi

#  Auto-login 
echo "Logging in as $EMAIL..."
AUTH=$(curl -s -X POST "$SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")

TOKEN=$(echo "$AUTH" | grep -o '"access_token":"[^"]*"' | cut -d'"' -f4)

if [ -z "$TOKEN" ]; then
  echo "× Login failed — check your password"
  echo "  Response: $AUTH"
  exit 1
fi

echo " Got token: ${TOKEN:0:30}..."
echo ""
echo "Testing AI routes..."
echo ""

PASS=0
FAIL=0

check() {
  local route=$1
  local body=${2:-'{"test":true}'}
  local status
  status=$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST "$BASE/api/$route" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $TOKEN" \
    -d "$body")

  if [ "$status" -eq 200 ] || [ "$status" -eq 400 ]; then
    echo " $route ($status)"
    PASS=$((PASS + 1))
  elif [ "$status" -eq 401 ]; then
    echo "× $route ($status) — AUTH FAILED"
    FAIL=$((FAIL + 1))
  elif [ "$status" -eq 404 ]; then
    echo "× $route ($status) — ROUTE NOT FOUND"
    FAIL=$((FAIL + 1))
  elif [ "$status" -eq 500 ]; then
    echo "× $route ($status) — SERVER ERROR"
    FAIL=$((FAIL + 1))
  else
    echo "? $route ($status) — UNEXPECTED"
    FAIL=$((FAIL + 1))
  fi
}

# AI / Brain routes
check "ai/review-reply"          '{"review":"Great service!","businessName":"Test"}'
check "ai/call-insight"          '{"transcript":"Hello, I want to book a table."}'
check "brain/briefing"           '{}'
check "brain/proactive-outreach" '{}'
check "brain/retention"          '{}'
check "brain/voice-of-market"    '{}'

# Caption / marketing generators
check "restaurant/generate-caption"   '{"prompt":"lunch special"}'
check "restaurant/generate-marketing" '{"prompt":"weekend promo"}'
check "landscaping/generate-caption"  '{"prompt":"spring cleanup"}'
check "grooming/generate-caption"     '{"prompt":"summer deal"}'
check "contractor/generate-caption"   '{"prompt":"roof repair"}'
check "client/generate-caption"       '{"prompt":"new offer"}'
check "smart-post/generate"           '{"prompt":"test post"}'
check "listings/generate"             '{"businessName":"Test Biz","category":"restaurant"}'

# Heavy routes (opus — these may be slow)
check "expenses/scan"  '{"test":true}'
check "prep/sheet"     '{"test":true}'

echo ""
echo ""
echo "Results: $PASS passed, $FAIL failed"
if [ "$FAIL" -eq 0 ]; then
  echo "All routes OK!"
else
  echo "Fix the broken routes above."
fi
