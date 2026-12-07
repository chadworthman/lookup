#!/bin/sh
# Real-time screenshot: tools/shot.sh <url> <out.png> [ms=4000]
# Headless Chrome's --virtual-time-budget doesn't run canvas rAF animation
# faithfully (blank canvases), so this starts Chrome with a debugging port at
# 2x and lets rshot.mjs wait in real time before capturing.
url=$1; out=$2; ms=${3:-4000}
[ -n "$url" ] && [ -n "$out" ] || { echo "usage: $0 <url> <out.png> [ms]" >&2; exit 2; }
chrome=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
dir=$(mktemp -d)
"$chrome" --headless=new --remote-debugging-port=9333 --user-data-dir="$dir" \
  --window-size=${SIZE:-1400,900} --force-device-scale-factor=2 --hide-scrollbars about:blank >/dev/null 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null; wait $pid 2>/dev/null; rm -rf "$dir"' EXIT INT TERM
i=0; until curl -s http://127.0.0.1:9333/json/version >/dev/null; do i=$((i+1)); [ $i -gt 50 ] && { echo "chrome didn't start" >&2; exit 1; }; sleep 0.1; done
node "$(dirname "$0")/rshot.mjs" "$url" "$out" "$ms"
