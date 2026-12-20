// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the notification badge border does not scale during animations
async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve(); return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const state = global.testBadgeBorder;
    const taskbar = ext._core.taskbarController;
    const hoverCtrl = taskbar._iconHoverAnimationController;
    const move = async (x, y) => {
        for (let i = 0; i < 6; i++) {
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(40);
        }
    };

    // 3. Click animation at rest (hover = none)
    settings.set_string("animate-appicon-hover-animation-type", "none");
    settings.set_string("application-click-animation", "enlarge");
    await sleep(250);
    const item = taskbar.getOrderedApplicationItems()
        .find(a => a.mapped && a._taskbarApp?.get_id() === "org.gnome.Calculator.desktop");
    if (!item)
        return "calculator item not found for click";
    const clickTarget = item._taskbarIconClickTarget;
    const stSettings = imports.gi.St.Settings.get();
    const wasInhibited = !stSettings.enable_animations;
    if (wasInhibited)
        stSettings.uninhibit_animations();
    let clickScale = 1;
    let click = null;
    try {
        taskbar._animateClick(item);
        for (let step = 0; step < 12; step++) {
            await sleep(20);
            if (clickTarget.scale_x > clickScale) {
                clickScale = clickTarget.scale_x;
                click = state.measure(item, null);
            }
        }
        await sleep(350);
    } finally {
        if (wasInhibited)
            stSettings.inhibit_animations();
    }
    const afterClickOverride = item._taskbarNotificationBadge.get_opacity_override();

    // 4. Attention clone on taskbar with scaled iconClickTarget
    hoverCtrl.setAttentionPlaying(item, true);
    clickTarget.set_scale(2.0, 2.0);
    await sleep(120);
    const attEntry = hoverCtrl._cloneController._attentionClones.get(item);
    const att = attEntry ? state.measure(item, attEntry) : {error: "no attention clone"};
    clickTarget.set_scale(1, 1);
    hoverCtrl.setAttentionPlaying(item, false);
    await sleep(100);
    const afterAttOverride = item._taskbarNotificationBadge.get_opacity_override();

    // 5. Folder popup member hover Magnify
    settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
    settings.set_value("app-folder-popup-appicon-hover-animation-zoom",
        new GLib.Variant("a{sd}", {simple: 2.0, ripple: 2.0, magnify: 2.0}));
    const model = taskbar.getAppFolderModel();
    const popup = taskbar._appFolderPopupController;
    state.folderId = model.createFolder("org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop");
    await sleep(400);
    const folder = taskbar.getOrderedApplicationItems()
        .find(a => a._taskbarApp?._simpleTaskbarAppFolder);
    if (!folder)
        return "folder item not found";
    taskbar.toggleAppFolderPopup(folder, folder);
    await sleep(450);
    const surface = popup._surface;
    const member = surface?.members.find(e => e.item._taskbarApp?.get_id() === "org.gnome.Calculator.desktop");
    if (!member)
        return "folder member not found";
    const folderRest = state.measure(member.item, null);
    const [mx, my] = member.item._taskbarSlot.get_transformed_position();
    const [mw, mh] = member.item._taskbarSlot.get_transformed_size();
    await move(Math.round(mx + mw / 2), Math.round(my + mh / 2));
    await sleep(450);
    const raised = surface.raised.get(member.item);
    if (!raised || raised.clone.scale_x < 1.8)
        return "folder magnify did not scale: " + JSON.stringify(raised?.clone?.scale_x);
    const folderMag = state.measure(member.item, raised);
    popup.close(false);
    await sleep(250);

    const ok = clickScale >= 1.15 && Math.abs(click.borderWidth - 2) <= 0.5 &&
        click.stageWidth >= state.restWidth * 1.15 && click.hasLabel && afterClickOverride === -1 &&
        Math.abs(att.borderWidth - 2) <= 0.5 && att.stageWidth >= state.restWidth * 1.7 &&
        att.hasLabel && afterAttOverride === -1 &&
        Math.abs(folderMag.borderWidth - 2) <= 0.5 &&
        folderMag.stageWidth >= folderRest.stageWidth * 1.7 && folderMag.hasLabel;
    return ok || JSON.stringify({clickScale, click, afterClickOverride, att, afterAttOverride, folderRest, folderMag});
};
