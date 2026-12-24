#!/bin/bash
# Plays the phone app in a simulator beside a hidden Mac app, both on a branch of this check alone in chess-progress: bash ios/check.sh [pictures folder]
# Near the Mac, with no key: progress both ways and an explanation. Then without the Mac: with no key it says so, with one it
# saves by itself (ios/door.py, this Mac's `gh`). Build the Mac app first: INSTALL=0 bash mac/build.sh
set -uo pipefail
cd "$(dirname "$0")/.."
out="${1:-ios/build/shots}"; mkdir -p "$out"; out="$(cd "$out" && pwd)"
source ~/her-ios/tools/sim-slot.sh; HER_SIM_FOR_HIM=1 sim_slot "Open Chess phone check"
python3 -I ios/link.py ios/build/check-link.json 127.0.0.1 47823
sim="$(xcrun simctl list devices available -j | python3 -I -c 'import json,sys
print(next(d["udid"] for v in json.load(sys.stdin)["devices"].values() for d in v if d["name"]=="her-slot1-iPhone-17-Pro"))')"
xcrun simctl bootstatus "$sim" -b >/dev/null & boot=$!
app="$(LINK=ios/build/check-link.json bash ios/build.sh sim)" || exit 1
repo="$(gh api user --jq .login)/chess-progress"; branch="check-phone-$$"; ref="repos/$repo/git/refs/heads/$branch"
main="$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)"
gh api -X DELETE "$ref" >/dev/null 2>&1; gh api "repos/$repo/git/refs" -f "ref=refs/heads/$branch" -f sha="$main" --jq .object.sha
CHECK_BRANCH="$branch" CHECK_LINK="$PWD/ios/build/check-link.json" ONLY=phone bash mac/check.sh "$out/mac" > /dev/null &
mac_away() { pkill -f "$out/mac/Check-phone.app" 2>/dev/null; }
python3 -I ios/door.py 8791 & door=$!
trap 'mac_away; kill $door; xcrun simctl shutdown "$sim"; gh api -X DELETE "$ref" >/dev/null 2>&1' EXIT
wait $boot
xcrun simctl uninstall "$sim" com.tarioyou.openchess.phone 2>/dev/null; xcrun simctl install "$sim" "$app"
bad=0
heard() { # what, in which file, for at most 90 s
  for _ in $(seq 1 450); do grep -qE "$1" "$2" 2>/dev/null && return; sleep 0.2; done
  echo "never came: $1"; cat "$2"; bad=1
}
part() { # its name, then what the app is started with
  local log="$out/$1.log" js; : > "$log"
  js="window.__part='$1';window.__tries=${tries:-0};$(cat ios/check-phone.js)"
  env SIMCTL_CHILD_CHECK_BRANCH="$branch" SIMCTL_CHILD_CHECK_JS="$js" "${@:2}" xcrun simctl launch --console-pty --terminate-running-process "$sim" com.tarioyou.openchess.phone > "$log" 2>&1 &
  heard "phone: (done|FAILED)" "$log"
  xcrun simctl io "$sim" screenshot "$out/phone-$1.png" 2>/dev/null
  sed -n "s/^phone:/$1:/p" "$log"; grep -q "phone: done" "$log" || bad=1
}
heard "ready with" "$out/mac/phone.log"
part near env
tries="$(sed -n 's/.*, \([0-9]*\) tries here.*/\1/p' "$out/near.log")"
heard "one played here is saved" "$out/mac/phone.log"
part back env
sed 's/^/the Mac: /' "$out/mac/phone.log"
mac_away
part away env
part key env SIMCTL_CHILD_GITHUB_API=http://127.0.0.1:8791/
echo "main: $(gh api "repos/$repo/commits/$main" --jq .commit.message)"
gh api "repos/$repo/compare/$main...$branch" --jq '.commits[] | "\(.sha[0:7]) \(.commit.message)"' | tee "$out/commits.txt"
[ "$(grep -c "from the phone" "$out/commits.txt")" -ge 2 ] || bad=1
exit $bad
