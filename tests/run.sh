#!/bin/sh
# Builds the site and runs the browser checks against it: every tool's main flow (outside services mocked,
# CSP enforced like the live .htaccess) in light and dark mode, then navigation, search, drawer, theme and links.
# Needs Node.js and Playwright with Chromium (npm i -g playwright && npx playwright install chromium).
set -e
cd "$(dirname "$0")/.."
python3 build.py
node tests/server.js dist 8790 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
node tests/tooltest.js http://localhost:8790 light
node tests/tooltest.js http://localhost:8790 dark
node tests/navtest.js http://localhost:8790 dist
node tests/webtest.js http://localhost:8790
