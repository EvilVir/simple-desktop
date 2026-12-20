// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that open previews, icon copies, app menus and overflow stand-ins keep their state off the actors
ext => {
    Main.overview.hide();
    const item = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_n_windows());
    if (!item)
        return "No taskbar item with windows";
    // Taskbar actors declare their _taskbar fields in _declareTaskbarState,
    // which a fresh actor of the same class shows; any other actor carries
    // none.
    const declared = new Map();
    global.testOwnedMenus = {item, offset: ext._settings.get_boolean("window-preview-offset-enabled"), stray: () => {
        const keys = new Set();
        const walk = actor => {
            const own = Object.keys(actor).filter(key => key.startsWith("_taskbar"));
            if (own.length) {
                const type = actor.constructor;
                if (typeof actor._declareTaskbarState === "function" && !declared.has(type)) {
                    const fresh = new type();
                    declared.set(type, new Set(Object.keys(fresh)));
                    fresh.destroy();
                }
                for (const key of own) {
                    if (!declared.get(type)?.has(key))
                        keys.add(`${type.name}.${key}`);
                }
            }
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return [...keys].sort();
    }};
    // With a preview distance the icon is copied above the preview.
    ext._settings.set_boolean("window-preview-offset-enabled", true);
    ext._core.windowPreviews.show(item);
    return true;
};
