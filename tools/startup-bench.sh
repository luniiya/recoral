#!/usr/bin/env bash
# Cold-start benchmark for the recoral Android app on a connected device or
# emulator. Does N force-stop + launch cycles and prints the median (and
# min/max) of each startup mark, in ms since the app process started.
#
# Marks come from two places, both logged as absolute epoch millis:
#   - MainActivity.java (tag RecoralStartup): process-start, activity-create,
#     bridge-created
#   - web/src/lib/startupMark.ts + index.html (Capacitor/Console, debug APK
#     only): html, bundle-start, modules-evaluated, first-commit, first-paint,
#     list-painted
# plus am start -W's TotalTime and WaitTime (intent to first Activity frame).
#
# Usage: tools/startup-bench.sh [runs=8] [settle-seconds=2]
# Never clears app data, it only force-stops and relaunches.

set -euo pipefail

export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$HOME/Android/Sdk-avd}"
ADB="$ANDROID_SDK_ROOT/platform-tools/adb"
PACKAGE="com.recoral.app"
RUNS="${1:-8}"
SETTLE="${2:-2}"
LAST_MARK="list-painted"
TIMEOUT_S=15

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

for i in $(seq 1 "$RUNS"); do
	"$ADB" shell am force-stop "$PACKAGE"
	sleep "$SETTLE"
	"$ADB" logcat -c
	"$ADB" shell am start -W -n "$PACKAGE/.MainActivity" >"$tmp/am-$i.txt"
	# Wait for the last mark (or give up after TIMEOUT_S, e.g. an empty list
	# never logs list-painted).
	for _ in $(seq 1 $((TIMEOUT_S * 4))); do
		if "$ADB" logcat -d -s "Capacitor/Console:*" | grep -q "\[startup\] $LAST_MARK "; then
			break
		fi
		sleep 0.25
	done
	sleep 0.5
	"$ADB" logcat -d -s "Capacitor/Console:*" "RecoralStartup:*" >"$tmp/log-$i.txt"
	printf "run %d/%d done\n" "$i" "$RUNS" >&2
done

python3 - "$tmp" "$RUNS" <<'PY'
import re, statistics, sys
tmp, runs = sys.argv[1], int(sys.argv[2])
order = ["activity-create", "bridge-created", "html", "bundle-start",
         "modules-evaluated", "first-commit", "first-paint", "list-painted"]
values = {}
for i in range(1, runs + 1):
    am = open(f"{tmp}/am-{i}.txt").read()
    for key in ("TotalTime", "WaitTime"):
        m = re.search(rf"{key}: (\d+)", am)
        if m:
            values.setdefault(f"am {key}", []).append(int(m.group(1)))
    marks = {}
    for line in open(f"{tmp}/log-{i}.txt", errors="replace"):
        m = re.search(r"\[startup\] ([\w-]+) (\d+)", line)
        if m and m.group(1) not in marks:
            marks[m.group(1)] = int(m.group(2))
    start = marks.get("process-start")
    if start is None:
        print(f"run {i}: no process-start mark, skipped", file=sys.stderr)
        continue
    for name, t in marks.items():
        if name != "process-start":
            values.setdefault(name, []).append(t - start)
names = ["am TotalTime", "am WaitTime"] + order + sorted(
    k for k in values if k not in order and not k.startswith("am "))
print(f"{'mark':<20} {'median':>7} {'min':>7} {'max':>7}  n")
for name in names:
    v = values.get(name)
    if not v:
        continue
    print(f"{name:<20} {statistics.median(v):>7.0f} {min(v):>7} {max(v):>7}  {len(v)}")
print("(marks are ms since process start; am times are ms since the launch intent)")
PY
