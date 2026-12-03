#!/usr/bin/env bash
# Probes whether a site generated from a template, by a token holding only public_repo, as the "Edit in Infusion"
# extension holds, can be published by GitHub Pages from a workflow's deployment - see infusion-6's
# a-scratch/reports/github-pages-to-action.md, "New sites, made by the extension".
#
# Its questions:
#   - may Pages be enabled with {"build_type": "workflow"} by public_repo, before the site has any gh-pages?
#   - does the generated site's first run deploy, with the permissions its workflow declares, without the repository's
#     workflow permissions first being set to write - section 5 of site-inheritance.md took that as needed?
#
# Beforehand, by hand with normal credentials: make a public repository under your own account, e.g.
# wend-pages-template-test, holding only .github/workflows/probe.yml, a copy of probe.yml beside this script, and tick
# "Template repository" in its settings.
#
# Usage, with GH_TEST_TOKEN a classic token holding only public_repo:
#   bash probe-pages-workflow.sh [template-name] [site-name]
# defaulting to wend-pages-template-test and wend-pages-site-test, both beneath the token's own account.
#
# It CHANGES STATE ON GITHUB: it creates the public repository <site-name> from the template, enables its Pages, and
# commits one file to it, setting off its workflow. It deletes nothing - delete <site-name> by hand afterwards.
#
# Each response's headers and body are written to ./pages-probe-results/, and a summary table is printed at the end.

set -u

TEMPLATE="${1:-wend-pages-template-test}"
SITE="${2:-wend-pages-site-test}"
API="https://api.github.com"
OUT="pages-probe-results"

if [ -z "${GH_TEST_TOKEN:-}" ]; then
    echo "GH_TEST_TOKEN is not set" >&2
    exit 1
fi

mkdir -p "$OUT"
SUMMARY=""

# call <test id> <method> <path> [json body] - sets STATUS, SCOPES and ACCEPTED, and saves headers and body
call() {
    local id="$1" method="$2" path="$3" data="${4:-}"
    local args=(-sS -X "$method" -D "$OUT/$id.headers" -o "$OUT/$id.body" -w "%{http_code}"
        -H "Authorization: Bearer $GH_TEST_TOKEN"
        -H "Accept: application/vnd.github+json"
        -H "X-GitHub-Api-Version: 2022-11-28")
    if [ -n "$data" ]; then
        args+=(--data "$data")
    fi
    STATUS=$(curl "${args[@]}" "$API$path")
    SCOPES=$(grep -i '^x-oauth-scopes:' "$OUT/$id.headers" | cut -d: -f2- | tr -d '\r' | sed 's/^ *//')
    ACCEPTED=$(grep -i '^x-accepted-oauth-scopes:' "$OUT/$id.headers" | cut -d: -f2- | tr -d '\r' | sed 's/^ *//')
}

# record <test id> <expected> <description>
record() {
    local line
    line=$(printf "%-3s %-6s expect %-8s accepted=[%s]  %s" "$1" "$STATUS" "$2" "$ACCEPTED" "$3")
    echo "$line"
    SUMMARY="$SUMMARY$line"$'\n'
}

b64() {
    printf "%s" "$1" | base64 -w0
}

# field <test id> <name> - the first string or number value of the named field in a saved body
field() {
    sed -n "s/.*\"$2\": *\"\{0,1\}\([^\",]*\)\"\{0,1\}.*/\1/p" "$OUT/$1.body" | head -1
}

echo "== 0: the token"
call 0 GET /user
LOGIN=$(field 0 login)
record 0 200 "GET /user as '$LOGIN', token scopes=[$SCOPES]"
if [ "$STATUS" != "200" ]; then
    echo "Token rejected - stopping" >&2
    exit 1
fi
if [ "$SCOPES" != "public_repo" ]; then
    echo "Token's scopes are [$SCOPES], not exactly public_repo - stopping, since the results would mean nothing" >&2
    exit 1
fi

echo "== 1: generate $LOGIN/$SITE from $LOGIN/$TEMPLATE"
call 1 POST "/repos/$LOGIN/$TEMPLATE/generate" \
    "{\"owner\":\"$LOGIN\",\"name\":\"$SITE\",\"private\":false,\"include_all_branches\":false}"
record 1 201 "generate from template"
if [ "$STATUS" != "201" ]; then
    echo "Generation failed - see $OUT/1.body. A 404 may mean the template isn't ticked \"Template repository\". Stopping." >&2
    exit 1
fi
REPO="/repos/$LOGIN/$SITE"

echo "== 2: wait for main"
START=$(date +%s)
TRIES=0
STATUS=""
while [ "$STATUS" != "200" ] && [ "$TRIES" -lt 30 ]; do
    call 2 GET "$REPO/branches/main"
    if [ "$STATUS" != "200" ]; then
        sleep 2
    fi
    TRIES=$((TRIES + 1))
done
record 2 200 "main exists after $(( $(date +%s) - START ))s"

echo "== 3: enable Pages from the workflow's deployments, before any gh-pages exists"
call 3a POST "$REPO/pages" "{\"build_type\":\"workflow\"}"
record 3a 201 "enable Pages with build_type workflow"
call 3b GET "$REPO/pages"
record 3b 200 "Pages: build_type=$(field 3b build_type) url=$(field 3b html_url)"
PAGES_URL=$(field 3b html_url)

echo "== 4: the repository's default workflow permissions, left as they are"
call 4 GET "$REPO/actions/permissions/workflow"
record 4 200 "default workflow permissions: $(field 4 default_workflow_permissions)"

echo "== 5: the commit particular to the site, which sets off the workflow"
SITE_JSON='{"editing": "wend/editing.json"}'
call 5 PUT "$REPO/contents/wend.site.json" \
    "{\"message\":\"Probe: wend.site.json\",\"content\":\"$(b64 "$SITE_JSON")\"}"
record 5 201 "commit wend.site.json"

echo "== 6: wait for the workflow's runs to finish (up to 5 minutes)"
START=$(date +%s)
PENDING=1
while [ "$PENDING" -gt 0 ] && [ $(( $(date +%s) - START )) -lt 300 ]; do
    sleep 15
    call 6 GET "$REPO/actions/runs"
    PENDING=$(grep -c '"status": *"\(queued\|in_progress\|waiting\|pending\)"' "$OUT/6.body")
done
RUNS=$(field 6 total_count)
CONCLUSIONS=$(sed -n 's/.*"conclusion": *"\{0,1\}\([^",]*\)"\{0,1\}.*/\1/p' "$OUT/6.body" | tr '\n' ' ')
record 6 200 "runs: ${RUNS:-?}, conclusions, newest first: ${CONCLUSIONS:-none} - expect success for the commit's run"

echo "== 7: did the workflow push gh-pages?"
call 7 GET "$REPO/branches/gh-pages"
record 7 200 "gh-pages exists"

echo "== 8: is the deployed page served?"
if [ -n "$PAGES_URL" ]; then
    STATUS=$(curl -sS -o "$OUT/8.body" -w "%{http_code}" "${PAGES_URL}?t=$(date +%s)")
    ACCEPTED=""
    record 8 200 "GET $PAGES_URL: $(grep -o 'Deployed from [0-9a-f]*' "$OUT/8.body")"
else
    STATUS="-"
    ACCEPTED=""
    record 8 200 "no Pages URL to fetch"
fi

echo
echo "================ Summary ================"
printf "%s" "$SUMMARY"
echo
echo "Bodies and headers are in ./$OUT/"
echo "Look at the runs' logs on GitHub for any failure - the deploy job's especially. Then delete $LOGIN/$SITE by hand,"
echo "and the template if it's no longer wanted, and revoke the token."
