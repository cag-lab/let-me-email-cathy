#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is not installed. Install Node.js 18+ first."
  exit 1
fi

echo "Installing dependencies..."
npm install

echo "Starting Dataset Explorer..."
npm run dev &
DEV_PID=$!

cleanup() {
  if kill -0 "$DEV_PID" >/dev/null 2>&1; then
    kill "$DEV_PID" >/dev/null 2>&1 || true
  fi
}

trap cleanup EXIT INT TERM

APP_URL="http://localhost:5173"

echo "Waiting for Vite server at $APP_URL..."
for _ in {1..60}; do
  if curl -fsS "$APP_URL" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if command -v open >/dev/null 2>&1; then
  open "$APP_URL"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$APP_URL"
elif command -v start >/dev/null 2>&1; then
  start "$APP_URL"
else
  echo "Could not auto-open browser. Open this URL manually: $APP_URL"
fi

echo "Dataset Explorer is running. Press Ctrl+C to stop."
wait "$DEV_PID"

