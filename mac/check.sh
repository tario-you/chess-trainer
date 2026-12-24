#!/bin/bash
# Plays the built web files in the real web view, unseen and silent: bash mac/check.sh [pictures folder]
# Four windows at once, each an app of its own with its own storage: the trainer, the puzzle screens, the other
# boards, and progress on GitHub (on a branch of its own in chess-progress, removed again). ONLY="play keys" picks some,
# STEP="Each sidebar" one screen of keys and rest.
set -uo pipefail
cd "$(dirname "$0")/.."
out="${1:-mac/build/shots}"; mkdir -p "$out"; out="$(cd "$out" && pwd)"
bin="mac/build/check-bin"
# apps and storage of this run's own: another build or check may start while it plays
tag="$(echo "$out" | cksum | cut -d" " -f1)"
# no question of a check reaches the real one
export CHECK_CLAUDE="$PWD/mac/check-claude.sh"
[ -x "$bin" ] || { echo "build first: INSTALL=0 bash mac/build.sh"; exit 1; }
ready() { # name: an app of its own, as on a first launch
  local app="$out/Check-$1.app" id="com.tarioyou.openchess.check.$1$tag"
  rm -rf "$app"; mkdir -p "$app/Contents/MacOS"
  cp -Rc "mac/build/Open Chess.app/Contents/Resources" "$app/Contents/Resources"
  sed "s/com.tarioyou.openchess/$id/; s/>OpenChess</>Check</" "mac/build/Open Chess.app/Contents/Info.plist" > "$app/Contents/Info.plist"
  cp "$bin" "$app/Contents/MacOS/Check"
  codesign --force --sign - "$app" 2>/dev/null
  empty "$1"
}
empty() { rm -rf ~/Library/WebKit/com.tarioyou.openchess.check."$1$tag" ~/Library/Caches/com.tarioyou.openchess.check."$1$tag"; }
run() { "$out/Check-$1.app/Contents/MacOS/Check" "mac/$2.js" "$out"; }
play() { ready play; run play check && run play check-restart; }
keys() { ready keys; PART=puzzles run keys check-keys; }
rest() { ready rest; CHECK_CLAUDE="$PWD/mac/check-claude-out.sh" PART=rest run rest check-keys; }
github() {
  ready github
  local at; at="repos/$(gh api user --jq .login)/chess-progress/git/refs/heads/check$tag"
  gh api -X DELETE "$at" >/dev/null 2>&1
  export CHECK_BRANCH="check$tag"
  PART=first run github check-github && { empty github; PART=second run github check-github; }
  local code=$?
  gh api -X DELETE "$at" >/dev/null 2>&1
  return $code
}
# the Mac beside the phone of ios/check.sh, which names the key and the branch and ends it
phone() { ready phone; run phone check-phone; }
bad=0; pids=(); names=(${ONLY:-play keys rest github})
for n in "${names[@]}"; do "$n" > "$out/$n.log" 2>&1 & pids+=($!); done
for i in "${!pids[@]}"; do
  wait "${pids[$i]}" && code=0 || code=$?
  sed "s/^/${names[$i]}: /" "$out/${names[$i]}.log"
  echo "${names[$i]}: exit $code"
  [ "$code" = 0 ] || bad=1
  empty "${names[$i]}"; rm -rf "${out:?}/Check-${names[$i]}.app"
done
exit $bad
