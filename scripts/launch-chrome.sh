#!/usr/bin/env bash
set -euo pipefail

# 1. Gracefully quit any running Chrome instance
osascript -e 'quit app "Google Chrome"' 2>/dev/null || true
# 2. Force‑kill any stray Chrome processes
pkill -f "Google Chrome" 2>/dev/null || true

# 3. Wait until all Chrome processes have exited
while pgrep -f "Google Chrome" >/dev/null; do
  echo "Waiting for Chrome processes to terminate..."
  sleep 1
done

# 4. Define a dedicated persistent Chrome profile for AutoPitch
# We CANNOT use the default Chrome profile because modern macOS Chrome blocks --remote-debugging-port on it for security.
USER_DATA_DIR="$HOME/.autopitch-chrome-session"
PROFILE_DIR="Default"

# 5. Launch Chrome with remote debugging and the specified profile
echo "🚀 Launching Chrome with remote debugging on port 9222..."
open -n -a "Google Chrome" \
  --args \
  --remote-debugging-port=9222 \
  --user-data-dir="$USER_DATA_DIR" \
  --profile-directory="$PROFILE_DIR" \
  &

# 6. Give Chrome time to initialise the debugging socket
sleep 10

# 7. Verify that the debugging port is open
if lsof -i :9222 >/dev/null; then
  echo "✅ Chrome is ready on port 9222 (profile: $PROFILE_DIR)."
  exit 0
else
  echo "⚠️ Chrome did not expose port 9222. Ensure no other Chrome instances are running and try again."
  exit 1
fi
