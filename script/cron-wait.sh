#!/bin/sh
# Live server only: delays a cron job's start by $1 seconds, so jobs scheduled
# for the same minute don't all load at once in the app's container.
[ "$NODE_ENV" = production ] || exit 0
echo "[Cron] Staggered start: waiting ${1}s"
sleep "$1"
