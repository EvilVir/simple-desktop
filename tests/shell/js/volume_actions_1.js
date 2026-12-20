// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check superseded volume actions and late search results
async () => {
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {LocationApp} = await import("file://" + path + "/src/locations/locationApp.js");
    const replacement = new imports.gi.Gio.Cancellable();
    const action = {
        get_actions: () => [{id: "mount", label: "Mount"}],
        _volume: {
            get_drive: () => null,
            mount() { action._actionCancellable = replacement; },
        },
    };
    const mounted = await LocationApp.prototype._runVolumeAction.call(action, "mount");
    if (mounted !== false || action._actionCancellable !== replacement)
        return false;

    const {StartMenuSearchController} = await import("file://" + path + "/src/startMenu/startMenuSearchController.js");
    const search = new StartMenuSearchController();
    let updates = 0;
    const provider = {getInitialResultSet: async () => [], filterResults: ids => ids};
    const group = {provider, results: [], complete: false};
    const pending = search._queryProvider(group, ["test"], null, new imports.gi.Gio.Cancellable(),
        search._generation, [group], () => updates++);
    search.destroy();
    await pending;
    return updates === 0 && !group.complete;
};
