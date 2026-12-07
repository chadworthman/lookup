#!/bin/sh
# Serve this folder on 8785, plus the cache (4193) and its front door (8786) if it's checked out alongside.
cd "$(dirname "$0")/.." || exit 1
trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT
[ -x ../lookup-cache/tools/dev.sh ] && ../lookup-cache/tools/dev.sh &
python3 -m http.server 8785
