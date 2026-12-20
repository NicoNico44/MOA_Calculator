#!/bin/sh
# Run the ballistics engine tests with the JavaScriptCore shell built into macOS.
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
[ -x "$JSC" ] || JSC="$(command -v jsc)"
exec "$JSC" -m tests/run.mjs
