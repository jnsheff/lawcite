#!/bin/sh
# Runs the lawcite tests and every module's own suite; fails unless each prints its success marker.
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc
fail=0
out=$("$JSC" test/bootstrap-jsc.js 2>&1); echo "$out" | tail -6
echo "$out" | grep -q '^bootstrap OK' || { echo "  ^^^ FAILED: bootstrap"; fail=1; }
out=$(python3 test/styles-check.py 2>&1); echo "$out" | tail -4
echo "$out" | grep -q "^styles OK" || { echo "  ^^^ FAILED: styles"; fail=1; }
echo "--- modules/phoenix (jsc -m)"
python3 build.py --combine >/dev/null || { echo "  ^^^ FAILED: combining modules/phoenix/lib"; exit 1; }
for t in "test-case-reporter-sync:case reporter sync tests passed" "test-module-loader:module loader regression tests passed" "test-schema-rendering:schema rendering tests passed" "test-abbrev-service:abbreviation regression tests passed" "test-prefs-ui:prefs ui tests passed" "test-client-patches:client patch tests passed"; do
  name=${t%%:*}; marker=${t#*:}
  out=$(cd modules/phoenix && "$JSC" -m scripts/$name.mjs 2>&1)
  if echo "$out" | grep -q "$marker"; then echo "ok   $name"; else echo "FAIL $name"; echo "$out" | grep -E "^FAIL|failed|Exception" | head -8; fail=1; fi
done
echo "--- modules/permacc"
out=$(cd modules/permacc && "$JSC" test/permacc-jsc.js 2>&1); echo "$out" | tail -4
echo "$out" | grep -q "^permacc OK" || { echo "  ^^^ FAILED: permacc"; fail=1; }
out=$(python3 modules/permacc/test/pane-check.py 2>&1); echo "$out" | tail -4
echo "$out" | grep -q "^pane OK" || { echo "  ^^^ FAILED: permacc pane"; fail=1; }
out=$(python3 test/pane-check.py 2>&1); echo "$out" | tail -4
echo "$out" | grep -q "^pane OK" || { echo "  ^^^ FAILED: lawcite pane"; fail=1; }
echo "--- modules/hicite";      (cd modules/hicite && sh test/run-all.sh) 2>&1 | tail -16 | tee /tmp/lawcite-hicite.out | tail -3
grep -q '^TESTS FAILED' /tmp/lawcite-hicite.out && fail=1
echo "--- modules/translators"; (cd modules/translators && sh test/run-all.sh) 2>&1 | tail -3 | tee /tmp/lawcite-translators.out
grep -q 'ALL TESTS PASSED' /tmp/lawcite-translators.out || fail=1
[ $fail = 0 ] && echo "LAWCITE: ALL TESTS PASSED" || { echo "LAWCITE: TESTS FAILED"; exit 1; }
