// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// With the preview of the editor open: a player belongs to the window of its
// process, also where that window is not shown; a paused player is asked to
// play and not to toggle; and a player of another application leaves the open
// preview alone.
async () => {
    const {Shell} = imports.gi;
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const load = path => import(extension.dir.get_child(path).get_uri());
    const {mediaEntriesForApp} = await load("src/taskbar/previewMediaControls.js");
    const {MprisPlayer} = await load("src/taskbar/mprisPlayerWatcher.js");
    const wrong = [];

    const editor = Shell.AppSystem.get_default().lookup_app("org.gnome.TextEditor.desktop");
    const windows = [11, 22].map(pid => ({skip_taskbar: false, get_pid: () => pid, get_id: () => pid}));
    const app = {get_id: () => editor.get_id(), get_name: () => editor.get_name(), get_windows: () => windows};
    const owners = (pid, shown) => mediaEntriesForApp(
        [{pid, desktopEntry: "org.gnome.TextEditor", identity: "", busName: "test"}], app, shown)
        .map(({window}) => window?.get_pid() ?? "app").join();
    const found = [owners(11, [windows[0]]), owners(11, [windows[1]]), owners(33, [windows[1]])].join(" ");
    if (found !== "11  app")
        wrong.push(`owners: ${found}`);

    const calls = [];
    for (const playing of [true, false])
        MprisPlayer.prototype.playPause.call({playing, _invoke: method => calls.push(method)});
    if (calls.join() !== "Pause,Play")
        wrong.push(`asked for ${calls}`);

    const previews = extension.stateObj._core.windowPreviews;
    const watcher = previews._mediaWatcher;
    if (!previews._previewItem)
        wrong.push("no preview is open");
    let refreshes = 0;
    previews._queueRefresh = () => refreshes++;
    const add = (name, desktopEntry) => {
        watcher._players.set(name, {busName: name, active: true, pid: 0, desktopEntry, identity: "", destroy() {}});
        watcher._playerChanged();
        return refreshes;
    };
    const counts = [add("other", "org.gnome.Calculator"), add("own", "org.gnome.TextEditor")];
    watcher._players.delete("other");
    watcher._players.delete("own");
    watcher._playerChanged();
    delete previews._queueRefresh;
    if (counts.join() !== "0,1")
        wrong.push(`refreshes: ${counts}`);
    return wrong.length ? wrong.join("; ") : true;
};
