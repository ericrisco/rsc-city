#!/usr/bin/env bash
# The checks of this repository in one command: build, tests, and the server starting for real.
# CI runs the same tests; whoever changes the code (a person or an agent) runs this before a pull request.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d node_modules ] || { echo "Dependencies are missing: run npm ci first." >&2; exit 1; }

echo "▸ build and tests"
npm test

echo "▸ the server starts and answers"
port="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
home="$(mktemp -d)"
HOME="$home" node server/index.mjs --no-open --port "$port" >"$home/log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; rm -rf "$home"' EXIT
for _ in $(seq 1 40); do
  if PORT="$port" node -e 'fetch(`http://127.0.0.1:${process.env.PORT}/`).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))'; then
    echo "✓ verify passed"
    exit 0
  fi
  kill -0 "$server" 2>/dev/null || break
  sleep 0.5
done
echo "The server did not answer:" >&2
cat "$home/log" >&2
exit 1
