#!/bin/bash
# Starts JarvisAI on a simulated iPhone 11 Pro and takes pictures of the first screen, light and dark. It fails when
# the app closes by itself. Used by .github/workflows/ios-personal.yml; it needs Xcode.
#
#   bash scripts/try-ios-app.sh path/to/JarvisAI.app folder-for-the-pictures
set -euo pipefail
app=$1
pictures=$2
mkdir -p "$pictures"
id=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")

phone=$(xcrun simctl create 'JarvisAI check' 'iPhone 11 Pro')
trap 'xcrun simctl delete "$phone" || true' EXIT
xcrun simctl bootstatus "$phone" -b
xcrun simctl install "$phone" "$app"

for look in light dark; do
  xcrun simctl ui "$phone" appearance "$look"
  # "com.example.app: 1234"
  process=$(xcrun simctl launch --terminate-running-process "$phone" "$id" | awk '{ print $NF }')
  sleep 30
  xcrun simctl io "$phone" screenshot "$pictures/first-screen-$look.png"
  if ! kill -0 "$process" 2> /dev/null; then
    echo "::error::The app closed by itself on the simulated iPhone ($look)."
    find "$HOME/Library/Logs/DiagnosticReports" -name "$(basename "$app" .app)*" -mmin -5 -exec cp {} "$pictures" \;
    exit 1
  fi
  echo "The app opened and was still running after 30 seconds ($look)."
done
