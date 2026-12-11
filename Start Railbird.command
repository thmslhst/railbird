#!/bin/bash
# Double-click this file to start Railbird (macOS).
# A Terminal window opens: keep it open while you work, close it to stop.

cd "$(dirname "$0")" || exit 1

# Finder-launched scripts get a minimal PATH: add the usual Node.js locations.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Railbird needs Node.js, which isn't installed on this Mac yet."
  echo "  Your browser will open the download page: install the LTS version,"
  echo "  then double-click 'Start Railbird' again."
  echo ""
  open "https://nodejs.org/en/download"
  read -n 1 -s -r -p "  Press any key to close this window."
  exit 1
fi

node scripts/launch.mjs
