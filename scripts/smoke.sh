#!/usr/bin/env bash
# Checks a deployed site: ./scripts/smoke.sh https://cuegenerator.net
# Both Hosting workflows end with it. A release takes a while to reach every edge, and until then a visitor (and this
# script) can still get the previous one, so a failed round is tried again for up to 5 minutes.
set -euo pipefail

site=${1:?usage: smoke.sh <https://site>}
site=${site%/}
rounds=${SMOKE_ROUNDS:-30}
get=(curl -fsS --proto '=https' --max-time 10)

# `set -e` does not work in a function whose result is tested, so each check in it says what is wrong and returns.
header() { "${get[@]}" -o /dev/null -D - "$site$1" | tr -d '\r' | grep -i "^cache-control:.*$2" >/dev/null; }

round() {
  local page missing
  # the pages are revalidated on every load, so a release reaches a browser that has the old ones
  for page in / /help; do
    header "$page" no-cache || { echo "$page: no answer, or not served no-cache"; return 1; }
  done
  # a missing build file is a 404, not the page under that file's address, and the 404 is not kept for the year a real
  # file there is (both from firebase.json)
  missing=$(curl -sS --max-time 10 -o /dev/null -D - "$site/_app/immutable/missing.js") || { echo 'missing build file: no answer'; return 1; }
  grep -qE '^HTTP/[0-9.]+ 404' <<<"$missing" || { echo 'missing build file: not a 404'; return 1; }
  if grep -qi '^cache-control:.*immutable' <<<"$missing"; then echo 'missing build file: its 404 is immutable'; return 1; fi
  # the API function behind the /api rewrite, with its own header: a rule in firebase.json replaces what it sends
  "${get[@]}" "$site/api/health" | jq -e '.ok == true' >/dev/null 2>&1 || { echo '/api/health: not ok'; return 1; }
  header /api/health no-store || { echo "/api/health: the API's no-store does not arrive"; return 1; }
}

for ((i = 1; i <= rounds; i++)); do
  if problem=$(round); then
    echo "$site: ok"
    exit 0
  fi
  echo "round $i of $rounds: $problem"
  ((i == rounds)) || sleep 10
done
echo "::error::$site: $problem"
exit 1
