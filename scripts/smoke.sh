#!/usr/bin/env bash
# Checks a deployed site, and with a build directory also that the site serves that build:
#   ./scripts/smoke.sh https://cuegenerator.net [apps/svelte/public]
# Both Hosting workflows end with it. A release takes a while to reach every edge, and until then a visitor (and this
# script) can still get the previous one, so a failed round is tried again for up to 5 minutes. Hence the build
# directory: without it, one answer from a healthy previous release would pass a broken new one.
set -euo pipefail

site=${1:?usage: smoke.sh <https://site> [build directory]}
site=${site%/}
build=${2:-}
deadline=$((SECONDS + ${SMOKE_SECONDS:-300}))
get=(curl -fsS --proto '=https' --max-time 10)

header() { "${get[@]}" -o /dev/null -D - "$site$1" | tr -d '\r' | grep -i "^cache-control:.*$2" >/dev/null; }
# the hashed files a page names: they tell one build from another
assets() { grep -oE '_app/immutable/[A-Za-z0-9_./-]+' | sort -u; }

# `set -e` does not work in a function whose result is tested, so each check in it says what is wrong and returns.
round() {
  local page file served missing
  for page in / /help; do
    # the pages are revalidated on every load, so a release reaches a browser that has the old ones
    header "$page" no-cache || { echo "$page: no answer, or not served no-cache"; return 1; }
    [[ -n "$build" ]] || continue
    file=$build/index.html
    [[ "$page" == / ]] || file=$build$page.html
    served=$("${get[@]}" "$site$page" | assets) || { echo "$page: no answer, or no build files in it"; return 1; }
    [[ "$served" == "$(assets <"$file")" ]] || { echo "$page: not the page of this build"; return 1; }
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

# a wrong path must not look like a site that is behind
for page in index help; do
  if [[ -n "$build" ]] && ! assets <"$build/$page.html" >/dev/null; then
    echo "::error::$build/$page.html: missing, or names no build files"
    exit 1
  fi
done

until problem=$(round); do
  echo "$problem"
  if ((SECONDS >= deadline)); then
    echo "::error::$site: $problem"
    exit 1
  fi
  sleep 10
done
echo "$site: ok"
