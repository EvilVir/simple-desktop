// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check command deadlines with inherited pipes
async () => {
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {runCommand} = await import("file://" + path + "/src/integration/systemMenuCommands.js");
    const {GLib, Gio} = imports.gi;
    const cancellable = new Gio.Cancellable();
    const start = GLib.get_monotonic_time();
    const timed = await runCommand(["sh", "-c", "sleep 2 &"], {timeout: 100, stdout: true, cancellable});
    const elapsed = GLib.get_monotonic_time() - start;
    const normal = await runCommand(["printf", "ok"], {timeout: 1000, stdout: true, cancellable});
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        cancellable.cancel();
        return GLib.SOURCE_REMOVE;
    });
    const stopped = await runCommand(["sleep", "2"], {timeout: 1000, cancellable});
    return (!timed.ok && timed.status === -1 && elapsed < 1500000 &&
        normal.ok && normal.stdout === "ok" && !stopped.ok && !stopped.message) ||
        {timed, elapsed, normal, stopped};
};
