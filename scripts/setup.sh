#!/usr/bin/env bash
set -e

echo "Preparing Chrome with remote debugging..."
# 1. Kill and relaunch Chrome using the dedicated script
bash ./scripts/launch-chrome.sh

# 2. Wait a moment to ensure it's fully ready
sleep 2

# 3. Open the local app URL in Chrome
APP_URL="http://localhost:3000"
echo "Opening $APP_URL in Chrome..."
open -n -a "Google Chrome" "$APP_URL"
