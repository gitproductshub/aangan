#!/usr/bin/env bash
# Merge a PR only when EVERY GitHub check (incl. Semgrep, gitleaks) is complete and green.
# Usage: tools/merge-when-green.sh <pr-number> [max-minutes=30]
# Any pending / failed / missing check = no merge (exit 1). Never merge by hand.
# One exception (owner, 28/12/2026), only until the website runs on Hostinger: Vercel's own red mark "Account is blocked."
# does not count. Any other red mark of Vercel, and every other check, still stops the merge.
set -uo pipefail
PR="${1:?usage: merge-when-green.sh <pr-number> [max-minutes]}"
MAX_MIN="${2:-30}"
REPO="${REPO:-gitproductshub/aangan}"
deadline=$(( $(date +%s) + MAX_MIN * 60 ))
stable=0; last=""
while :; do
  sha=$(gh api "repos/$REPO/pulls/$PR" --jq .head.sha) || { echo "cannot read PR"; exit 1; }
  runs=$(gh api "repos/$REPO/commits/$sha/check-runs?per_page=100" --jq '[.check_runs[]|{n:.name,s:.status,c:(.conclusion//"")}]')
  stat=$(gh api "repos/$REPO/commits/$sha/status" --jq '[.statuses[]|select((.context=="Vercel" and .state=="failure" and .description=="Account is blocked.")|not)|{n:.context,s:(if .state=="pending" then "in_progress" else "completed" end),c:(if .state=="success" then "success" else .state end)}]')
  all=$(jq -n --argjson a "$runs" --argjson b "$stat" '$a+$b')
  total=$(jq length <<<"$all")
  pending=$(jq '[.[]|select(.s!="completed")]|length' <<<"$all")
  bad=$(jq '[.[]|select(.s=="completed" and (.c|IN("success","skipped","neutral")|not))]|length' <<<"$all")
  if [ "$bad" -gt 0 ]; then
    # A push a moment ago: GitHub may still show the OLD commit. Look again before giving up on this commit.
    sleep 20
    now=$(gh api "repos/$REPO/pulls/$PR" --jq .head.sha) || exit 1
    [ "$now" != "$sha" ] && { stable=0; last=""; continue; }
    echo "FAILED checks, NOT merging:"; jq -r '.[]|select(.s=="completed" and (.c|IN("success","skipped","neutral")|not))|"  \(.n): \(.c)"' <<<"$all"; exit 1; fi
  if [ "$total" -gt 0 ] && [ "$pending" -eq 0 ]; then
    sig="$sha:$total"
    if [ "$sig" = "$last" ]; then stable=$((stable+1)); else stable=1; last="$sig"; fi
    # same full set, all green, on 3 polls in a row (late-registering checks cannot slip past)
    if [ "$stable" -ge 3 ]; then
      echo "All $total checks green on $sha. Merging."
      gh api -X PUT "repos/$REPO/pulls/$PR/merge" -f merge_method=squash -f sha="$sha" --jq .merged && exit 0
      echo "merge refused"; exit 1
    fi
  else stable=0; last=""; echo "waiting: $pending pending of $total"; fi
  [ "$(date +%s)" -ge "$deadline" ] && { echo "Timeout, NOT merging."; exit 1; }
  sleep 20
done
