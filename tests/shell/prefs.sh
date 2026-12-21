# SPDX-License-Identifier: GPL-2.0-or-later
preferences() {
    test "Check typing, saving and leaving the Set Name entry"
    shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/setName.js

    test "Check that editing the set in use reaches the desktop"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/styleGroups.js

    test "Check that a field a state switches off stays its own and off in every style group"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/stateOffPrefs.js

    test "Check the animation folds of the folder popup and the taskbar"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/animationPrefs.js

    test "Check the per-folder name rows of the folder card"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/folderPrefs.js

    test "Check the Window Attention repeat and interval sliders"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/attentionPrefs.js

    test "Check the Spark color source of the Attention styles"
    LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
        LD_LIBRARY_PATH="$shell_lib" gjs -m tests/sparkColorPrefs.js
}
