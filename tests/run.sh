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
GSETTINGS_SCHEMA_DIR="$PWD/schemas" GSETTINGS_BACKEND=memory gjs -m tests/folderIconPosition.js
gjs -m tests/iconContentBounds.js
shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
GI_TYPELIB_PATH="$shell_lib/girepository-1.0" LD_LIBRARY_PATH="$shell_lib" gjs -m tests/preview.js
for catalog in po/*.po; do
    msgfmt --check -o /dev/null "$catalog"
done
./package.sh "$HOME"
dest="$HOME/.local/share/gnome-shell/extensions/$UUID"
python3 -m zipfile -e "$HOME/$UUID.shell-extension.zip" "$dest"
glib-compile-schemas --strict "$dest/schemas"
# Forty plain apps give the app grid scroll test a folder and a grid past one page.
apps="$HOME/.local/share/applications"
mkdir -p "$apps"
for i in $(seq -w 1 40); do
    printf '[Desktop Entry]\nType=Application\nName=Test App %s\nExec=true\nIcon=application-x-executable\n' "$i" >"$apps/simple-taskbar-test-$i.desktop"
done
log="$HOME/shell.log"
# Keep one session for Shell and the GTK preferences tests at the end.
# The full run takes about eighteen minutes on the headless harness, and
# more while a second suite runs beside it; the 1380 s limit stays under
# the 1500 s of the gate's container (about 15 s go before the session).
if ! SESSION_TIMEOUT=${SESSION_TIMEOUT:-1380} bash "$session" bash tests/shell.sh 2>"$log"; then
    # What Shell logs while it stops after a failure can push the failure
    # itself out of the tail.
    grep -E '^(Failed|FAILED|Error)' "$log" >&2 || :
    tail -60 "$log" >&2
    exit 1
fi
if grep -E 'JS ERROR|Gjs-CRITICAL|clutter_actor_get_stage|ClutterKeyController.*not attached|Overwriting existing binding of keysym ff09' "$log" >&2; then
    exit 1
fi
