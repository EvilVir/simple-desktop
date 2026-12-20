// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the app grid layout redisplays only when it changes the grid
ext => {
    const {Gio} = imports.gi;
    const appDisplay = Main.overview._overview.controls._appDisplay;
    if (!appDisplay._appInfoList)
        appDisplay._redisplay();
    const proto = Object.getPrototypeOf(appDisplay);
    const folders = new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"});
    const state = global.testLayoutGrid = {
        children: folders.get_strv("folder-children"),
        loadApps: proto._loadApps,
        compareItems: proto._compareItems,
        origRedisplay: appDisplay._redisplay,
        redisplays: 0,
        // What the grid shows: [redisplays, a folder icon, packed in folder-first name order].
        view() {
            const items = appDisplay._orderedItems;
            const sorted = items.every((icon, index) => {
                const [page, position] = appDisplay._grid.getItemPosition(icon);
                const prev = items[index - 1];
                const folderFirst = icon.constructor.name === "FolderIcon";
                return page * appDisplay._grid.itemsPerPage + position === index && (!prev ||
                    (prev.constructor.name === "FolderIcon") > folderFirst ||
                    ((prev.constructor.name === "FolderIcon") === folderFirst && prev.name.localeCompare(icon.name) <= 0));
            });
            return [this.redisplays, items.some(icon => icon.constructor.name === "FolderIcon"), sorted];
        },
    };
    // Shell redisplays the hidden grid itself from a deferred work item, so
    // count only the extension's calls.
    appDisplay._redisplay = function (...args) {
        if (new Error().stack.includes("/appGridLayout.js:"))
            state.redisplays++;
        return state.origRedisplay.apply(this, args);
    };
    // A folder named last, so Shell's name order and the sorted order differ.
    const folder = Gio.Settings.new_with_path("org.gnome.desktop.app-folders.folder",
        "/org/gnome/desktop/app-folders/folders/SimpleTaskbarLayout/");
    folder.set_string("name", "Zz layout test");
    folder.set_strv("apps", ["simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop"]);
    folders.set_strv("folder-children", [...state.children, "SimpleTaskbarLayout"]);
    appDisplay._redisplay();
    const start = state.view();
    return (start[0] === 0 && start[1] && !start[2]) || JSON.stringify(start);
};
