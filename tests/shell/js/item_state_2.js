// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that a magnified folder member icon and badge appear once above the preview
async () => {
    const {Clutter, Gio, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const hotCorners = desktop.get_boolean("enable-hot-corners");
    const favorites = global.settings.get_strv("favorite-apps");
    desktop.set_boolean("enable-hot-corners", false);
    const taskbar = ext._core.taskbarController;
    const model = taskbar.getAppFolderModel();
    const popup = taskbar._appFolderPopupController;
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = async (x, y) => {
        for (let attempt = 0; attempt < 8; attempt++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(40);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                break;
        }
    };
    let folderId = null;
    try {
        Main.overview.hide();
        await sleep(200);
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
        settings.set_boolean("window-preview-offset-enabled", true);
        settings.set_int("window-preview-offset", -16);
        settings.set_int("show-window-previews-timeout", 150);
        const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
        settings.set_boolean("show-notification-badges", true);
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            notificationBadges: "builtin:darkAcrylic/appButtons-badges-normal",
        }));
        ext._overlayModel._handleLauncherUpdate("member-preview", new GLib.Variant("(sa{sv})", [
            "application://" + apps[0],
            {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
        ]));
        global.settings.set_strv("favorite-apps", apps);
        await sleep(400);
        folderId = model.createFolder(apps[0], apps[1]);
        await sleep(500);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        if (!folders.length)
            return "no folder item";
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(450);
        const surface = popup._surface;
        const member = surface?.members.find(entry => entry.item._taskbarApp?.get_id() === apps[0]);
        if (!member)
            return "editor member not found";
        await move(600, 300);
        await move(620, 300);
        const [mx, my] = member.item._taskbarSlot.get_transformed_position();
        const [mw, mh] = member.item._taskbarSlot.get_transformed_size();
        await move(Math.round(mx + mw / 2), Math.round(my + mh / 2));
        await sleep(500);
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(member.item._taskbarButton);
        if (!menu?.isOpen)
            return "folder member preview did not open";
        const countDrawers = () => {
            const raised = surface.raised.get(member.item);
            const top = menu.previewTop?.get_first_child();
            const ui = Main.uiGroup.get_children();
            const order = actor => ui.findIndex(child => actor && child.contains(actor));
            const visible = actor => actor?.mapped && actor.get_paint_opacity() > 0;
            // A raised slot still draws the highlight and dot. Count it as
            // an icon only if the icon inside it is still painted there.
            const lowerIcon = visible(raised?.clone) && top?.source?.opacity !== 0;
            const labels = [];
            const findLabels = actor => {
                if (actor instanceof Clutter.Clone && actor.source === member.item._taskbarNotificationBadgeLabel &&
                    visible(actor))
                    labels.push(actor);
                actor.get_children().forEach(findLabels);
            };
            findLabels(Main.uiGroup);
            const label = labels[0];
            const badge = label?.get_previous_sibling();
            const centreX = actor => actor.get_transformed_position()[0] + actor.get_transformed_size()[0] / 2;
            return {
                raisedBelow: visible(raised?.clone) && order(raised.clone) < order(menu.actor),
                slotHidden: !visible(member.item._taskbarSlot),
                icons: [lowerIcon, visible(top)].filter(Boolean).length,
                iconAbove: order(top) > order(menu.actor) && top.source.contains(member.item._taskbarIcon) &&
                    !top.source.contains(member.item._taskbarHighlight) && !top.source.contains(member.item._taskbarIndicator),
                badgeAbove: labels.length === 1 && order(label) > order(menu.actor) &&
                    visible(badge) && Math.abs(centreX(label) - centreX(badge)) < 3 &&
                    member.item._taskbarNotificationBadge.get_opacity_override() === 0 &&
                    !visible(taskbar._overlayController._raisedBadges.get(member.item)),
            };
        };
        const onMember = countDrawers();
        const [bx, by] = menu.box.get_transformed_position();
        const [bw, bh] = menu.box.get_transformed_size();
        await move(Math.round(bx + bw / 2), Math.round(by + bh / 2));
        await sleep(300);
        const onPreview = countDrawers();
        // The icon beside it stays above the box and is lifted again whenever
        // the box moves onto it or the popups are stacked anew. A launch zooms
        // a picture of the icon, and a dragged copy gives the icon back.
        const previews = ext._core.windowPreviews;
        const neighbour = surface.members.find(entry => entry.item !== member.item).item;
        const lifted = () => {
            const copy = menu.iconNeighbours?.get(neighbour);
            const ui = Main.uiGroup.get_children();
            return Boolean(copy?.mapped) && ui.indexOf(copy) > ui.indexOf(menu.actor);
        };
        menu.actor.translation_y = -200;
        await sleep(300);
        const beside = [lifted()];
        menu.actor.translation_y = 0;
        await sleep(300);
        beside.push(lifted());
        Main.uiGroup.set_child_above_sibling(surface.wrapper, null);
        previews.raiseOverlays();
        beside.push(lifted());
        const {animatePinnedLaunch} = await import(Main.extensionManager.lookup("simple-taskbar@sultech")
            .dir.get_child("src/taskbar/taskbarItemLifecycle.js").get_uri());
        const face = member.item._taskbarIconFace;
        // Without animations the picture is gone again at once.
        let launched = null;
        const addedId = Main.uiGroup.connect("child-added", (_group, actor) => (launched = actor.source));
        animatePinnedLaunch(member.item);
        Main.uiGroup.disconnect(addedId);
        beside.push(launched === face);
        const {isDragging} = previews._itemCopy;
        previews._itemCopy.isDragging = () => true;
        previews.hide();
        previews._itemCopy.isDragging = isDragging;
        beside.push(face.opacity === 255 && member.item._taskbarNotificationBadge.get_opacity_override() !== 0);
        previews.copyDragEnded([...previews._draggedCopies][0]);
        const expected = {raisedBelow: true, slotHidden: true, icons: 1, iconAbove: true, badgeAbove: true};
        const ok = JSON.stringify(onMember) === JSON.stringify(expected) &&
            JSON.stringify(onPreview) === JSON.stringify(expected) &&
            beside.join() === "false,true,true,true,true";
        return ok || JSON.stringify({onMember, onPreview, beside});
    } finally {
        ext._core.windowPreviews.hide();
        ext._overlayModel._removeLauncherSender("member-preview");
        popup.close(false);
        await sleep(250);
        if (folderId)
            model.removeFolder(folderId);
        global.settings.set_strv("favorite-apps", favorites);
        for (const key of ["app-folder-popup-appicon-hover-animation-type",
            "window-preview-offset-enabled", "window-preview-offset",
            "show-window-previews-timeout", "show-notification-badges", "style-assignments"])
            settings.reset(key);
        desktop.set_boolean("enable-hot-corners", hotCorners);
    }
};
