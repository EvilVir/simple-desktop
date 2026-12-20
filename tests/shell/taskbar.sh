# SPDX-License-Identifier: GPL-2.0-or-later
attention_animations() {
    # The Attention style of an icon is its mark and picks its animation: every
    # click animation and the old motions play on application buttons, the spark
    # runs around the mark in the border color of the style, and a folder popup
    # member plays the animation of the folder items' Attention style. Window
    # cards and Start menu apps play through the same player.
    test "Check the Attention animations, spark and mark on app buttons and folder items"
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
        await sleep(500);
        const taskbar = ext._core.taskbarController;
        const control = taskbar._attentionController;
        const model = control._attentionModel;
        const getWindows = control._windowsForItem;
        // Every item has one marked window, of an application not in front.
        control._attentionModel = {
            hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
            applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
            previewFinished: () => {},
        };
        control._windowsForItem = () => [{marked: true}];
        const moved = actor => Math.abs(actor.scale_x - 1) > 0.01 || Math.abs(actor.scale_y - 1) > 0.01 ||
            Math.abs(actor.translation_x) > 0.5 || Math.abs(actor.translation_y) > 0.5 ||
            Math.abs(actor.rotation_angle_z) > 0.5 || Math.abs(actor.rotation_angle_y) > 0.5;
        const zoomed = source => Main.uiGroup.get_children().some(child =>
            child instanceof Clutter.Clone && child.source === source);
        const plays = async (target, test) => {
            for (let step = 0; step < 30; step++) {
                await sleep(20);
                if (test(target))
                    return true;
            }
            return false;
        };
        const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[2]);
        control.syncItem(item);
        const still = [];
        for (const value of ["gnome-zoom-out", "bounce", "jump", "heartbeat", "squish", "jelly", "spin", "spin_3d",
            "flip", "roll", "hop", "squeeze", "shake", "wiggle"]) {
            settings.set_string("app-attention-animation", value);
            const test = value === "gnome-zoom-out" ? entry => zoomed(entry._taskbarIconContainer)
                : entry => moved(entry._taskbarIconClickTarget);
            if (!await plays(item, test))
                still.push(value);
        }
        settings.set_string("app-attention-animation", "none");
        await sleep(300);
        const none = !await plays(item, entry => moved(entry._taskbarIconClickTarget));

        // The style draws the mark; with the spark its border runs the spark.
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
            "appButtons-buttons-attention": {
                background: {source: "custom", color: "rgb(10,200,30)"},
                border: {source: "custom", color: "rgb(200,10,10)", width: 2},
                options: {"window-attention-spark-enabled": true},
            },
            "appPopups-items-attention": {
                background: {source: "custom", color: "rgb(30,40,220)"},
                options: {"folder-item-attention-animation": "spin", "folder-item-attention-spark-enabled": true},
            },
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            attention: "user:att/appButtons-buttons-attention",
            folderItemAttention: "user:att/appPopups-items-attention",
        }));
        await sleep(400);
        control.syncItem(item);
        const lapped = await plays(item, entry => control._states.get(entry)?.lapping &&
            entry._taskbarAttentionBorder.visible);
        const mark = item._taskbarAttentionMark;
        const markStyle = mark.get_style() ?? "";
        const app = {
            mark: mark.visible && markStyle.includes("10, 200, 30") && !markStyle.includes("200, 10, 10"),
            spark: lapped && JSON.stringify(item._taskbarAttentionBorder._color) === "[200,10,10]",
        };

        // A folder popup member plays the animation of the folder items.
        const folderModel = taskbar.getAppFolderModel();
        const id = folderModel.createFolder(apps[0], apps[1]);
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
        // A member in front shows no mark.
        const member = taskbar._appFolderPopupController._surface.members.map(entry => entry.item)
            .find(entry => !entry._taskbarFocused);
        member._taskbarIconStyleRunning = true;
        control.syncItem(member);
        const memberStyle = member._taskbarAttentionMark.get_style() ?? "";
        const folder = {
            spin: await plays(member, entry => Math.abs(entry._taskbarIconClickTarget.rotation_angle_z) > 0.5),
            spark: await plays(member, entry => control._states.get(entry)?.lapping),
            mark: member._taskbarAttentionMark.visible && memberStyle.includes("30, 40, 220"),
        };
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await sleep(300);
        folderModel.removeFolder(id);

        const {AttentionActorAnimation} = await import(
            `file://${Main.extensionManager.lookup("simple-taskbar@sultech").path}/src/taskbar/attentionAnimation.js`);
        const card = new St.Widget({width: 80, height: 60});
        Main.uiGroup.add_child(card);
        settings.set_string("alt-tab-attention-animation", "jelly");
        const player = new AttentionActorAnimation(settings, card, "alt-tab-attention-animation");
        player.sync(true);
        const cardPlays = await plays(card, moved);
        player.sync(false);
        const cardRests = !moved(card);
        card.destroy();

        control._attentionModel = model;
        control._windowsForItem = getWindows;
        control.sync();
        for (const key of ["style-assignments", "style-library", "window-attention-action", "app-attention-animation",
            "alt-tab-attention-animation", "window-attention-repeat-count", "window-attention-repeat-interval"])
            settings.reset(key);
        await sleep(300);
        St.Settings.get().inhibit_animations();
        const result = JSON.stringify({still, none, app, folder, cardPlays, cardRests});
        return result === JSON.stringify({still: [], none: true, app: {mark: true, spark: true},
            folder: {spin: true, spark: true, mark: true}, cardPlays: true, cardRests: true}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

attention_style() {
    # While its mark shows, an app button takes the text colour and the padding
    # of the Attention style, and gives them back when the mark goes.
    test "Check that the Attention style colours the label and pads the button"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const favorites = global.settings.get_strv("favorite-apps");
        const apps = ["org.gnome.Calculator.desktop", "org.gnome.Weather.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        settings.set_string("window-attention-action", "mark");
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {att: {name: "Att", styles: {
            "appButtons-buttons-attention": {
                text: {source: "custom", color: "rgb(200,10,10)"},
                padding: {top: 9, right: 9, bottom: 9, left: 9},
            },
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            attention: "user:att/appButtons-buttons-attention",
        }));
        await sleep(500);
        const taskbar = ext._core.taskbarController;
        const control = taskbar._attentionController;
        const model = control._attentionModel;
        const getWindows = control._windowsForItem;
        const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[1]);
        const look = () => ({
            red: (item._taskbarLabel.get_style() ?? "").includes("200, 10, 10"),
            width: item._taskbarHighlight.width,
            icon: item._taskbarAppliedIconSize,
        });
        const rest = look();
        control._attentionModel = {
            hasMarks: () => true, markedWindows: windows => windows, isPreview: () => false,
            applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
            previewFinished: () => {},
        };
        control._windowsForItem = () => [{marked: true}];
        control.syncItem(item);
        await sleep(300);
        const marked = {...look(), markWidth: item._taskbarAttentionMark.width};
        control._attentionModel = model;
        control._windowsForItem = getWindows;
        control.sync();
        await sleep(300);
        const after = look();
        for (const key of ["style-assignments", "style-library", "window-attention-action"])
            settings.reset(key);
        global.settings.set_strv("favorite-apps", favorites);
        const ok = !rest.red && marked.red && !after.red &&
            (marked.width !== rest.width || marked.icon !== rest.icon) && marked.markWidth === marked.width &&
            after.width === rest.width && after.icon === rest.icon;
        return ok || JSON.stringify({rest, marked, after});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

hover_animation_menu() {
    test "Check that a hovered taskbar icon keeps its hover animation while its menu is open"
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
        // An earlier check leaves the panel hidden until pushed.
        const autohide = settings.get_boolean("panel-autohide-enabled");
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_string("animate-appicon-hover-animation-type", "simple");
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop"]);
        await sleep(800);
        const taskbar = ext._core.taskbarController;
        const items = [];
        const walk = actor => {
            if (actor._taskbarApp?.get_id() === "org.gnome.Calculator.desktop" && actor.mapped)
                items.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(Main.layoutManager.uiGroup);
        const item = items[0];
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const moveTo = async (toX, toY) => {
            for (let step = 0; step < 4; step++) {
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), toX + step, toY);
                await sleep(60);
            }
        };
        await moveTo(x + width / 2, y + height / 2);
        await sleep(600);
        const enlarged = () => taskbar.getHoverAnimationEnlargedIconRect(item, true);
        const hovered = Boolean(enlarged());
        const state = {
            items: items.length,
            hover: item.hover,
            at: [x, y, width, height].map(Math.round),
            under: String(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x + width / 2, y + height / 2)),
            blocked: taskbar._iconHoverAnimationController._animator.isAnimationBlocked(),
            modal: Main.modalCount,
            overview: Main.overview.visible,
        };
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_SECONDARY, state);
            await sleep(40);
        }
        await sleep(800);
        const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController.appMenu(item._taskbarButton);
        const rect = enlarged();
        const box = menu?.box.get_transformed_extents();
        // The menu opens beyond the enlarged icon on the bottom panel.
        const kept = Boolean(menu?.isOpen && rect);
        const clear = Boolean(box && rect && box.get_y() + box.get_height() <= rect.y1);
        await moveTo(300, 200);
        menu?.close();
        await sleep(800);
        const rested = !enlarged();
        settings.reset("animate-appicon-hover-animation-type");
        settings.set_boolean("panel-autohide-enabled", autohide);
        St.Settings.get().inhibit_animations();
        const result = JSON.stringify({hovered, kept, clear, rested});
        return result === JSON.stringify({hovered: true, kept: true, clear: true, rested: true}) ||
            `${result} ${JSON.stringify(state)}`;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

preferences_icon_overlays() {
    test "Check live progress, badge and attention on the preferences icon"
    toggle EnableExtension 1
    gnome-extensions prefs "$UUID"
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(shell_eval "Main.extensionManager.lookup('$UUID').stateObj._core.taskbarController.getOrderedApplicationItems()
            .some(item => item._taskbarApp?.get_id() === 'org.gnome.Shell.Extensions.desktop')") == "(true, 'true')" ]]; then
            break
        fi
        sleep 0.1
    done
    sample_check() {
        check "const prefs = ext._findPrefsWindow();
            const app = prefs && ext._tracker.get_window_app(prefs);
            const item = ext._core.taskbarController.getOrderedApplicationItems()
                .find(item => app && item._taskbarApp === app);
            if (!item)
                return 'Preferences taskbar icon not found';
            $1"
    }
    check 'const settings = ext._settings;
        settings.set_boolean("show-progress-bars", true);
        settings.set_boolean("show-notification-badges", true);
        settings.set_boolean("window-attention-spark-enabled", true);
        settings.set_string("style-app-button-sample", "progress");
        return true;'
    sample_check 'return item._taskbarProgressBar.visible && item._taskbarProgress === 0.6;'
    check 'return ext._settings.set_string("style-app-button-sample", "badges");'
    sample_check 'return !item._taskbarProgressBar.visible && item._taskbarNotificationBadge.visible &&
        item._taskbarNotificationBadgeLabel.text === "3";'
    check 'return ext._settings.set_string("style-app-button-sample", "attention");'
    sample_check 'return !item._taskbarNotificationBadge.visible && item._taskbarAttentionMark.visible;'
    check 'return ext._settings.set_string("window-attention-spark-color", "#ff2040");'
    sample_check 'const border = item._taskbarAttentionBorder;
        return JSON.stringify(border._sparkColor) === "[255,32,64,1]" &&
            JSON.stringify(border._color) !== "[255,32,64]";'
    check 'return ext._settings.set_string("style-app-button-sample", "");'
    sleep 0.3
    sample_check 'return !item._taskbarProgressBar.visible && !item._taskbarNotificationBadge.visible &&
        !item._taskbarAttentionMark.visible;'
    check 'const {GLib} = imports.gi;
        ext._overlayModel._handleLauncherUpdate("sample-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.Shell.Extensions.desktop",
            {
                "progress": new GLib.Variant("d", 0.25),
                "progress-visible": new GLib.Variant("b", true),
                "count": new GLib.Variant("x", 8),
                "count-visible": new GLib.Variant("b", true),
            },
        ]));
        return ext._settings.set_string("style-app-button-sample", "progress");'
    sample_check 'return item._taskbarProgress === 0.6 && item._taskbarNotificationBadgeLabel.text === "8";'
    check 'return ext._settings.set_string("style-app-button-sample", "badges");'
    sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "3";'
    check 'return ext._settings.set_string("style-app-button-sample", "");'
    sample_check 'return item._taskbarProgress === 0.25 && item._taskbarNotificationBadgeLabel.text === "8";'
    test "Check live badge offsets and overlay borders"
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {overlays: {
            name: "Overlay test",
            styles: {
                "appButtons-badges-normal": {
                    border: {source: "custom", color: "rgb(255,255,255)", width: 3, transparency: 50},
                },
                "appButtons-progress-normal": {options: {
                    "progress-bar-track-border-width": 2, "progress-bar-track-border-transparency": 25,
                    "progress-bar-fill-border-width": 3, "progress-bar-fill-border-transparency": 75,
                    "progress-bar-track-border-color": "rgb(0,0,0)",
                    "progress-bar-fill-border-color": "rgb(255,255,255)",
                }},
            },
        }}}));
        settings.set_string("style-app-button-sample", "progress");
        return settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            notificationBadges: "user:overlays/appButtons-badges-normal",
            progressBars: "user:overlays/appButtons-progress-normal",
        }));'
    sample_check 'global.badgeOrigin = [item._taskbarNotificationBadgeBin.translation_x,
        item._taskbarNotificationBadgeBin.translation_y];
        const badge = item._taskbarNotificationBadge;
        const track = item._taskbarProgressBarTrack;
        const fill = item._taskbarProgressBarFill;
        return badge.style.includes("0.500)") && track.style.includes("0.750)") && fill.style.includes("0.250)") &&
            badge.style.includes(`border: ${3 / item._taskbarNotificationBadgeBin.scale_x}px`) &&
            track.style.includes(`border-width: ${2 / track.scale_x}px`) &&
            fill.style.includes(`border: ${3 / track.scale_x}px`) ||
            JSON.stringify([badge.style, track.style, fill.style]);'
    for x in 20 -20; do
        check "const lib = JSON.parse(ext._settings.get_string('style-library'));
            lib.sets.overlays.styles['appButtons-badges-normal'].options = {
                'notification-badge-offset-x': $x, 'notification-badge-offset-y': $((-x)),
            };
            return ext._settings.set_string('style-library', JSON.stringify(lib));"
        sleep 0.3
        sample_check "const bin = item._taskbarNotificationBadgeBin;
            const clone = ext._core.taskbarController._overlayController._raisedBadges.get(item);
            return bin.translation_x === global.badgeOrigin[0] + $x &&
                bin.translation_y === global.badgeOrigin[1] - $x && clone?.mapped && bin.opacity === 0;"
    done
    check 'const {GLib} = imports.gi;
        for (const key of ["style-app-button-sample", "style-library"])
            ext._settings.reset(key);
        delete global.badgeOrigin;
        return ext._settings.set_value("style-assignments", new GLib.Variant("a{ss}", {}));'
    check 'ext._overlayModel._removeLauncherSender("sample-test");
        ext._settings.set_string("style-app-button-sample", "progress");
        ext._findPrefsWindow().delete(global.get_current_time());
        return true;'
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(shell_eval 'Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._settings.get_string("style-app-button-sample") === ""') == "(true, 'true')" ]]; then
            break
        fi
        sleep 0.1
    done
    check 'return ext._settings.get_string("style-app-button-sample") === "";'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

item_state() {
    # A raised notification badge on a taskbar button stays visible above its open
    # window preview (and top icon copy) while the pointer is inside the preview,
    # and returns to the clone host when the preview closes.
    test "Check that a taskbar badge stays visible above an open window preview"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '1')" ]] && break
        sleep 0.1
    done
    result=$(shell_eval '(async () => {
        const {Clutter, Gio, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const hotCorners = desktop.get_boolean("enable-hot-corners");
        desktop.set_boolean("enable-hot-corners", false);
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
        try {
            Main.overview.hide();
            await sleep(250);
            settings.set_boolean("show-notification-badges", true);
            settings.set_int("notification-badge-offset-x", 6);
            settings.set_int("notification-badge-offset-y", -6);
            settings.set_boolean("window-preview-offset-enabled", true);
            settings.set_int("window-preview-offset", -16);
            settings.set_int("show-window-previews-timeout", 150);
            settings.set_string("animate-appicon-hover-animation-type", "none");
            ext._overlayModel._handleLauncherUpdate("badge-preview-test", new GLib.Variant("(sa{sv})", [
                "application://org.gnome.TextEditor.desktop",
                {
                    "count": new GLib.Variant("x", 5),
                    "count-visible": new GLib.Variant("b", true),
                },
            ]));
            await sleep(300);
            await move(600, 300);
            await move(620, 300);
            const item = ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            if (!item)
                return "editor item not found";
            const [ix, iy] = item.get_transformed_position();
            const [iw, ih] = item.get_transformed_size();
            await move(Math.round(ix + iw / 2), Math.round(iy + ih / 2));
            await sleep(450);
            const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
            if (!menu?.isOpen || !menu.box.mapped)
                return "preview did not open";
            const [bx, by] = menu.box.get_transformed_position();
            const [bw, bh] = menu.box.get_transformed_size();
            await move(Math.round(bx + bw / 2), Math.round(by + bh / 2));
            await sleep(350);
            const raised = ext._core.taskbarController._overlayController._raisedBadges.get(item);
            const top = menu.previewTop;
            const ui = Main.uiGroup.get_children();
            const menuIdx = ui.indexOf(menu.actor);
            const topIdx = top ? ui.indexOf(top) : -1;
            const raisedIdx = raised ? ui.indexOf(raised) : -1;
            const state = {
                open: Boolean(menu.isOpen),
                mapped: Boolean(raised?.mapped),
                visible: Boolean(raised?.visible),
                opaque: Boolean(raised && raised.opacity > 0),
                inUiGroup: raised?.get_parent() === Main.uiGroup,
                aboveMenu: raisedIdx > menuIdx && menuIdx >= 0,
                aboveTop: topIdx < 0 || raisedIdx > topIdx,
            };
            ext._core.windowPreviews.hide();
            await move(600, 300);
            await sleep(250);
            const host = ext._core.taskbarController._iconHoverAnimationController.getCloneHost();
            state.returned = raised?.get_parent() === host;
            const expected = {open: true, mapped: true, visible: true, opaque: true,
                inUiGroup: true, aboveMenu: true, aboveTop: true, returned: true};
            return JSON.stringify(state) === JSON.stringify(expected) || JSON.stringify({state, menuIdx, topIdx, raisedIdx});
        } finally {
            ext._core.windowPreviews.hide();
            ext._overlayModel._removeLauncherSender("badge-preview-test");
            for (const key of ["show-notification-badges", "notification-badge-offset-x",
                "notification-badge-offset-y", "window-preview-offset-enabled",
                "window-preview-offset", "show-window-previews-timeout",
                "animate-appicon-hover-animation-type"])
                settings.reset(key);
            desktop.set_boolean("enable-hot-corners", hotCorners);
        }
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    # A magnified folder popup member already renders through its raised clone;
    # opening its window preview must not create a second visible top-source copy.
    test "Check that a magnified folder member icon is not duplicated while its preview is open"
    result=$(shell_eval '(async () => {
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
                const top = menu.previewTop;
                const raisedClone = Boolean(raised?.clone?.mapped && raised.clone.visible && raised.clone.opacity > 0);
                const slotVisible = Boolean(member.item._taskbarSlot.mapped &&
                    member.item._taskbarSlot.visible && member.item._taskbarSlot.opacity > 0);
                const topCopy = Boolean(top?.mapped && top.visible && top.opacity > 0);
                return {
                    raisedClone,
                    slotVisible,
                    topCopy,
                    count: [raisedClone, slotVisible, topCopy].filter(Boolean).length,
                };
            };
            const onMember = countDrawers();
            const [bx, by] = menu.box.get_transformed_position();
            const [bw, bh] = menu.box.get_transformed_size();
            await move(Math.round(bx + bw / 2), Math.round(by + bh / 2));
            await sleep(300);
            const onPreview = countDrawers();
            const expected = {raisedClone: true, slotVisible: false, topCopy: false, count: 1};
            const ok = JSON.stringify(onMember) === JSON.stringify(expected) &&
                JSON.stringify(onPreview) === JSON.stringify(expected);
            return ok || JSON.stringify({onMember, onPreview});
        } finally {
            ext._core.windowPreviews.hide();
            popup.close(false);
            await sleep(250);
            if (folderId)
                model.removeFolder(folderId);
            global.settings.set_strv("favorite-apps", favorites);
            for (const key of ["app-folder-popup-appicon-hover-animation-type",
                "window-preview-offset-enabled", "window-preview-offset",
                "show-window-previews-timeout"])
                settings.reset(key);
            desktop.set_boolean("enable-hot-corners", hotCorners);
        }
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    # Folder popup Magnify follows the pointer from the frame clock like the
    # taskbar's. Restarting a 163 ms ease on every motion froze a member while the
    # pointer swept across it (each new ease starts with a frame that does not
    # move), and raising the hovered member re-registered its highlight clone,
    # which rebuilt its highlight blur on every crossing. Steps stay under the
    # 8 s limit of Shell Eval.
    FOLDER_SMOOTH_PRELUDE='const {Clutter, Gio, GLib, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const taskbar = ext._core.taskbarController;
        const popup = taskbar._appFolderPopupController;
        const state = globalThis.testFolderSmooth ??= {};
        state.pointer ??= global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const centre = actor => {
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            return [x + width / 2, y + height / 2];
        };
        const move = async (x, y) => {
            for (let attempt = 0; attempt < 8; attempt++) {
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                await sleep(40);
                const [px, py] = global.get_pointer();
                if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                    break;
            }
        };'
    folder_smooth_step() {
        local result
        result=$(shell_eval "(async () => { $FOLDER_SMOOTH_PRELUDE
            $1
        })()") || { echo "$result" >&2; exit 1; }
        echo "$result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: folder magnify smoothness" >&2; exit 1; }
    }
    # A row of members (or bar items), swept left to right at one pitch per
    # 300 ms with a motion every 7 ms, as a mouse sends them, recording each
    # frame the scale of every member in the row and its current target.
    folder_smooth_sweep() {
        folder_smooth_step "const kind = \"$1\";
            let row;
            if (kind === \"folder\") {
                const folder = taskbar.getOrderedApplicationItems()
                    .find(item => item._taskbarApp?._simpleTaskbarAppFolder);
                if (!popup._surface)
                    taskbar.toggleAppFolderPopup(folder, folder);
                await sleep(500);
                const surface = popup._surface;
                if (!surface)
                    return \"folder popup did not open\";
                const members = surface.members.map(({item}) => ({item, at: centre(item._taskbarSlot)}));
                const top = Math.min(...members.map(member => member.at[1]));
                row = members.filter(member => Math.abs(member.at[1] - top) < 2);
                state.look = item => {
                    const entry = popup._surface?.raised.get(item);
                    return entry ? entry.clone.scale_x : 1;
                };
                state.target = item => state.targets?.get(item)?.scale ?? 1;
            } else {
                popup.close(false);
                await sleep(300);
                row = taskbar.getOrderedApplicationItems()
                    .filter(item => item.mapped && !item._taskbarApp?._simpleTaskbarAppFolder)
                    .map(item => ({item, at: centre(item._taskbarSlot ?? item)}));
                const clones = taskbar._iconHoverAnimationController._cloneController;
                state.look = item => clones.get(item)?.clone?.scale_x ?? 1;
                state.target = () => null;
            }
            row.sort((a, b) => a.at[0] - b.at[0]);
            if (row.length < 3)
                return \"too few items in the row: \" + row.length;
            const pitch = row[1].at[0] - row[0].at[0];
            const from = row[0].at[0] - pitch / 2;
            const to = row.at(-1).at[0] + pitch / 2;
            const y = Math.round(row[0].at[1]);
            await move(Math.round(from), y);
            await sleep(400);
            const duration = (to - from) / pitch * 300;
            const frames = [];
            const start = GLib.get_monotonic_time();
            let sweeping = true;
            state.reregistered = 0;
            const paintId = global.stage.connect(\"after-paint\", () => {
                state.targets = kind === \"folder\" && popup._surface
                    ? popup._hoverTargets(popup._surface) : null;
                frames.push({
                    time: (GLib.get_monotonic_time() - start) / 1000,
                    x: global.get_pointer()[0],
                    sweeping,
                    looks: row.map(({item}) => state.look(item)),
                    targets: row.map(({item}) => state.target(item)),
                });
            });
            GLib.timeout_add(GLib.PRIORITY_HIGH, 7, () => {
                const progress = Math.min((GLib.get_monotonic_time() - start) / 1000 / duration, 1);
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), from + (to - from) * progress, y);
                sweeping = progress < 1;
                return sweeping ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
            });
            await sleep(duration + 500);
            global.stage.disconnect(paintId);
            (state.sweeps[kind] ??= []).push({frames, reregistered: state.reregistered});
            return true;"
    }

    # Taskbar items are TaskbarItemContainer, which declares every _taskbar
    # field the modules keep on an item (src/taskbar/taskbarItemContainer.js).
    test "Check that the folder popup builds its surface in its own module"
    check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        Promise.all(["taskbarAppFolderPopupSurface", "taskbarAppFolderPopupController"].map(name =>
            import(extension.dir.get_child(`src/taskbar/${name}.js`).get_uri()))).then(([surface, popup]) => {
            const exported = ["buildSurface", "arrangeGrid", "syncStyle", "destroyBlur"]
                .filter(name => typeof surface[name] === "function");
            const methods = ["_buildSurface", "_createCell", "_arrangeGrid", "_syncStyle", "_destroyBlur"]
                .filter(name => name in popup.TaskbarAppFolderPopupController.prototype);
            global.testFolderSurface = exported.length === 4 && methods.length === 0 ||
                JSON.stringify({exported, methods});
        }).catch(error => {
            global.testFolderSurface = String(error);
        });
        return true;'
    sleep 0.3
    check 'const result = global.testFolderSurface;
        delete global.testFolderSurface;
        return result;'

    test "Check that taskbar items carry only the fields their class declares"
    check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/taskbar/taskbarItemContainer.js").get_uri()).then(module => {
            global.testItemFields = module.TaskbarItemContainer;
        }).catch(error => {
            global.testItemFields = String(error);
        });
        return true;'
    sleep 0.3
    check 'const Container = global.testItemFields;
        delete global.testItemFields;
        if (typeof Container !== "function")
            return String(Container);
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
        return (apps.length >= 2 && undeclared.length === 0) || JSON.stringify({apps: apps.length, undeclared});'

    test "Check that open previews, icon copies, app menus and overflow stand-ins keep their state off the actors"
    check 'Main.overview.hide();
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
        return true;'
    sleep 1
    check 'const state = global.testOwnedMenus;
        const preview = ext._core.windowPreviews.previewMenu(state.item._taskbarButton);
        state.preview = {open: Boolean(preview?.isOpen), box: Boolean(preview?.previewBox),
            top: Boolean(preview?.previewTop), stray: state.stray()};
        ext._core.windowPreviews.hide();
        ext._settings.set_boolean("window-preview-offset-enabled", state.offset);
        ext._core.taskbarController.popupItemMenu(state.item);
        return true;'
    sleep 1
    check 'const state = global.testOwnedMenus;
        const menu = ext._core.taskbarController.appMenu(state.item._taskbarButton);
        state.menu = {open: Boolean(menu?.isOpen), stray: state.stray()};
        menu?.close();
        // The application overflow stands in for items with buttons of its own,
        // in both of its styles; hovering one runs the item code on it.
        state.sources = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped);
        state.popup = ext._core.overflowController._popupController;
        state.popup._applyOverflowItems(state.sources, "taskbar", "test-taskbar");
        state.standIn = () => ext._core.overflowController._itemController.records[0];
        const {auxiliaryItem, styleItem} = state.standIn();
        ext._core.taskbarController.handleItemHover(auxiliaryItem, true, styleItem, false);
        return true;'
    sleep 1
    check 'const state = global.testOwnedMenus;
        let record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, false, record.styleItem, false);
        state.taskbar = {standIns: ext._core.overflowController._itemController.records.length, stray: state.stray()};
        state.popup._applyOverflowItems(state.sources, "list", "test-list");
        record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, true, record.styleItem, false);
        return true;'
    sleep 1
    check 'const state = global.testOwnedMenus;
        delete global.testOwnedMenus;
        const record = state.standIn();
        ext._core.taskbarController.handleItemHover(record.auxiliaryItem, false, record.styleItem, false);
        const list = {standIns: ext._core.overflowController._itemController.records.length, stray: state.stray()};
        state.popup.clear();
        const sources = state.sources.length;
        const result = {preview: state.preview, menu: state.menu, taskbar: state.taskbar, list};
        const expected = {preview: {open: true, box: true, top: true, stray: []}, menu: {open: true, stray: []},
            taskbar: {standIns: sources, stray: []}, list: {standIns: sources, stray: []}};
        return sources >= 2 && JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);'
    sleep 0.5

    test "Check that folder popup Magnify moves smoothly every frame like the taskbar's"
    folder_smooth_step 'const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        state.hotCorners = desktop.get_boolean("enable-hot-corners");
        desktop.set_boolean("enable-hot-corners", false);
        state.favorites = global.settings.get_strv("favorite-apps");
        state.start = global.get_pointer().slice(0, 2);
        state.inhibited = !St.Settings.get().enable_animations;
        if (state.inhibited)
            St.Settings.get().uninhibit_animations();
        state.sweeps = {};
        Main.overview.hide();
        // The settings of the report: Magnify in the popup and on the taskbar.
        const setType = (key, value) => {
            const values = settings.get_value(key).deepUnpack();
            values.magnify = value;
            settings.set_value(key, new GLib.Variant(settings.get_value(key).get_type_string(), values));
        };
        settings.set_string("app-folder-popup-appicon-hover-animation-type", "magnify");
        settings.set_string("animate-appicon-hover-animation-type", "magnify");
        setType("app-folder-popup-appicon-hover-animation-zoom", 2.25);
        setType("app-folder-popup-appicon-hover-animation-travel", 0.4);
        setType("app-folder-popup-appicon-hover-animation-extent", 4);
        setType("app-folder-popup-appicon-hover-animation-duration", 163);
        setType("animate-appicon-hover-animation-zoom", 2.25);
        setType("animate-appicon-hover-animation-travel", 0.4);
        const apps = [];
        for (let index = 1; index <= 16; index++)
            apps.push("simple-taskbar-test-" + String(index).padStart(2, "0") + ".desktop");
        global.settings.set_strv("favorite-apps", apps);
        await sleep(400);
        const model = taskbar.getAppFolderModel();
        state.folderId = model.createFolder(apps[0], apps[1]);
        for (const app of apps.slice(2, 12))
            model.addApp(state.folderId, app);
        // A member raised again on hover must keep its highlight clone (and
        // with it the highlight blur), not register it again.
        const path = Main.extensionManager.lookup("simple-taskbar@sultech").path;
        state.registry = await import("file://" + path + "/src/panel/highlightCloneRegistry.js");
        const removed = new Set();
        state.registry.connectHighlightCloneChanged(state, (source, gone) => {
            if (gone)
                removed.add(source);
            else if (removed.delete(source))
                state.reregistered++;
        });
        global.stage.connectObject("after-paint", () => removed.clear(), state);
        await sleep(500);
        return true;'
    for kind in folder bar folder bar folder bar; do
        folder_smooth_sweep "$kind"
    done
    folder_smooth_step '// The velocity of the scale per frame: how much it changes from frame to
        // frame, against how far it goes (0 for an even motion).
        const roughness = frames => {
            const values = [];
            for (let index = 0; index < frames[0].looks.length; index++) {
                const speeds = [];
                for (let frame = 1; frame < frames.length; frame++) {
                    speeds.push((frames[frame].looks[index] - frames[frame - 1].looks[index]) /
                        Math.max(frames[frame].time - frames[frame - 1].time, 1));
                }
                const travel = speeds.reduce((sum, speed) => sum + Math.abs(speed), 0);
                let change = 0;
                for (let frame = 1; frame < speeds.length; frame++)
                    change += Math.abs(speeds[frame] - speeds[frame - 1]);
                if (travel > 0)
                    values.push(change / travel);
            }
            return values.sort((a, b) => a - b)[values.length >> 1];
        };
        const median = values => [...values].sort((a, b) => a - b)[values.length >> 1];
        // A frame in which the pointer moved and a member is short of its
        // target, but it did not move at all.
        const stuck = frames => {
            let count = 0;
            for (let frame = 1; frame < frames.length; frame++) {
                const [before, now] = [frames[frame - 1], frames[frame]];
                if (!now.sweeping || now.x === before.x)
                    continue;
                now.looks.forEach((look, index) => {
                    if (Math.abs(now.targets[index] - look) > 0.02 && look === before.looks[index])
                        count++;
                });
            }
            return count;
        };
        const gaps = frames => Math.max(...frames.slice(1).map((frame, index) => frame.time - frames[index].time));
        const folder = state.sweeps.folder;
        const bar = state.sweeps.bar;
        const result = {
            folderRoughness: median(folder.map(sweep => roughness(sweep.frames))),
            barRoughness: median(bar.map(sweep => roughness(sweep.frames))),
            stuck: folder.map(sweep => stuck(sweep.frames)),
            reregistered: folder.map(sweep => sweep.reregistered),
            folderMaxGap: folder.map(sweep => Math.round(gaps(sweep.frames))),
            barMaxGap: bar.map(sweep => Math.round(gaps(sweep.frames))),
        };
        state.result = result;
        // The bar varies by about a third between runs in the container.
        const ok = result.stuck.every(count => count === 0) &&
            result.reregistered.every(count => count === 0) &&
            result.folderRoughness <= result.barRoughness * 1.5;
        return ok || JSON.stringify(result);'
    shell_eval 'JSON.stringify(globalThis.testFolderSmooth.result)'
    test "Check that folder popup Magnify comes to rest on its targets"
    folder_smooth_step 'const folder = taskbar.getOrderedApplicationItems()
            .find(item => item._taskbarApp?._simpleTaskbarAppFolder);
        taskbar.toggleAppFolderPopup(folder, folder);
        await sleep(500);
        const surface = popup._surface;
        if (!surface)
            return "folder popup did not open";
        // Between two members of the first row, a little below their centres.
        const [a, b] = surface.members.slice(0, 2).map(({item}) => centre(item._taskbarSlot));
        await move(Math.round((a[0] * 2 + b[0]) / 3), Math.round(a[1] + 5));
        await sleep(1200);
        const targets = popup._hoverTargets(surface);
        const off = [];
        for (const {item} of surface.members) {
            const target = targets.get(item);
            const entry = surface.raised.get(item);
            const look = entry
                ? [entry.clone.scale_x, entry.clone.translation_x, entry.clone.translation_y]
                : [1, 0, 0];
            const want = [target.scale, target.translationX, target.translationY];
            const label = item._taskbarFolderLabel;
            if (label) {
                look.push(label.translation_x, label.translation_y);
                want.push(target.pushX, target.pushY);
            }
            if (look.some((value, index) => Math.abs(value - want[index]) > 1e-3))
                off.push({look, want});
        }
        return off.length === 0 && surface.raised.size > 0 || JSON.stringify({raised: surface.raised.size, off});'
    folder_smooth_step 'popup.close(false);
        await sleep(300);
        state.registry.disconnectHighlightCloneChanged(state);
        global.stage.disconnectObject(state);
        taskbar.getAppFolderModel().removeFolder(state.folderId);
        global.settings.set_strv("favorite-apps", state.favorites);
        for (const key of ["app-folder-popup-appicon-hover-animation-type",
            "animate-appicon-hover-animation-type",
            "app-folder-popup-appicon-hover-animation-zoom",
            "app-folder-popup-appicon-hover-animation-travel",
            "app-folder-popup-appicon-hover-animation-extent",
            "app-folder-popup-appicon-hover-animation-duration",
            "animate-appicon-hover-animation-zoom",
            "animate-appicon-hover-animation-travel"])
            settings.reset(key);
        if (state.inhibited)
            St.Settings.get().inhibit_animations();
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", state.hotCorners);
        await move(...state.start);
        delete globalThis.testFolderSmooth;
        return true;'

    # A focused button draws the highlight of the settings, and the blur of its
    # state style (Active, or Pressed while focused) goes on the layer that draws
    # that state, mode included.
    # The hover, pressed and focus highlight strengths are retired: a value
    # still stored under their keys no longer scales the highlight, which draws
    # at 100 % (layer opacity 255, no inline stock colours of a strength above
    # 100).
    test "Check that a stored hover or focus highlight strength no longer scales the highlight"
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings.mainSettings;
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && !actor._taskbarFocused);
        if (!item)
            return "no unfocused app button";
        const look = async strength => {
            settings.set_int("classic-highlight-appicon-hover-opacity", strength);
            item.set_hover(true);
            await sleep(200);
            const shown = [item._taskbarHighlight.opacity,
                /background-gradient-start/.test(item._taskbarHighlight.get_style() ?? "")];
            item.set_hover(false);
            await sleep(100);
            return shown;
        };
        const hovered = [await look(50), await look(300)];
        settings.reset("classic-highlight-appicon-hover-opacity");
        const window = global.display.get_tab_list(0, null)[0];
        if (!window)
            return "no window to focus";
        Main.activateWindow(window);
        await sleep(300);
        const focused = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarFocused);
        if (!focused)
            return "no focused app button";
        const focusLook = async strength => {
            settings.set_int("glass-focus-highlight-opacity", strength);
            ext._core.taskbarController._appearanceController.syncHighlight(focused);
            await sleep(100);
            return [focused._taskbarHighlight.opacity,
                /background-gradient-start/.test(focused._taskbarHighlight.get_style() ?? "")];
        };
        const focus = [await focusLook(50), await focusLook(300)];
        settings.reset("glass-focus-highlight-opacity");
        const result = JSON.stringify({hovered, focus});
        return result === JSON.stringify({hovered: [[255, false], [255, false]],
            focus: [[255, false], [255, false]]}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    test "Check that a focused button takes the blur of its state style"
    result=$(shell_eval '(async () => {
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const taskbar = ext._core.taskbarController;
        const window = global.display.get_tab_list(0, null)[0];
        Main.activateWindow(window);
        const fill = {source: "custom", color: "rgb(35,120,190)", transparency: 70};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {blur: {name: "Blur", styles: {
            "appButtons-buttons-active": {background: fill, blur: {enabled: true, radius: 11, mode: "static"}},
            "appButtons-buttons-pressed": {background: fill, blur: {enabled: true, radius: 23, mode: "static"}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            highlight: "user:blur/appButtons-buttons-active",
            highlightPressed: "user:blur/appButtons-buttons-pressed",
        }));
        await sleep(400);
        const item = taskbar._appItems().find(actor => actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
        if (!item?._taskbarFocused)
            return "the editor button is not focused";
        const blur = () => {
            const options = item._taskbarHighlightBlur._overrides.get(item._taskbarHighlight);
            return options ? `${options.enabled} ${options.radius} ${options.mode}` : null;
        };
        const active = blur();
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [x, y] = item._taskbarButton.get_transformed_position();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + 10, y + 10);
        await sleep(150);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(250);
        const pressed = item._taskbarButton.pressed && blur();
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
        await sleep(250);
        Main.activateWindow(window);
        for (const key of ["style-library", "style-assignments"])
            settings.reset(key);
        await sleep(200);
        const result = JSON.stringify({active, pressed});
        return result === JSON.stringify({active: "true 11 static", pressed: "true 23 static"}) || result;
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    # At shutdown the Shell destroys the actors of the bar from C while the
    # extension stays enabled; the focus changes of the closing windows must not
    # sync a destroyed app button (its label is disposed).
    test "Check that a focus change skips an app button destroyed outside the taskbar"
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const taskbar = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.taskbarController;
        const isEditor = actor => actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop";
        const window = global.display.get_tab_list(0, null)[0];
        Main.activateWindow(window);
        await sleep(200);
        const item = taskbar._appItems().find(isEditor);
        if (!item)
            return "no editor item";
        item.destroy();
        window.minimize();
        await sleep(300);
        const tracked = taskbar._appItems().includes(item);
        window.unminimize();
        Main.activateWindow(window);
        taskbar._queueRedisplay();
        await sleep(500);
        const restored = taskbar._appItems().some(isEditor);
        return !tracked && restored || JSON.stringify({tracked, restored});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    kill "$editor"
    wait "$editor" || true
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

badge_and_icon_shadows() {
    # The notification badge border keeps its configured on-screen width while
    # icons scale during taskbar hover (Magnify, Simple), folder popup hover,
    # attention and click animations, while the badge itself still scales.
    test "Check that the notification badge border does not scale during animations"
    toggle EnableExtension 1
    check 'const {Clutter, Gio, GLib, Graphene, St} = imports.gi;
        const settings = ext._settings;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testBadgeBorder = {
            hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE),
            folderId: null,
            measure(item, entry = null) {
                const themeScale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
                const badge = item._taskbarNotificationBadge;
                const label = item._taskbarNotificationBadgeLabel;
                const container = entry?.cloneContainer ?? entry?.container ?? null;
                if (badge.get_opacity_override() === 0) {
                    let candidates = [];
                    if (container && entry?.clone) {
                        const kids = container.get_children();
                        const idx = kids.indexOf(entry.clone);
                        candidates = idx >= 0 ? kids.slice(idx + 1) : kids;
                    } else {
                        const walk = a => {
                            for (const c of a.get_children()) {
                                if (c === item._taskbarIconClickTarget)
                                    continue;
                                candidates.push(c);
                                walk(c);
                            }
                        };
                        walk(item._taskbarIconContainer);
                    }
                    const copy = candidates.find(a =>
                        a instanceof St.Widget && a.mapped && a.visible && a.opacity > 0 &&
                        a.get_theme_node().get_border_width(St.Side.TOP) > 0
                    );
                    const labelClone = candidates.find(a =>
                        a instanceof Clutter.Clone && a.source === label &&
                        a.mapped && a.visible && a.opacity > 0
                    );
                    if (!copy)
                        return {error: "badge hidden without visible border copy"};
                    const borderCss = copy.get_theme_node().get_border_width(St.Side.TOP) / themeScale;
                    const [rawW] = copy.get_size();
                    const [stageW] = copy.get_transformed_size();
                    return {
                        actor: "copy",
                        borderWidth: borderCss * (stageW / rawW),
                        stageWidth: stageW,
                        hasLabel: Boolean(labelClone),
                    };
                }
                const borderCss = badge.get_theme_node().get_border_width(St.Side.TOP) / themeScale;
                const [rawW] = badge.get_size();
                let stageW;
                if (entry?.clone && entry.source?.contains(badge)) {
                    const [srcW, srcH] = entry.source.get_size();
                    const [cloneW, cloneH] = entry.clone.get_size();
                    const sx = srcW > 0 ? cloneW / srcW : 1;
                    const sy = srcH > 0 ? cloneH / srcH : 1;
                    const map = (x, y) => {
                        const p = badge.apply_relative_transform_to_point(
                            entry.source, new Graphene.Point3D({x, y, z: 0}));
                        return entry.clone.apply_transform_to_point(
                            new Graphene.Point3D({x: p.x * sx, y: p.y * sy, z: 0}));
                    };
                    const p0 = map(0, 0);
                    const p1 = map(rawW, 0);
                    stageW = Math.hypot(p1.x - p0.x, p1.y - p0.y);
                } else {
                    [stageW] = badge.get_transformed_size();
                }
                return {
                    actor: "badge",
                    borderWidth: borderCss * (stageW / rawW),
                    stageWidth: stageW,
                    hasLabel: Boolean(label.mapped && label.visible),
                };
            },
        };
        desktop.set_boolean("enable-hot-corners", false);
        Main.overview.hide();
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]);
        settings.set_string("combine-app-buttons-mode", "always");
        settings.set_string("animate-appicon-hover-animation-type", "magnify");
        settings.set_value("animate-appicon-hover-animation-zoom",
            new GLib.Variant("a{sd}", {simple: 2.0, ripple: 2.0, magnify: 2.0}));
        settings.set_boolean("show-notification-badges", true);
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {badgeborder: {
            name: "Badge border test",
            styles: {
                "appButtons-badges-normal": {
                    background: {source: "custom", color: "rgb(224,27,36)", transparency: 0},
                    border: {source: "custom", color: "rgb(0,255,0)", width: 2, transparency: 0},
                    text: {source: "custom", color: "rgb(255,255,255)"},
                },
            },
        }}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            notificationBadges: "user:badgeborder/appButtons-badges-normal",
        }));
        ext._overlayModel._handleLauncherUpdate("badge-border-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.Calculator.desktop",
            {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
        ]));
        return true;'
    sleep 0.5
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve(); return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const state = global.testBadgeBorder;
        const move = async (x, y) => {
            for (let i = 0; i < 6; i++) {
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                await sleep(40);
            }
        };
        const item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(a => a.mapped && a._taskbarApp?.get_id() === "org.gnome.Calculator.desktop");
        if (!item)
            return "calculator item not found";
        await move(600, 300);
        await sleep(250);
        const rest = state.measure(item, null);
        state.restWidth = rest.stageWidth;
        if (Math.abs(rest.borderWidth - 2) > 0.5)
            return "rest border mismatch: " + JSON.stringify(rest);

        // 1. Taskbar hover Magnify
        const [ix, iy] = item.get_transformed_position();
        const [iw, ih] = item.get_transformed_size();
        await move(Math.round(ix + iw / 2), Math.round(iy + ih / 2));
        await sleep(500);
        const hoverCtrl = ext._core.taskbarController._iconHoverAnimationController;
        const magEntry = hoverCtrl._cloneController.get(item);
        if (!magEntry || magEntry.clone.scale_x < 1.8)
            return "magnify did not scale: " + JSON.stringify(magEntry?.clone?.scale_x);
        const mag = state.measure(item, magEntry);
        await move(600, 300);
        await sleep(400);
        const afterMagOverride = item._taskbarNotificationBadge.get_opacity_override();

        // 2. Taskbar hover Simple
        ext._settings.set_string("animate-appicon-hover-animation-type", "simple");
        await sleep(250);
        const [sx, sy] = item.get_transformed_position();
        const [sw, sh] = item.get_transformed_size();
        await move(Math.round(sx + sw / 2), Math.round(sy + sh / 2));
        await sleep(450);
        const simpleEntry = hoverCtrl._cloneController.get(item);
        if (!simpleEntry || simpleEntry.clone.scale_x < 1.8)
            return "simple hover did not scale: " + JSON.stringify(simpleEntry?.clone?.scale_x);
        const simple = state.measure(item, simpleEntry);
        await move(600, 300);
        await sleep(350);

        const ok = Math.abs(mag.borderWidth - 2) <= 0.5 && mag.stageWidth >= rest.stageWidth * 1.7 &&
            mag.hasLabel && afterMagOverride === -1 &&
            Math.abs(simple.borderWidth - 2) <= 0.5 && simple.stageWidth >= rest.stageWidth * 1.7 &&
            simple.hasLabel;
        return ok || JSON.stringify({rest, mag, afterMagOverride, simple});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    result=$(shell_eval '(async () => {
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
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    check 'const {Gio} = imports.gi;
        const settings = ext._settings;
        const state = global.testBadgeBorder;
        ext._core.taskbarController._appFolderPopupController.close(false);
        if (state.folderId)
            ext._core.taskbarController.getAppFolderModel().removeFolder(state.folderId);
        ext._overlayModel._removeLauncherSender("badge-border-test");
        for (const key of ["combine-app-buttons-mode", "animate-appicon-hover-animation-type",
            "animate-appicon-hover-animation-zoom", "show-notification-badges",
            "application-click-animation", "app-folder-popup-appicon-hover-animation-type",
            "app-folder-popup-appicon-hover-animation-zoom", "style-library", "style-assignments"])
            settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testBadgeBorder;
        return true;'
    sleep 0.5

    # The Weight shadow of an icon (styleEffectPaint.js:IconShadowEffect) samples
    # the icon's own texture, which the hover render scale makes twice the icon's
    # size, and lets the icon paint itself. An offscreen copy at the icon's rest
    # size was blown up by Magnify, so the zoomed icon came out soft and jagged
    # (35 px copy of a 64 px texture shown at about 72 px). Inside the icon the
    # zoomed picture is the same with and without the shadow, at Weight 1 (the
    # user's values) and at Weight 0 (St's own icon-shadow).
    test "Check that a shadowed icon stays as sharp as a plain one under Magnify"
    check 'const {Clutter, Gio} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testSharp = {hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop"]);
        ext._settings.set_string("animate-appicon-hover-animation-type", "magnify");
        return true;'
    sleep 0.8
    sharp_shot() {
        local box
        check 'const {GLib} = imports.gi;
            const settings = ext._settings;
            global.testSharp.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
            // The plain icon has the same style with an invisible St shadow.
            const fx = {color: "rgb(0,0,0)", transparency: '"$3"', size: '"$2"', spread: 16, offset: 0, angle: 180};
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {sharp: {name: "Sharp",
                partsRevision: 8, styles: {"appButtons-buttons-normal": {iconShadow: fx}}}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                iconRestIdle: "user:sharp/appButtons-buttons-normal",
                iconRestRunning: "user:sharp/appButtons-buttons-normal"}));
            return true;'
        sleep 0.8
        box=$(shell_eval "(async () => {
            const {GLib, Graphene} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup('$UUID').stateObj;
            const taskbar = ext._core.taskbarController;
            const item = taskbar.getItems().find(entry => entry.mapped &&
                entry._taskbarApp?.get_id?.() === 'org.gnome.Calculator.desktop');
            const [x, y] = item._taskbarButton.get_transformed_position();
            const [width, height] = item._taskbarButton.get_transformed_size();
            const clones = taskbar._iconHoverAnimationController._cloneController;
            let last = '';
            for (let step = 0; step < 40; step++) {
                global.testSharp.pointer.notify_absolute_motion(GLib.get_monotonic_time(),
                    Math.round(x + width / 2), Math.round(y + height / 2) + step % 2);
                await sleep(60);
                const entry = clones.get(item);
                if (!entry)
                    continue;
                const icon = item._taskbarIcon;
                const corner = (px, py) => entry.clone.apply_transform_to_point(icon.apply_relative_transform_to_point(
                    entry.source, new Graphene.Point3D({x: px, y: py, z: 0})));
                const start = corner(0, 0);
                const end = corner(icon.width, icon.height);
                const box = [start.x, start.y, end.x, end.y].map(Math.round).join(' ');
                if (box === last && step > 8)
                    return box;
                last = box;
            }
            return 'unsettled ' + last;
        })()")
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "No magnified icon: $box" >&2; exit 1; }
        sharp_box=${BASH_REMATCH[1]}
        screenshot "sharp-$1" >/dev/null
    }
    sharp_shot plain 0 100
    plain_box=$sharp_box
    sharp_shot weight1 1 75
    [[ $sharp_box == "$plain_box" ]] || { echo "Magnify moved: $plain_box, $sharp_box" >&2; exit 1; }
    sharp_shot weight0 0 75
    [[ $sharp_box == "$plain_box" ]] || { echo "Magnify moved: $plain_box, $sharp_box" >&2; exit 1; }
    python3 -I tests/shell/screenshots.py sharp-shadow "$OUT_DIR" $plain_box || exit 1
    check 'const {Gio} = imports.gi;
        const state = global.testSharp;
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 300);
        for (const key of ["animate-appicon-hover-animation-type", "style-library", "style-assignments"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testSharp;
        return true;'
    sleep 0.5

    # A folder icon shows the icon shadow of its state like an app icon, in
    # every arrangement. With overlapping icons outlined (Midnight Glass: Fan),
    # the folder hides its icons and draws them as one picture on a drawing
    # area, which no icon-shadow rule reaches; the layer takes the shadow
    # around the whole picture (taskbarAppFolderIcon.js:setIconShadow).
    test "Check that a folder icon shows the icon shadow in every arrangement"
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        global.testFolderShadow = {favorites: global.settings.get_strv("favorite-apps")};
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop",
            "simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop", "simple-taskbar-test-03.desktop"]);
        settings.set_boolean("app-folder-icon-cutout", true);
        const fx = {color: "rgb(255,0,0)", transparency: 0, size: 2, spread: 3, offset: 0, angle: 180};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {folder: {name: "Folder",
            partsRevision: 8, styles: {"appButtons-buttons-normal": {iconShadow: fx}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            iconRestIdle: "user:folder/appButtons-buttons-normal",
            iconRestRunning: "user:folder/appButtons-buttons-normal"}));
        return true;'
    sleep 0.6
    check 'global.testFolderShadow.id = ext._core.taskbarController.getAppFolderModel().createFolder(
            "org.gnome.Calculator.desktop", "org.gnome.TextEditor.desktop");
        return Boolean(global.testFolderShadow.id);'
    sleep 0.4
    check 'const model = ext._core.taskbarController.getAppFolderModel();
        for (const app of ["simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop", "simple-taskbar-test-03.desktop"])
            model.addApp(global.testFolderShadow.id, app);
        return true;'
    folder_styles=$(sed -n '/<key name="app-folder-icon-style"/,/<\/choices>/s/.*<choice value="\([a-z-]*\)".*/\1/p' \
        schemas/org.gnome.shell.extensions.simple-taskbar.gschema.xml)
    folder_boxes=()
    for style in $folder_styles; do
        # Each arrangement rebuilds the folder icon; the outline layer draws
        # once its picture is rendered in an idle.
        box=$(shell_eval "(async () => {
            const {GLib} = imports.gi;
            const ext = Main.extensionManager.lookup('$UUID').stateObj;
            ext._settings.set_string('app-folder-icon-style', '$style');
            for (let wait = 0; wait < 40; wait++) {
                await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                    resolve();
                    return GLib.SOURCE_REMOVE;
                }));
                const item = ext._core.taskbarController.getItems().find(entry => entry.mapped &&
                    entry._taskbarApp?._simpleTaskbarAppFolder);
                const icon = item?._taskbarIcon;
                if (wait < 3 || !icon || icon._cutoutIdleId || (icon._cutoutLayer && !icon._cutoutSurface))
                    continue;
                const [x, y] = icon.get_transformed_position();
                const [width, height] = icon.get_transformed_size();
                return [x, y, x + width, y + height].map(Math.round).join(' ');
            }
            return 'unsettled';
        })()")
        [[ $box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "No folder icon ($style): $box" >&2; exit 1; }
        folder_boxes+=("$style ${BASH_REMATCH[1]}")
        screenshot "folder-shadow-$style" >/dev/null
    done
    python3 -I tests/shell/screenshots.py folder-shadow "$OUT_DIR" "${folder_boxes[@]}" || exit 1
    check 'const state = global.testFolderShadow;
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.id);
        for (const key of ["app-folder-icon-cutout", "app-folder-icon-style", "style-library", "style-assignments"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        delete global.testFolderShadow;
        return true;'
    sleep 0.5
}
