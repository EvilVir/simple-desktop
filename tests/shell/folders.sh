# SPDX-License-Identifier: GPL-2.0-or-later
folder_popup_animations() {
    # A member of a folder popup takes the popup's own hover animation, and a
    # click plays the click animation before the popup closes. The window the
    # click focuses used to close the popup at once.
    test "Check folder popup hover and click animations"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {Clutter, GLib, Shell, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        St.Settings.get().uninhibit_animations();
        const animations = St.Settings.get().enable_animations;
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
        settings.set_string("application-click-animation", "jump");
        const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        await sleep(500);
        const taskbar = ext._core.taskbarController;
        const model = taskbar.getAppFolderModel();
        const id = model.createFolder(apps[0], apps[1]);
        model.addApp(id, apps[2]);
        await sleep(800);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(500);
        const popup = taskbar._appFolderPopupController;
        const surface = popup._surface;
        const member = surface.members[0].item;
        const [x, y] = member._taskbarSlot.get_transformed_position();
        const [width, height] = member._taskbarSlot.get_transformed_size();
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        for (let step = 0; step < 3; step++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2 + step, y + height / 2);
            await sleep(100);
        }
        await sleep(300);
        const zoom = +surface.raised.get(member)?.clone.scale_x.toFixed(2);
        // A settled clone stays raised without keeping a redraw callback alive.
        const raisedIdle = popup._raisedLaterId === 0;
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(30);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        // The keyboard goes to the window the click focused.
        await sleep(30);
        const grabbed = Boolean(popup._grab);
        let lowest = 0;
        for (let step = 0; step < 15; step++) {
            await sleep(30);
            if (popup._surface === surface)
                lowest = Math.min(lowest, member._taskbarIconClickTarget.translation_y);
        }
        const jumping = lowest < -20;
        await sleep(1200);
        const closed = !popup._surface;
        // The click launched the app. Its window must take the focus now, not
        // during a later check, where it would close any folder popup open then.
        const app = Shell.AppSystem.get_default().lookup_app(apps[0]);
        for (let wait = 0; wait < 100 && app.get_n_windows() === 0; wait++)
            await sleep(100);
        await sleep(500);
        model.removeFolder(id);
        St.Settings.get().inhibit_animations();
        const result = JSON.stringify({animations, zoom, raisedIdle, jumping, grabbed, closed});
        return result === JSON.stringify({animations: true, zoom: 1.2, raisedIdle: true, jumping: true, grabbed: false, closed: true}) ||
            result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_item_attention() {
    test "Check the folder item Attention options and the focused folder item alignment and blur"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {Clutter, GLib, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        St.Settings.get().uninhibit_animations();
        const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        settings.set_string("window-attention-action", "mark");
        settings.set_int("window-attention-repeat-count", 0);
        settings.set_int("window-attention-repeat-interval", 1);
        // An option the folder style leaves out is that of the application buttons.
        settings.set_int("window-attention-spark-trail", 77);
        // An Attention style of the folder items that sets only options, and an
        // Active style that only aligns the names and blurs below a translucent
        // fill.
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
            "appPopups-items-attention": {options: {"folder-item-attention-spark-enabled": true,
                "folder-item-attention-border-width": 7, "folder-item-attention-spark-size": 9}},
            "appPopups-items-active": {textHalign: "right",
                background: {source: "custom", color: "rgb(30,40,220)", transparency: 70},
                blur: {enabled: true, radius: 9, mode: "static"}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            folderItemAttention: "user:att/appPopups-items-attention",
            folderPopupHighlight: "user:att/appPopups-items-active",
        }));
        await sleep(500);
        const taskbar = ext._core.taskbarController;
        const control = taskbar._attentionController;
        const model = control._attentionModel;
        const getWindows = control._windowsForItem;
        control._attentionModel = {
            hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
            applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
            previewFinished: () => {},
        };
        control._windowsForItem = () => [{marked: true}];
        const folderModel = taskbar.getAppFolderModel();
        const id = folderModel.createFolder(apps[0], apps[1]);
        await sleep(600);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(400);
        const [member, other] = taskbar._appFolderPopupController._surface.members.map(entry => entry.item);
        member._taskbarIconStyleRunning = true;
        control.syncItem(member);
        let lapped = false;
        for (let step = 0; step < 30 && !lapped; step++) {
            await sleep(20);
            lapped = Boolean(control._states.get(member)?.lapping);
        }
        const border = member._taskbarAttentionBorder;
        const attention = {lapped, width: border._borderWidth, size: border._sparkSize, trail: border._sparkTrail};
        // The focused look of a member, drawn from the Active style.
        other._taskbarFocused = true;
        taskbar._appearanceController.syncHighlight(other);
        await sleep(300);
        const glass = other._taskbarHighlight;
        const active = {
            align: other._taskbarFolderLabel?.x_align === Clutter.ActorAlign.END,
            blurMode: other._taskbarHighlightBlur._overrides.get(glass)?.mode ?? null,
        };
        other._taskbarFocused = false;
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(300);
        folderModel.removeFolder(id);
        control._attentionModel = model;
        control._windowsForItem = getWindows;
        control.sync();
        for (const key of ["style-assignments", "style-library", "window-attention-action",
            "window-attention-repeat-count", "window-attention-repeat-interval", "window-attention-spark-trail"])
            settings.reset(key);
        await sleep(300);
        St.Settings.get().inhibit_animations();
        const result = JSON.stringify({attention, active});
        return result === JSON.stringify({attention: {lapped: true, width: 7, size: 9, trail: 0.77},
            active: {align: true, blurMode: "static"}}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

folder_member_neighbour() {
    # With a large hover zoom the enlarged member holds the hover, and the pointer
    # hands it straight to the neighbour it reaches. The leave of the old member
    # came after the enter of a member earlier in the grid and cancelled the
    # preview waiting to open there.
    test "Check that a folder member reached from its neighbour schedules its preview"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const zoomKey = "app-folder-popup-appicon-hover-animation-zoom";
        const zoom = settings.get_value(zoomKey);
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "simple");
        settings.set_value(zoomKey, new GLib.Variant("a{sd}", {simple: 2, ripple: 1.25, magnify: 1.6}));
        settings.set_int("show-window-previews-timeout", 1000);
        const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        await sleep(500);
        const taskbar = ext._core.taskbarController;
        const model = taskbar.getAppFolderModel();
        const id = model.createFolder(apps[0], apps[1]);
        model.addApp(id, apps[2]);
        await sleep(800);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(500);
        const popup = taskbar._appFolderPopupController;
        const surface = popup._surface;
        const previews = popup._getPreviewController();
        const [first, second] = surface.members.map(({item}) => item);
        // Only the first member has a window to preview.
        previews._windowsForItem = item => item === first ? [global.get_window_actors()[0] ?? {}] : [];
        const centre = item => {
            const [x, y] = item._taskbarSlot.get_transformed_position();
            const [width, height] = item._taskbarSlot.get_transformed_size();
            return [x + width / 2, y + height / 2];
        };
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        let at = centre(second);
        const moveTo = async ([x, y]) => {
            for (let step = 1; step <= 12; step++) {
                pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                    at[0] + (x - at[0]) * step / 12, at[1] + (y - at[1]) * step / 12);
                await sleep(16);
            }
            at = [x, y];
        };
        await moveTo(at);
        await sleep(400);
        await moveTo(centre(first));
        await sleep(100);
        const held = surface.heldMember === first;
        const pending = previews._previewPendingItem === first && Boolean(previews._previewOpenId);
        delete previews._windowsForItem;
        previews.hide();
        popup.close(false);
        // The closed popup goes away in an idle, before its folder may.
        await sleep(300);
        model.removeFolder(id);
        settings.set_value(zoomKey, zoom);
        settings.reset("show-window-previews-timeout");
        const result = JSON.stringify({held, pending});
        return result === JSON.stringify({held: true, pending: true}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

grid_folder_spin() {
    test "Check that a grid folder spins on hover and offers every icon arrangement"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {Clutter, GLib, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
        const ext = extension.stateObj;
        const settings = ext._settings;
        const {FOLDER_ICON_STYLE_CHOICES} = await import(
            extension.dir.resolve_relative_path("src/shared/styleOptions.js").get_uri());
        const keys = ["app-folder-icon-hover-motion", "panel-autohide-enabled",
            "animate-appicon-hover-animation-type", "app-folder-icon-style"];
        const previous = keys.map(key => settings.get_user_value(key));
        settings.set_string(keys[0], "spin");
        settings.set_boolean(keys[1], false);
        settings.set_string(keys[2], "none");
        settings.set_string(keys[3], "grid");
        const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        await sleep(500);
        const model = ext._core.taskbarController.getAppFolderModel();
        const id = model.createFolder(apps[0], apps[1]);
        model.addApp(id, apps[2]);
        await sleep(800);
        const find = (actor, matches) => matches(actor) ? actor :
            actor.get_children().map(child => find(child, matches)).find(Boolean);
        const folder = find(global.stage, actor =>
            actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
        const icon = find(folder, actor => actor.has_style_class_name?.("simple-taskbar-app-folder-icon"));
        const [x, y] = folder.get_transformed_position();
        const [width, height] = folder.get_transformed_size();
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const move = (px, py) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), px, py);
        const positions = () => icon._icons.map(actor => [
            actor.x + actor.translation_x + actor.width / 2,
            actor.y + actor.translation_y + actor.height / 2,
        ]);
        const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 2;
        move(300, 200);
        await sleep(100);
        const rest = positions();
        const appSlots = icon._slots.map(slot => slot.app);
        St.Settings.get().uninhibit_animations();
        for (let step = 0; step < 4; step++) {
            move(x + width / 2 + step, y + height / 2);
            await sleep(50);
        }
        await sleep(300);
        const rotated = positions();
        const motion = icon._icons.map(actor => [actor.translation_x, actor.translation_y]);
        const spun = rest.length === 3 && rotated.every((pos, index) =>
            near(pos, rest[appSlots.indexOf((appSlots[index] + 1) % rest.length)]));
        move(300, 200);
        await sleep(400);
        const returned = positions().every((pos, index) => near(pos, rest[index]));
        move(x + width / 2, y + height / 2);
        await sleep(100);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
            await sleep(40);
        }
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController.appMenu(folder._taskbarButton);
        const expected = ["", ...FOLDER_ICON_STYLE_CHOICES.map(([value]) => value)];
        const listed = menu?._folderParts.styleItems.filter(({item}) => item.visible).map(({value}) => value);
        const complete = menu?.isOpen && JSON.stringify(listed) === JSON.stringify(expected);
        const submenu = menu?._folderParts.styleSubmenu.menu;
        submenu?.open({animate: false});
        await sleep(350);
        const scroll = submenu?.actor.vadjustment;
        const rect = menu?.actor.get_transformed_extents();
        const scrollable = Boolean(submenu?.isOpen && scroll.upper > scroll.page_size &&
            rect.get_y() >= 0 && rect.get_y() + rect.get_height() <= global.stage.height);
        if (scrollable)
            scroll.value = scroll.upper - scroll.page_size;
        await sleep(100);
        const last = menu?._folderParts.styleItems.at(-1).item.get_transformed_extents();
        const clip = submenu?.actor.get_transformed_extents();
        const lastVisible = Boolean(scrollable && last.get_y() >= clip.get_y() &&
            last.get_y() + last.get_height() <= clip.get_y() + clip.get_height() + 1);
        menu?.close();
        move(300, 200);
        await sleep(300);
        model.removeFolder(id);
        keys.forEach((key, index) => previous[index] ? settings.set_value(key, previous[index]) : settings.reset(key));
        St.Settings.get().inhibit_animations();
        return (spun && returned && complete && lastVisible) ||
            JSON.stringify({spun, returned, complete, scrollable, lastVisible, listed, rest, rotated, motion, appSlots});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
