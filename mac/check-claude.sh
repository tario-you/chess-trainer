#!/bin/bash
# Stands in for Claude Code in the checks: it answers in Claude Code's own output format, a piece at a time, with the
# solution it was told in the question.
ask="$(cat)"
part() { printf '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"%s"}}}\n' "$1"; }
line="$(printf '%s\n' "$ask" | grep -m1 -E '^(Now you ask|The solution)' | tr -d '"\\')"
[ "$(printf '%s\n' "$ask" | grep -c '^Now you ask')" = 0 ] || line="$(printf '%s\n' "$ask" | grep -m1 '^Now you ask' | tr -d '"\\')"
sleep 0.4; part "A rook was loose, so the fork wins it.\n\n"
sleep 0.4; part "$line"
printf '{"type":"result","is_error":false,"result":"%s"}\n' "A rook was loose, so the fork wins it.\n\n$line"
