#!/bin/bash
# Runs every test on a fresh database. Usage: tests/run-all.sh
cd "$(dirname "$0")"
fail=0
for t in sync.test.js todos.test.js folders.test.js badge.test.js stopwatch.test.js ties.test.js study.test.js studycards.test.js desktop.test.js storage.test.js resilience.test.js motion.test.js preview.test.js shoot.test.js app-features.test.js i18n.test.js multiday.test.js weekdays.test.js push-function.test.mjs; do
  ./start.sh > /dev/null || { echo "setup failed"; exit 1; }
  echo "== $t"
  if [[ $t == *.mjs ]]; then NODE_TLS_REJECT_UNAUTHORIZED=0 node --no-warnings --experimental-strip-types "$t" || fail=1
  else node "$t" || fail=1; fi
done
exit $fail
