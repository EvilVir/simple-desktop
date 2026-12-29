#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later

set -eu

UUID='simple-taskbar@sultech'
PROJECT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
SOURCE_DIR="$PROJECT_DIR"
OUT_DIR=${1:-"$PROJECT_DIR/dist"}

if ! command -v msgfmt >/dev/null 2>&1; then
    printf '%s\n' \
        'Error: msgfmt is required to build Simple Taskbar.' \
        'Install GNU gettext and run this script again.' \
        'Ubuntu/Debian: sudo apt install gettext' >&2
    exit 1
fi

if ! command -v glib-compile-resources >/dev/null 2>&1; then
    printf '%s\n' \
        'Error: glib-compile-resources is required to build Simple Taskbar.' \
        'Ubuntu/Debian: sudo apt install libglib2.0-dev-bin' >&2
    exit 1
fi

# The Dock and default panel schemas mirror keys of the main schema.
python3 "$SOURCE_DIR/tools/generate-schemas.py" "$SOURCE_DIR/schemas"
glib-compile-schemas --strict "$SOURCE_DIR/schemas"
glib-compile-resources \
    --sourcedir="$SOURCE_DIR/resources" \
    --target="$SOURCE_DIR/simple-taskbar.gresource" \
    "$SOURCE_DIR/resources/simple-taskbar.gresource.xml"

mkdir -p "$OUT_DIR"

gnome-extensions pack \
    --force \
    --extra-source=COPYING \
    --extra-source=ASSET-CREDITS.md \
    --extra-source=src \
    --extra-source=themes \
    --extra-source=simple-taskbar.gresource \
    --podir=po \
    --out-dir "$OUT_DIR" \
    "$SOURCE_DIR"

echo "Created $OUT_DIR/$UUID.shell-extension.zip"
