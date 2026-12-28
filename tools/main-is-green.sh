#!/usr/bin/env bash
# After a merge and before the next job: is `main` green? (owner's yes of 28/12/2026)
# Usage: tools/main-is-green.sh [commit=newest of main] [max-minutes=9]
# Waits until every check of the commit is finished, then says what is red: a failed check, the last nightly test,
# the last look at the website. Exit 0 = green, 1 = red (fix it first and tell the owner), 2 = not finished yet.
set -uo pipefail
REPO="${REPO:-gitproductshub/aangan}"
MAX_MIN="${2:-9}"
SHA=$(gh api "repos/$REPO/commits/${1:-main}" --jq .sha) || { echo "cannot read the commit"; exit 2; }
deadline=$(( $(date +%s) + MAX_MIN * 60 ))
stable=0
while :; do
  runs=$(gh api "repos/$REPO/commits/$SHA/check-runs?per_page=100" --jq '[.check_runs[]|{n:.name,s:.status,c:(.conclusion//"")}]') || exit 2
  stat=$(gh api "repos/$REPO/commits/$SHA/status" --jq '[.statuses[]|{n:(.context+" ("+(.description//"")+")"),s:(if .state=="pending" then "pending" else "completed" end),c:.state}]') || exit 2
  all=$(jq -n --argjson a "$runs" --argjson b "$stat" '$a+$b')
  left=$(jq '[.[]|select(.s!="completed")]|length' <<<"$all")
  # Twice the same: a check that starts a little later is not missed.
  if [ "$(jq length <<<"$all")" -gt 0 ] && [ "$left" -eq 0 ]; then stable=$((stable+1)); [ "$stable" -ge 2 ] && break; else stable=0; fi
  [ "$(date +%s)" -ge "$deadline" ] && { echo "NOT FINISHED: $left checks of ${SHA:0:7} still run. Look again later."; exit 2; }
  sleep 10
done
bad=$(jq -r '.[]|select(.c|IN("success","skipped","neutral")|not)|"  \(.n): \(.c)"' <<<"$all")
night=$(gh api "repos/$REPO/actions/workflows/nightly.yml/runs?branch=main&status=completed&per_page=1" \
  --jq '.workflow_runs[]|select(.conclusion!="success")|"  nightly test of \(.created_at[0:10]) on \(.head_sha[0:7]): \(.conclusion) \(.html_url)"') || exit 2
# The website itself (since 28/12/2026 on the test server): the "Website" check opens it after every version and every 3 hours.
live=$(gh api "repos/$REPO/actions/workflows/website.yml/runs?branch=main&status=completed&per_page=20" \
  --jq '[.workflow_runs[]|select(.conclusion|IN("cancelled","skipped")|not)][0]|select(. and .conclusion!="success")|"  website check of \(.created_at[0:16]): \(.conclusion) \(.html_url)"') || exit 2
if [ -n "$bad$night$live" ]; then echo "RED on main (${SHA:0:7}):"; printf '%s\n%s\n%s\n' "$bad" "$night" "$live" | grep .; exit 1; fi
echo "main is green: $(jq length <<<"$all") checks of ${SHA:0:7}, the last nightly test and the last look at the website."
