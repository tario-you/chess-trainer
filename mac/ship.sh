#!/bin/bash
# One change into the app he plays, in about a minute: bash mac/ship.sh "Each sidebar" (or a window of mac/check.sh: github)
# Builds it, plays the one screen that changed, pushes what is committed and installs it. Every other screen is
# played after, in the background; what that finds is the next change, never a wait for this one.
set -uo pipefail
cd "$(dirname "$0")/.."
step="${1:?the screen that changed, as mac/check-keys.js names it}"; t=$SECONDS; out="${2:-mac/shots}"; mkdir -p "$out"
export PATH="$HOME/.nvm/versions/node/v24.19.0/bin:$PATH"
[ -z "$(git status --porcelain)" ] || { echo "commit first"; exit 1; }
INSTALL=0 bash mac/build.sh > "$out/build.log" 2>&1 & b=$!
npx vitest run > "$out/tests.log" 2>&1 & v=$!
wait $b || { tail -20 "$out/build.log"; exit 1; }; echo "built $((SECONDS - t)) s"
case "$step" in
  play | rest | github) ONLY="$step" bash mac/check.sh "$out" | tail -5; [ "${PIPESTATUS[0]}" = 0 ] || exit 1 ;;
  *)
    ONLY=keys STEP="$step" bash mac/check.sh "$out" | grep -E "ok |FAILED|errors"; [ "${PIPESTATUS[0]}" = 0 ] || exit 1
    grep -q "^ok" "$out/keys.log" || { echo "no screen is called $step"; exit 1; } ;;
esac
wait $v || { grep -E "FAIL|Error" "$out/tests.log" | head; exit 1; }
git push -q origin HEAD:main && echo "played, tested and pushed $((SECONDS - t)) s"
run() { node "$HOME/her-team/tools/waiter.mjs" "$1-$(git rev-parse --short HEAD)" -- bash "${@:2}" > "$out/$1.log" 2>&1 & disown; }
run chess-install mac/install.sh
run chess-all mac/check.sh mac/shots/all
echo "installs once another app is in front: $out/chess-install.log; every screen: $out/chess-all.log"
