// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that taskbar items carry only the fields their class declares
async ext => {
    const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {TaskbarItemContainer: Container} =
        await import(extension.dir.get_child("src/taskbar/taskbarItemContainer.js").get_uri());
    const fields = actor => Object.keys(actor).filter(key => key.startsWith("_taskbar"));
    const fresh = new Container();
    const declared = new Set(fields(fresh));
    fresh.destroy();
    const items = [];
    const walk = actor => {
        if (actor instanceof Container)
            items.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    const apps = items.filter(item => item._taskbarApp);
    const undeclared = [...new Set(items.flatMap(fields))].filter(key => !declared.has(key));
    return (apps.length >= 2 && undeclared.length === 0) || JSON.stringify({apps: apps.length, undeclared});
};
