#!/bin/bash
# Plays the phone app in a simulator and reads what it saved on GitHub: bash ios/check.sh [pictures folder]
# On the branch "check" of chess-progress, through this Mac's `gh`: the simulator is given no key.
set -uo pipefail
cd "$(dirname "$0")/.."
out="${1:-ios/build/shots}"; mkdir -p "$out"
source ~/her-ios/tools/sim-slot.sh; HER_SIM_FOR_HIM=1 sim_slot "Open Chess phone check"
app="$(bash ios/build.sh sim)" || exit 1
repo="$(gh api user --jq .login)/chess-progress"; ref="repos/$repo/git/refs/heads/check"
main="$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)"
gh api -X DELETE "$ref" >/dev/null 2>&1; gh api "repos/$repo/git/refs" -f ref=refs/heads/check -f sha="$main" --jq .object.sha
python3 -I ios/door.py 8791 & door=$!
sim="$(xcrun simctl list devices available -j | python3 -I -c 'import json,sys
print(next(d["udid"] for v in json.load(sys.stdin)["devices"].values() for d in v if d["name"]=="her-slot1-iPhone-17-Pro"))')"
trap 'kill $door; xcrun simctl shutdown "$sim"; gh api -X DELETE "$ref" >/dev/null 2>&1' EXIT
xcrun simctl bootstatus "$sim" -b >/dev/null
xcrun simctl uninstall "$sim" com.tarioyou.openchess.phone 2>/dev/null; xcrun simctl install "$sim" "$app"
start() { env SIMCTL_CHILD_CHECK_BRANCH=check "$@" xcrun simctl launch --terminate-running-process "$sim" com.tarioyou.openchess.phone >/dev/null; }
start env; sleep 5; xcrun simctl io "$sim" screenshot "$out/phone-connect.png" 2>/dev/null
js="const b=t=>[...document.querySelectorAll('main button')].find(b=>b.innerText.trim().startsWith(t)&&!b.disabled);let n=0;const i=setInterval(()=>{if(++n<20||!b('Show solution'))return;clearInterval(i);b('Show solution').click()},400)"
start env SIMCTL_CHILD_GITHUB_API=http://127.0.0.1:8791/ SIMCTL_CHILD_CHECK_JS="$js"
sleep 7; xcrun simctl io "$sim" screenshot "$out/phone-train.png" 2>/dev/null
for _ in $(seq 1 25); do now="$(gh api "$ref" --jq .object.sha)"; [ "$now" != "$main" ] && break; sleep 1; done
xcrun simctl io "$sim" screenshot "$out/phone-done.png" 2>/dev/null
echo "main: $(gh api "repos/$repo/commits/$main" --jq .commit.message)"; echo "phone: $(gh api "repos/$repo/commits/$now" --jq .commit.message)"
gh api "repos/$repo/compare/$main...$now" --jq '.files[] | "\(.filename) +\(.additions) -\(.deletions)"'
[ "$now" != "$main" ]
