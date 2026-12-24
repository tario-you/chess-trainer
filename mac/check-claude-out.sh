#!/bin/bash
# A Claude Code nobody is signed in to, as it answers: for the check of what the page says then.
cat >/dev/null
echo '{"type":"result","is_error":true,"result":"Failed to authenticate: OAuth session expired and could not be refreshed"}'
exit 1
