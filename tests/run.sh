#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Run only in the isolated GNOME test container with the headless session helper.
# FILTER=<extended regex> runs only the Shell test groups with a matching test
# title (tests/shell/lib.sh:run_unit); the unit tests above them always run.
set -euo pipefail
cd "$(dirname "$0")/.."
session=${GNOME_SESSION_HELPER:-/s/gnome-session.sh}
[[ -f $session ]] || { echo "Missing headless session helper: $session" >&2; exit 1; }
export HOME
HOME=$(mktemp -d)
trap 'rm -r -- "$HOME"' EXIT
export OUT_DIR="$HOME/out" UUID=simple-taskbar@sultech
python3 tools/generate-schemas.py schemas
glib-compile-schemas --strict schemas
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/migration.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/builtinSets.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/originalSets.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/stateStyles.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/stateInheritance.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/touchedEffect.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/barNormalLook.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/hoverBlurMode.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/styleChangesOnce.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/folderIconPosition.js
gjs -m tests/iconContentBounds.js
gjs -m tests/iconOutline.js
shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
GI_TYPELIB_PATH="$shell_lib/girepository-1.0" LD_LIBRARY_PATH="$shell_lib" gjs -m tests/preview.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/captureWaitsForChange.js
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/sizeFit.js
for catalog in po/*.po; do
    msgfmt --check -o /dev/null "$catalog"
done
./package.sh "$HOME"
dest="$HOME/.local/share/gnome-shell/extensions/$UUID"
python3 -m zipfile -e "$HOME/$UUID.shell-extension.zip" "$dest"
glib-compile-schemas --strict "$dest/schemas"
# Without the GNOME display manager Shell warns once, with a banner at its first
# start, that the screen cannot lock; this file says it already has. A short
# session could stop while that banner closes, and Shell then logs errors of its
# own (dateMenu.js: this._settings is null), with or without the extension.
touch "$HOME/.local/share/gnome-shell/lock-warning-shown"
# Forty plain apps give the app grid scroll test a folder and a grid past one page.
apps="$HOME/.local/share/applications"
mkdir -p "$apps"
for i in $(seq -w 1 40); do
    printf '[Desktop Entry]\nType=Application\nName=Test App %s\nExec=true\nIcon=application-x-executable\n' "$i" >"$apps/simple-taskbar-test-$i.desktop"
done
# The Shell tests run in SHARDS headless sessions side by side (default
# three), each with its own home, runtime directory and log; every unit
# starts from the settings of a fresh install, so tests/shell.sh can split
# its list (SHARD=<k>/<n>). With FILTER set, or SHARDS=1, one session runs
# them all. The 1380 s limit stays under the 1500 s of the gate's container
# (about 15 s go before the sessions start).
shards=${SHARDS:-3}
[[ -z ${FILTER:-} ]] || shards=1
declare -A shard_of=()
# start_shard <shard> <attempt>: a session of its own, in the background.
start_shard() {
    local home="$HOME/shard$1-$2"
    mkdir -p "$home/.local/share"
    cp -r "$HOME/.local/share/gnome-shell" "$apps" "$home/.local/share/"
    HOME=$home XDG_RUNTIME_DIR="$home/runtime" XDG_DATA_HOME="$home/.local/share" \
        OUT_DIR="$home/out" SHARD="$1/$shards" UNITS_RAN="$home/units" HANG_REPORT="$home/hang" \
        SESSION_TIMEOUT=${SESSION_TIMEOUT:-1380} \
        bash "$session" bash tests/shell.sh >"$home/output" 2>"$home/shell.log" &
    shard_of[$!]="$1 $2"
}
# The mode switches take minutes, so they run beside the sessions, at the
# lowest priority; a FILTER run, for a quick look at a few groups, leaves
# them out.
mode_switches=
if [[ -z ${FILTER:-} ]]; then
    GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" nice -n 19 gjs -m tests/modeSwitchKeepsSet.js >"$HOME/mode-switches" 2>&1 &
    mode_switches=$!
fi
for ((shard = 1; shard <= shards; shard++)); do
    start_shard "$shard" 1
done
failed=0
# As each session ends, print its output and checks as one block, every line
# led by its shard. A shard whose Shell hung in the known GJS/dconf deadlock
# (tests/shell/lib.sh:shell_hang; Shell does it without the extension too)
# runs once more in a new session; any other failure, or a second hang,
# fails the run.
while ((${#shard_of[@]})); do
    status=0
    wait -n -p ended "${!shard_of[@]}" || status=$?
    read -r shard attempt <<<"${shard_of[$ended]}"
    unset "shard_of[$ended]"
    home="$HOME/shard$shard-$attempt"
    report="$home/report"
    echo "exit $status (session $attempt)" >"$report"
    cat "$home/output" >>"$report"
    if ((status)); then
        # What Shell logs while it stops after a failure can push the
        # failure itself out of the tail.
        grep -E '^(Failed|FAILED|Error)' "$home/shell.log" >>"$report" || :
        tail -60 "$home/shell.log" >>"$report"
        [[ ! -f $home/hang ]] || cat "$home/hang" >>"$report"
    fi
    if grep -E 'JS ERROR|Gjs-CRITICAL|clutter_actor_get_stage|ClutterKeyController.*not attached|Overwriting existing binding of keysym ff09' "$home/shell.log" >>"$report"; then
        status=1 logged=1
    else
        logged=0
    fi
    if [[ -f $home/units ]]; then
        sed "s/^/unit /" "$home/units" >>"$report"
        echo "ran $(wc -l <"$home/units") units in $(awk '{ s += $1 } END { print s + 0 }' "$home/units") s" >>"$report"
    fi
    # A hang lets the shard run again only when its log is clean.
    if ((status && attempt == 1 && !logged)) && [[ -f $home/hang ]] &&
        head -1 "$home/hang" | grep -q ': known GJS/dconf deadlock, in '; then
        echo "KNOWN GJS/DCONF DEADLOCK after unit \"$(tail -1 "$home/units" 2>/dev/null | cut -d' ' -f2-)\": running this shard again, once, in a new session" >>"$report"
        # Only the units of the session that ends the shard count.
        mv "$home/units" "$home/units-hung" 2>/dev/null || :
        start_shard "$shard" 2
    elif ((status)); then
        failed=1
    fi
    sed "s|^|[shard $shard/$shards] |" "$report" >&2
done
if [[ -n $mode_switches ]]; then
    status=0
    wait "$mode_switches" || status=$?
    sed 's/^/[mode switches] /' "$HOME/mode-switches" >&2
    if ((status)); then
        echo "[mode switches] FAILED (exit $status): \"tests/modeSwitchKeepsSet.js\"" >&2
        failed=1
    fi
fi
# Every unit once: the shards together ran exactly the whole list.
# (The image has no diff: count each unit of the list, then subtract the
# runs.)
if ! awk 'FNR == NR { wanted[$0]++; next } { sub(/^[0-9]+ /, ""); wanted[$0]-- }
    END { for (unit in wanted) if (wanted[unit]) { bad = 1
        print (wanted[unit] > 0 ? "not run: " : "run more than once: ") unit } exit bad }' \
    <(bash tests/shell.sh --units) <(cat "$HOME"/shard*-*/units 2>/dev/null) >&2; then
    echo 'The shards did not run each unit of tests/shell.sh exactly once.' >&2
    failed=1
fi
exit "$failed"
