// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the desktop peek stays off in the Windows XP look and ends as
// it starts, with the pointer on the button.
() => {
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const values = {"show-desktop-peek": true, "windows-xp-theme-enabled": true};
    const handlers = {};
    const peek = new ext._showDesktopPeekController.constructor({
        get_boolean: key => values[key],
        get_int: () => 60000,
        connectObject(...args) {
            args.pop();
            while (args.length)
                handlers[args.shift()] = args.shift();
        },
        disconnectObject() {},
    }, {getWindows: () => [], isDesktopShown: () => false, isBlocked: () => false, hidePreviews: () => {}});
    const waits = [];
    peek.enable();
    peek.setHovered(true);
    waits.push(peek._timeoutId > 0);
    for (const xp of [false, true]) {
        values["windows-xp-theme-enabled"] = xp;
        handlers["changed::windows-xp-theme-enabled"]?.();
        waits.push(peek._timeoutId > 0);
    }
    peek.destroy();
    return waits.join() === "false,true,false" || `waits to peek: ${waits}`;
};
