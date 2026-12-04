#!/bin/bash
# Roomora: double-click to start on a Mac. Keep the Terminal window open while you use it.
cd "$(dirname "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

finish() {
  read -r -p "Press Enter to close this window." _
  exit "$1"
}

if ! command -v node >/dev/null 2>&1; then
  echo "Roomora needs Node.js, which isn't installed."
  echo "Install the LTS version from https://nodejs.org, then double-click this file again."
  open "https://nodejs.org/en/download" >/dev/null 2>&1
  finish 1
fi

if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'; then
  echo "Your Node.js $(node --version) is too old. Roomora needs 22.12 or newer."
  echo "Install the LTS version from https://nodejs.org, then double-click this file again."
  open "https://nodejs.org/en/download" >/dev/null 2>&1
  finish 1
fi

if [ ! -f node_modules/.package-lock.json ]; then
  echo "Installing Roomora. This takes a few minutes the first time and needs the internet..."
  echo
  if ! npm install; then
    echo
    echo "The install failed. Check your internet connection, then double-click this file again."
    finish 1
  fi
fi

echo
echo "  1  Open it on this computer"
echo "  2  Also open it on my phone, to try AR (phone and computer on the same Wi-Fi)"
echo
read -r -p "Type 1 or 2, then press Enter: " mode
echo

if [ "$mode" = "2" ]; then
  echo "On this COMPUTER, open the \"Network\" address shown below (https://192.168...:5173)."
  echo "Then open a product, click \"View in your room\" and scan the QR code with your phone."
  echo "Browsers warn that the connection isn't private: that's expected here, continue anyway."
  echo "Keep this window open while you use Roomora. Close it to stop."
  echo
  npm run dev:https
else
  echo "Opening http://localhost:5173 in your browser..."
  echo "Keep this window open while you use Roomora. Close it to stop."
  echo
  npm run dev -- --open
fi
finish 0
