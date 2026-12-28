// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that enabling with launch to desktop during GNOME's startup animation closes the overview and lets the startup end
async () => {
    const {GLib, St} = imports.gi;
    const until = async (done, what) => {
        for (let step = 0; !done(); step++) {
            if (step === 250)
                throw new Error(`${what} never came`);
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
        }
    };
    const {layoutManager, overview, extensionManager} = Main;
    const {controls} = overview._overview;
    St.Settings.get().inhibit_animations();
    try {
        // The test Shell itself may still be in the overview it started in.
        await until(() => !layoutManager._startingUp, "The start of the test Shell");
        overview.hide();
        await until(() => !overview.visible, "The desktop before the test");
        // The startup of a login, which GNOME 50 no longer holds back for the
        // extensions: this one is enabled before the first frame of the
        // overview, which closes at once without animations.
        const showing = new Promise(resolve => {
            const id = overview.connect("showing", () => {
                overview.disconnect(id);
                resolve();
            });
        });
        layoutManager._startingUp = true;
        layoutManager._doStartupAnimation();
        await showing;
        extensionManager.enableExtension("simple-taskbar@sultech");
        await until(() => !layoutManager._startingUp, "The end of the startup animation");
        await until(() => !overview.visible, "The desktop");
    } finally {
        St.Settings.get().uninhibit_animations();
    }
    const state = {cover: layoutManager._coverPane, overviewMode: Main.sessionMode.hasOverview,
        opacity: controls.opacity};
    return JSON.stringify(state) === JSON.stringify({cover: null, overviewMode: true, opacity: 255}) ||
        JSON.stringify(state);
};
