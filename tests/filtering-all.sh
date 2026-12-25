#!/bin/sh
# Run the filtering checks in three browsers at once.
code=0
for part in 1 2 3; do PART=$part/3 node tests/filtering.mjs > "${TMPDIR:-/tmp}/filtering-$part.log" 2>&1 & eval "pid$part=$!"; done
for part in 1 2 3; do eval "wait \$pid$part" || code=1; cat "${TMPDIR:-/tmp}/filtering-$part.log"; done
exit $code
