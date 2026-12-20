# SPDX-License-Identifier: GPL-2.0-or-later
window_preview_styles() {
    test "Check that a window hover preview draws its miniature style"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    result=$(shell_eval '(async () => {
        const {Clutter, GLib} = imports.gi;
        const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const library = settings.get_string("style-library");
        const assignments = settings.get_value("style-assignments");
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {mini: {name: "Mini", styles: {
            "windowPopups-miniatures-normal": {
                padding: {top: 8, right: 6, bottom: 4, left: 2},
                border: {source: "custom", color: "rgb(16, 200, 80)", transparency: 40, width: 3},
                shadow: {size: 3, spread: 5}, options: {"window-preview-miniature-max-size": 100},
            },
            "windowPopups-miniatures-hover": {inherit: ["shadow", "padding"],
                border: {source: "custom", color: "rgb(240, 32, 96)", width: 4}},
            "windowPopups-titles-hover": {text: {source: "custom", color: "rgb(240, 32, 96)"}},
            "windowPopups-cards-normal": {margin: {top: 5, right: 8, bottom: 6, left: 3},
                padding: {top: 2, right: 3, bottom: 4, left: 5}},
            "windowPopups-popups-normal": {margin: {top: 4, right: 7, bottom: 10, left: 2},
                padding: {top: 7, right: 9, bottom: 5, left: 3}},
            "windowPopups-closeButtons-normal": {background: {source: "custom", color: "rgb(200,10,20)"},
                text: {source: "custom", color: "rgb(10,220,30)"},
                options: {"window-preview-close-button-position": "bottom-left",
                    "window-preview-close-button-offset-x": 4, "window-preview-close-button-offset-y": -3}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            previewCloseButton: "user:mini/windowPopups-closeButtons-normal",
            previewCloseButtonHover: "user:mini/windowPopups-closeButtons-normal",
            previewMiniature: "user:mini/windowPopups-miniatures-normal",
            previewMiniatureHover: "user:mini/windowPopups-miniatures-hover",
            previewTitleHover: "user:mini/windowPopups-titles-hover",
            previewItemRest: "user:mini/windowPopups-cards-normal",
            previewPopup: "user:mini/windowPopups-popups-normal",
        }));
        const previews = ext._core.windowPreviews;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [oldX, oldY] = global.get_pointer();
        const move = (x, y) => pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        try {
            move(400, 400);
            await wait(100);
            Main.overview.hide();
            for (let attempt = 0; Main.overview.visible && attempt < 20; attempt++)
                await wait(80);
            const item = ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_n_windows());
            const [x, y] = item.get_transformed_position();
            const [width, height] = item.get_transformed_size();
            move(x + width / 2, y + height / 2 - 60);
            await wait(80);
            move(x + width / 2, y + height / 2);
            await wait(900);
            const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
            if (!menu?.isOpen)
                return "Hover did not open a preview";
            const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
                actor.get_children().map(child => find(child, css)).find(Boolean);
            const thumbnail = find(menu.box, "simple-taskbar-preview-thumbnail");
            const clone = thumbnail.get_first_child();
            const host = thumbnail.get_parent();
            const card = find(menu.box, "simple-taskbar-preview-item");
            const result = [Math.max(...clone.get_size()), host.margin_top,
                host.get_theme_node().get_vertical_padding(),
                Boolean(host.get_effect("simple-taskbar-style-effects")) && !host.clip_to_allocation,
                card.margin_right, card.get_theme_node().get_vertical_padding(),
                menu.box.margin_bottom, menu.box.get_theme_node().get_vertical_padding()];
            // The miniature has no margins: only its padding surrounds the clone.
            if (JSON.stringify(result) !== "[100,0,12,true,8,6,10,12]")
                return result;
            const border = thumbnail.get_last_child();
            const node = border.get_theme_node();
            const side = imports.gi.St.Side.TOP;
            if (node.get_border_width(side) !== 3 || node.get_border_color(side).to_string() !== "#10c85099" ||
                border.width !== thumbnail.width || border.height !== thumbnail.height)
                return "Miniature border does not cover the thumbnail at the configured width and transparency";
            // The padding surrounds the clone inside the surface that paints the shadow.
            if (host.width - thumbnail.width !== 8)
                return `Miniature padding: ${host.width - thumbnail.width}`;
            const [cardX, cardY] = card.get_transformed_position();
            const [cardWidth, cardHeight] = card.get_transformed_size();
            move(cardX + cardWidth / 2, cardY + cardHeight / 2);
            await wait(250);
            const label = find(menu.box, "simple-taskbar-preview-title");
            const hovered = thumbnail.get_last_child().get_theme_node();
            // The close button takes the colours, corner and offsets of its style.
            const close = find(menu.box, "simple-taskbar-preview-close");
            const closeBin = close?.get_parent();
            const [closeX, closeY] = close?.get_transformed_position() ?? [];
            const preview = closeBin?.get_parent();
            const [previewX, previewY] = preview?.get_transformed_position() ?? [];
            const [previewWidth, previewHeight] = preview?.get_transformed_size() ?? [];
            const closeLook = close && [close.get_theme_node().get_background_color().to_string(),
                close.child.get_theme_node().get_foreground_color().to_string(),
                closeBin.translation_x, closeBin.translation_y,
                closeX < previewX + previewWidth / 2, closeY > previewY + previewHeight / 2];
            if (JSON.stringify(closeLook) !== JSON.stringify(["#c80a14ff", "#0adc1eff", 4, -3, true, true]))
                return `Close button: ${JSON.stringify(closeLook)}`;
            return (card.hover && label.get_theme_node().get_foreground_color().to_string() === "#f02060ff" &&
                hovered.get_border_width(side) === 4 && hovered.get_border_color(side).to_string() === "#f02060ff" &&
                host.get_theme_node().get_vertical_padding() === 12 &&
                Boolean(host.get_effect("simple-taskbar-style-effects"))) || "Miniature or title did not use Hover";
        } finally {
            move(oldX, oldY);
            previews.hide();
            settings.set_value("style-assignments", assignments);
            settings.set_string("style-library", library);
        }
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    test "Check that Alt-Tab cards and titles take corners apart from the hover previews"
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {r: {name: "R", partsRevision: 1, styles: {
            "windowPopups-cards-normal": {radius: 4},
            "windowPopups-titles-normal": {radius: 3},
            "altTab-cards-normal": {radius: 22},
            "altTab-titles-normal": {radius: 7},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            previewItemRest: "user:r/windowPopups-cards-normal",
            previewTitle: "user:r/windowPopups-titles-normal",
            altTabItemRest: "user:r/altTab-cards-normal",
            altTabTitle: "user:r/altTab-titles-normal",
        }));
        globalThis.altTabCorners = null;
        const grid = ext._gridAltTabController;
        const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 300,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            Main.uiGroup.add_child(popup);
            popup.add_child(popup._switcherList);
            const card = popup._switcherList.cards[0];
            globalThis.altTabCorners = [card.get_theme_node().get_border_radius(0),
                card._title.get_theme_node().get_border_radius(0),
                settings.get_int("window-card-corner-radius"), settings.get_int("window-title-corner-radius")];
            popup.destroy();
        }).catch(error => {
            globalThis.altTabCorners = String(error);
        });
        return true;'
    sleep 1
    check 'const corners = globalThis.altTabCorners;
        delete globalThis.altTabCorners;
        ext._settings.reset("style-library");
        ext._settings.reset("style-assignments");
        return JSON.stringify(corners) === "[22,7,4,3]" || corners;'

    # Alt-Tab previews take a height below the old 120 px floor and a width
    # limit from the miniature style.
    test "Check the Alt-Tab preview height and width limits"
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {s: {name: "S", partsRevision: 2, styles: {
            "altTab-miniatures-normal": {options: {"grid-alt-tab-max-card-width": 80}},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            altTabMiniature: "user:s/altTab-miniatures-normal",
        }));
        globalThis.altTabSizes = null;
        const grid = ext._gridAltTabController;
        const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 60,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            Main.uiGroup.add_child(popup);
            popup.add_child(popup._switcherList);
            const find = (actor, css) => actor.has_style_class_name?.(css) ? actor :
                actor.get_children().map(child => find(child, css)).find(Boolean);
            const preview = find(popup._switcherList.cards[0], "simple-taskbar-grid-alt-tab-preview");
            globalThis.altTabSizes = [grid._styleSettings.get_int("grid-alt-tab-max-card-width"),
                preview.height, preview.width <= 80, preview.width > 0];
            popup.destroy();
        }).catch(error => {
            globalThis.altTabSizes = String(error);
        });
        return true;'
    sleep 1
    check 'const sizes = globalThis.altTabSizes;
        delete globalThis.altTabSizes;
        ext._settings.reset("style-library");
        ext._settings.reset("style-assignments");
        return JSON.stringify(sizes) === "[80,60,true,true]" || sizes;'
    # A style's text alignment moves the text within the room its element gives
    # it: app labels (fixed width, in the button's height), a tooltip, Start menu
    # items, window preview and Alt-Tab titles; button widths stay.
    test "Check text alignment of app labels, a tooltip, Start menu items and titles"
    # Each step is an eval of its own, under the D-Bus timeout.
    align_wait() {
        for ((attempt=0; attempt<150; attempt++)); do
            [[ $(shell_eval "Boolean(globalThis.$1)") == "(true, 'true')" ]] && return
            sleep 0.1
        done
    }
    check 'const {GLib, St} = imports.gi;
        const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const settings = ext._settings;
        settings.set_string("combine-app-buttons-mode", "never");
        settings.set_boolean("hide-app-labels", false);
        settings.set_boolean("group-apps-use-fixed-width", true);
        settings.set_boolean("windows-start-menu-enabled", true);
        const find = (actor, test) => test(actor) ? actor :
            actor.get_children().map(child => find(child, test)).find(Boolean);
        const offset = actor => {
            const [x, y] = actor.get_transformed_position();
            const [px, py] = actor.get_parent().get_transformed_position();
            return [Math.round(x - px), Math.round(y - py)];
        };
        const menu = ext._core.startButtonController._menuController.startMenu;
        const tooltips = ext._core.windowPreviews._tooltipController;
        const measure = async () => {
            const label = find(global.stage, actor => actor.has_style_class_name?.("simple-taskbar-app-label") &&
                actor.mapped);
            const button = label.get_parent();
            const app = {y: offset(label)[1], bottom: offset(label)[1] + label.height === button.height,
                line: label.clutter_text.line_alignment,
                widths: ext._core.taskbarController.getOrderedApplicationItems().map(item => item.width)};
            const item = ext._core.taskbarController.getOrderedApplicationItems().find(actor => actor.mapped);
            tooltips._showTooltip(item);
            await wait(200);
            const tip = tooltips._appTooltip;
            const tooltip = [tip.clutter_text.line_alignment, tip.clutter_text.y_align];
            tooltips.hide(false);
            menu.open();
            menu._showAllApps();
            await wait(500);
            const category = find(menu._menu.actor, actor => actor instanceof St.Label && actor.mapped &&
                actor.text === "All");
            const appLabel = find(menu._menu.actor, actor => actor instanceof St.Label && actor.mapped &&
                actor.text === "Calculator");
            const start = {category: offset(category)[0], app: offset(appLabel)[1],
                appLine: appLabel.clutter_text.line_alignment};
            menu.close(false);
            await wait(300);
            Main.overview.hide();
            const editor = ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            ext._core.windowPreviews.show(editor);
            await wait(800);
            const windowTitle = editor._taskbarApp.get_windows()[0].get_title();
            const previewMenu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton);
            const title = previewMenu?.isOpen ? find(previewMenu.box, actor => actor instanceof St.Label &&
                actor.text === windowTitle) : null;
            const preview = title?.clutter_text.line_alignment ?? "no preview title";
            ext._core.windowPreviews.hide();
            await wait(300);
            const grid = ext._gridAltTabController;
            const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
            const module = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 300,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            Main.uiGroup.add_child(popup);
            if (!popup._switcherList.get_parent())
                popup.add_child(popup._switcherList);
            popup.visible = true;
            await wait(300);
            const altTab = offset(popup._switcherList.cards[0]._title)[0];
            popup.destroy();
            return {app, tooltip, start, preview, altTab};
        };
        globalThis.alignMeasure = measure;
        return true;'
    sleep 0.6
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignBefore = value;
        }, error => {
            globalThis.alignBefore = String(error);
        });
        return true;'
    align_wait alignBefore
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        const aligned = {textHalign: "right", textValign: "bottom"};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 2, styles: {
            "appButtons-buttons-normal": aligned, "tooltips-tooltips-normal": aligned,
            "startMenu-apps-normal": aligned, "startMenu-buttons-normal": aligned,
            "windowPopups-titles-normal": aligned, "altTab-titles-normal": aligned,
        }}}}));
        const style = id => `user:a/${id}`;
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            appLabels: style("appButtons-buttons-normal"),
            iconRestRunning: style("appButtons-buttons-normal"),
            tooltipPopup: style("tooltips-tooltips-normal"),
            startMenuAppRestIdle: style("startMenu-apps-normal"),
            startMenuAppRestRunning: style("startMenu-apps-normal"),
            startMenuCategoryRest: style("startMenu-buttons-normal"),
            previewTitle: style("windowPopups-titles-normal"),
            altTabTitle: style("altTab-titles-normal"),
        }));
        return Boolean(globalThis.alignBefore);'
    sleep 0.6
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignAfter = value;
        }, error => {
            globalThis.alignAfter = String(error);
        });
        return true;'
    align_wait alignAfter
    check 'ext._settings.reset("style-assignments");
        ext._settings.reset("style-library");
        return true;'
    sleep 0.6
    check 'globalThis.alignMeasure().then(value => {
            globalThis.alignRestored = value;
        }, error => {
            globalThis.alignRestored = String(error);
        });
        return true;'
    align_wait alignRestored
    check 'const {Clutter, Pango} = imports.gi;
        const {alignBefore: before, alignAfter: after, alignRestored: restored} = globalThis;
        ext._core.startButtonController._menuController.startMenu.close(false);
        ["combine-app-buttons-mode", "hide-app-labels", "group-apps-use-fixed-width", "windows-start-menu-enabled"]
            .forEach(key => ext._settings.reset(key));
        for (const name of ["alignMeasure", "alignBefore", "alignAfter", "alignRestored"])
            delete globalThis[name];
        const {RIGHT, LEFT} = Pango.Alignment;
        const checks = [
            after.app.y > before.app.y, after.app.bottom, after.app.line === RIGHT,
            JSON.stringify(after.app.widths) === JSON.stringify(before.app.widths),
            after.tooltip[0] === RIGHT, after.tooltip[1] === Clutter.ActorAlign.END,
            after.start.category > before.start.category, after.start.app > before.start.app,
            after.start.appLine === RIGHT, after.preview === RIGHT, after.altTab > before.altTab,
            JSON.stringify(restored) === JSON.stringify(before), before.app.line === LEFT,
        ];
        return checks.every(Boolean) || JSON.stringify({checks, before, after, restored});'

    # The highlight places of a focused button keep their alignment in an element
    # field; an Active style alone must still align the label of that button.
    test "Check that an Active style alone aligns the label of the focused button"
    result=$(shell_eval '(async () => {
        const {GLib, Pango} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        settings.set_string("combine-app-buttons-mode", "never");
        settings.set_boolean("hide-app-labels", false);
        settings.set_boolean("group-apps-use-fixed-width", true);
        const editor = () => ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
        await sleep(500);
        const window = editor()?._taskbarApp.get_windows()[0];
        if (!window)
            return "no editor window";
        Main.activateWindow(window);
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
            "appButtons-buttons-active": {textHalign: "right"},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {highlight: "user:a/appButtons-buttons-active"}));
        await sleep(600);
        const item = editor();
        const result = {focused: item._taskbarFocused, right: item._taskbarLabel.clutter_text.line_alignment === Pango.Alignment.RIGHT};
        for (const key of ["style-assignments", "style-library", "combine-app-buttons-mode", "hide-app-labels",
            "group-apps-use-fixed-width"])
            settings.reset(key);
        await sleep(300);
        return result.focused && result.right || JSON.stringify(result);
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    test "Check all Alt-Tab title alignments against the title box"
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const extension = Main.extensionManager.lookup("'"$UUID"'");
        const ext = extension.stateObj;
        const {GridAltTabPopup} = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        const settings = ext._settings;
        const library = settings.get_string("style-library");
        const assignments = settings.get_value("style-assignments");
        const popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        Main.uiGroup.add_child(popup);
        popup.add_child(popup._switcherList);
        popup.visible = true;
        try {
            const card = popup._switcherList.cards[0];
            card._title.text = "Hi";
            const results = [];
            for (const [textHalign, textValign, fraction] of [
                ["left", "top", 0], ["center", "center", 0.5], ["right", "bottom", 1],
            ]) {
                settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
                    "altTab-titles-normal": {textHalign, textValign},
                }}}}));
                settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                    altTabTitle: "user:a/altTab-titles-normal",
                }));
                await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                    resolve();
                    return GLib.SOURCE_REMOVE;
                }));
                const label = card._title.get_allocation_box();
                const box = card._title.get_parent();
                const free = [box.width - label.get_width(), box.height - label.get_height()];
                results.push([label.x1, label.y1, ...free]);
                if (free.some(size => size <= 1) || [label.x1, label.y1].some((offset, axis) =>
                    Math.abs(offset - free[axis] * fraction) > 1))
                    return JSON.stringify(results);
            }
            return true;
        } finally {
            popup.destroy();
            settings.set_string("style-library", library);
            settings.set_value("style-assignments", assignments);
        }
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    # As in Alt-Tab, a vertical alignment gives the preview title the height of
    # the preview icon (shown or not) to move in; without one the title keeps
    # its height. The alignment of a card reaches its title too.
    test "Check all window preview title vertical alignments"
    result=$(shell_eval '(async () => {
        const {GLib, St} = imports.gi;
        const ext = Main.extensionManager.lookup("'"$UUID"'").stateObj;
        const settings = ext._settings;
        const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const find = (actor, test) => test(actor) ? actor :
            actor.get_children().map(child => find(child, test)).find(Boolean);
        const library = settings.get_string("style-library");
        const assignments = settings.get_value("style-assignments");
        const style = (part, styles) => {
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", Object.fromEntries(Object.keys(styles)
                .map(id => [part[id], `user:a/${id}`]))));
        };
        const editor = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
        settings.set_boolean("window-preview-icon-visible", false);
        settings.set_int("window-preview-icon-size", 48);
        Main.overview.hide();
        await wait(300);
        try {
            for (let attempt = 0; attempt < 10 && !Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton)?.isOpen; attempt++) {
                ext._core.windowPreviews.show(editor);
                await wait(300);
            }
            const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton);
            const label = find(menu.box, actor => actor.has_style_class_name?.("simple-taskbar-preview-title"));
            label.text = "Hi";
            await wait(100);
            const plain = label.height;
            const results = [plain];
            const cases = [
                ["windowPopups-titles-normal", "top", 0], ["windowPopups-titles-normal", "center", 0.5],
                ["windowPopups-titles-normal", "bottom", 1], ["windowPopups-cards-normal", "bottom", 1],
            ];
            for (const [id, textValign, fraction] of cases) {
                style({"windowPopups-titles-normal": "previewTitle", "windowPopups-cards-normal": "previewItemRest"},
                    {[id]: {textValign}});
                await wait(150);
                const text = label.clutter_text.get_allocation_box();
                const node = label.get_theme_node();
                const edge = side => node.get_padding(side) + node.get_border_width(side);
                const top = edge(St.Side.TOP);
                const free = label.height - top - edge(St.Side.BOTTOM) - text.get_height();
                results.push([text.y1 - top, free]);
                if (free < 20 || Math.abs(text.y1 - top - free * fraction) > 1)
                    return JSON.stringify(results);
            }
            style({"windowPopups-titles-normal": "previewTitle"}, {"windowPopups-titles-normal": {textHalign: "right"}});
            await wait(150);
            results.push(label.height);
            if (label.height !== plain)
                return JSON.stringify(results);
            return true;
        } finally {
            ext._core.windowPreviews.hide();
            settings.set_string("style-library", library);
            settings.set_value("style-assignments", assignments);
            settings.reset("window-preview-icon-visible");
            settings.reset("window-preview-icon-size");
        }
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]

    # Alt-Tab parts: the icon over the bottom centre of the miniature, the
    # padding of every part in the allocations (the grid sizes the card with
    # its largest state), and the title of each card state.
    test "Check the Alt-Tab icon, paddings and title states"
    check 'const settings = ext._settings;
        const pad = n => ({top: n, right: n, bottom: n, left: n});
        const text = color => ({source: "custom", color, transparency: 0});
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 4, styles: {
            "altTab-popups-normal": {padding: pad(30)},
            "altTab-cards-normal": {padding: {top: 20, right: 30, bottom: 20, left: 30}},
            "altTab-cards-hover": {padding: pad(24), background: {source: "custom", color: "rgb(16, 24, 48)", transparency: 40},
                blur: {enabled: true, radius: 12},
                shadow: {spread: 5}, glow: {spread: 4}, iconShadow: {spread: 3}, textShadow: {spread: 2}},
            "altTab-titles-normal": {text: text("rgb(255,0,0)"), padding: pad(4)},
            "altTab-titles-hover": {text: text("rgb(0,255,0)")},
            "altTab-titles-pressed": {text: text("rgb(0,0,255)")},
            "altTab-titles-attention": {text: text("rgb(255,255,0)")},
            "altTab-icons-normal": {padding: pad(8), options: {"grid-alt-tab-icon-size": 32,
                "grid-alt-tab-icon-position": "preview", "grid-alt-tab-icon-x-align": "center",
                "grid-alt-tab-icon-y-align": "end"}},
            "altTab-miniatures-normal": {padding: pad(6), radius: 16},
            "altTab-miniatures-hover": {inherit: ["padding", "radius"],
                border: {source: "custom", color: "rgb(240, 32, 96)", width: 4}},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", Object.fromEntries([
            ["gridAltTabPopup", "popups-normal"], ["altTabItemRest", "cards-normal"],
            ["gridAltTabHighlight", "cards-hover"], ["altTabTitle", "titles-normal"],
            ["altTabTitleHover", "titles-hover"], ["altTabTitlePressed", "titles-pressed"],
            ["altTabTitleAttention", "titles-attention"], ["altTabIcon", "icons-normal"],
            ["altTabMiniature", "miniatures-normal"], ["altTabMiniatureHover", "miniatures-hover"],
        ].map(([placeId, id]) => [placeId, `user:a/altTab-${id}`]))));
        globalThis.altTabParts = null;
        const grid = ext._gridAltTabController;
        const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            Main.uiGroup.add_child(popup);
            popup.add_child(popup._switcherList);
            popup.visible = true;
            globalThis.altTabParts = {popup};
        }).catch(error => {
            globalThis.altTabParts = String(error);
        });
        return true;'
    sleep 1
    check 'globalThis.altTabParts.popup._switcherList.highlight(0);
        return true;'
    sleep 0.3
    check 'const list = globalThis.altTabParts.popup._switcherList;
        const card = list.cards[0];
        const surface = card._blur._surfaces.get(card);
        list.highlight(-1);
        return surface?.actor.get_parent() === card.get_parent();'
    sleep 0.3
    check 'return (async () => {
        const {popup} = globalThis.altTabParts;
        const list = popup._switcherList;
        const card = list.cards[0];
        const box = actor => {
            const [x, y] = actor.get_transformed_position();
            return {x: Math.round(x), y: Math.round(y), width: actor.width, height: actor.height};
        };
        const padding = actor => actor.get_theme_node().get_padding(imports.gi.St.Side.TOP);
        const color = () => card._title.get_theme_node().get_foreground_color().to_string();
        const sync = () => list._syncCardStyle(card);
        const [cardBox, miniature, icon] = [box(card), box(card._miniature), box(card._icon)];
        const result = [padding(list), padding(card), card.get_theme_node().get_padding(imports.gi.St.Side.LEFT),
            padding(card._title), padding(card._miniature), card._window.get_theme_node().get_border_radius(0),
            Boolean(card._window.get_effect("simple-taskbar-preview-round-clip")),
            card._icon.icon_size, padding(card._icon), card._icon.get_parent() === card._miniature,
            // Centred at the bottom inside the miniature padding.
            Math.abs(icon.x + icon.width / 2 - (miniature.x + miniature.width / 2)) <= 1,
            icon.y + icon.height === miniature.y + miniature.height - 6,
            // The card holds the preview, the largest card padding and the
            // miniature padding, and nothing reaches out of it.
            card.width === card._preview.width + 4 + 60 + 12,
            miniature.y + miniature.height <= cardBox.y + cardBox.height &&
                miniature.x + miniature.width <= cardBox.x + cardBox.width, color()];
        // The preview shows the frame of the window, without the margin that
        // client-side decorations draw their shadow in.
        const frame = card.window.get_frame_rect();
        const buffer = card.window.get_buffer_rect();
        const scale = card._window.width / frame.width;
        const clone = card._window.get_first_child();
        result.push(Math.abs(card._window.height - frame.height * scale) <= 1,
            Math.abs(clone.x + (frame.x - buffer.x) * scale) <= 1 && Math.abs(clone.y + (frame.y - buffer.y) * scale) <= 1);
        list.highlight(0);
        // Adding the Hover miniature border queues an allocation. Compare the
        // card after that allocation, when the border is actually visible.
        await new Promise(resolve => imports.gi.GLib.timeout_add(imports.gi.GLib.PRIORITY_DEFAULT, 150, () => {
            resolve();
            return imports.gi.GLib.SOURCE_REMOVE;
        }));
        result.push(padding(card), card.height === cardBox.height || [cardBox.height, card.height], color());
        const hoverEffect = card.get_effect("simple-taskbar-style-effects");
        const [iconShadow] = card._icon.get_theme_node().lookup_shadow("icon-shadow", false);
        result.push(Boolean(hoverEffect?._shadow && hoverEffect?._glow), iconShadow,
            card._title.get_style().includes("text-shadow:"));
        result.push(card._window.get_last_child().get_theme_node().get_border_width(imports.gi.St.Side.TOP) === 4,
            padding(card._miniature) === 6);
        card.pointerPressed = true;
        sync();
        result.push(color(), card._window._miniatureBorder === null);
        card.pointerPressed = false;
        list.highlight(-1);
        card.remove_style_pseudo_class("selected");
        const window = card.window;
        card.window = new Proxy(window, {get: (target, key) => key === "demands_attention" ? true
            : typeof target[key] === "function" ? target[key].bind(target) : target[key]});
        sync();
        result.push(color());
        card.window = window;
        popup.destroy();
        delete globalThis.altTabParts;
        const expected = [30, 20, 30, 4, 6, 16, true, 32, 8, true, true, true, true, true, "#ff0000ff",
            true, true, 24, true, "#00ff00ff", true, true, true, true, true, "#0000ffff", true, "#ffff00ff"];
        return JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);
    })()'
    # Hidden, the icon is not made at all.
    check 'const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", partsRevision: 4, styles: {
            "altTab-icons-normal": {options: {"grid-alt-tab-icon-visible": false}},
        }}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {altTabIcon: "user:a/altTab-icons-normal"}));
        globalThis.altTabIcon = null;
        const grid = ext._gridAltTabController;
        const extension = Main.extensionManager.lookup("'"$UUID"'");
        import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            const card = popup._switcherList.cards[0];
            globalThis.altTabIcon = [card._icon, card._title.get_parent().get_n_children()];
            popup.destroy();
        }).catch(error => {
            globalThis.altTabIcon = String(error);
        });
        return true;'
    sleep 1
    check 'const icon = globalThis.altTabIcon;
        delete globalThis.altTabIcon;
        ext._settings.reset("style-library");
        ext._settings.reset("style-assignments");
        return JSON.stringify(icon) === "[null,1]" || JSON.stringify(icon);'
}

preview_volume() {
    # The volume bubble of a preview media strip opens from its button, and a press
    # on its slider changes the volume and leaves it open. The bubble lies outside
    # the preview menu, so a folder popup whose member owns the preview took the
    # press for one outside and closed itself, the preview and the bubble.
    test "Check that the preview volume slider takes a press"
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    gjs -m tests/fixtures/mprisPlayer.js &
    player=$!
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '1')" ]] &&
            gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
                --method org.freedesktop.DBus.NameHasOwner org.mpris.MediaPlayer2.SimpleTaskbarTest |
                grep -q true && break
        sleep 0.1
    done
    check 'const {Clutter, Gio} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        global.testVolume = {hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        Main.overview.hide();
        const settings = ext._settings;
        settings.set_boolean("window-preview-media-controls-enabled", true);
        settings.set_int("show-window-previews-timeout", 100);
        settings.set_string("animate-appicon-hover-animation-type", "none");
        return true;'
    sleep 0.6

    # Opens the editor folder popup by a click, or by hovering its icon.
    volume_folder() {
        check 'const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
            global.settings.set_strv("favorite-apps", apps);
            global.testVolume.folder = ext._core.taskbarController.getAppFolderModel()
                .createFolder(apps[0], apps[1]);
            return true;'
        sleep 0.8
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const taskbar = ext._core.taskbarController;
            const folder = taskbar.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
            if (!folder)
                return "no folder icon";
            if ('"$1"') {
                const [x, y] = folder.get_transformed_position();
                const [width, height] = folder.get_transformed_size();
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 600, 300);
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            } else {
                taskbar.toggleAppFolderPopup(folder, folder);
            }
            return true;'
        sleep 0.8
        check 'const surface = ext._core.taskbarController._appFolderPopupController._surface;
            if (!surface || Boolean(surface.hoverOpened) !== '"$1"')
                return "folder popup: " + surface?.hoverOpened;
            global.testVolume.member = surface.members.map(({item}) => item)
                .find(item => item._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            return Boolean(global.testVolume.member) || "no editor member";'
    }

    # Opens the preview of the editor, its volume bubble, and presses on the slider.
    volume_press() {
        result=$(shell_eval '(async () => {
            const {GLib} = imports.gi;
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const state = global.testVolume;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            // The first motions of a new virtual pointer can stop short.
            const move = async (x, y) => {
                for (let attempt = 0; attempt < 8; attempt++) {
                    state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                    await sleep(40);
                    const [px, py] = global.get_pointer();
                    if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                        break;
                }
            };
            const item = state.member ?? ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            if (!item)
                return "editor item not found";
            const [x, y] = item.get_transformed_position();
            const [width, height] = item.get_transformed_size();
            const menu = () => Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
            // A member is reached from the open folder popup, a bar item from above.
            for (let tries = 0; tries < 3 && !menu()?.isOpen; tries++) {
                if (!state.member)
                    await move(Math.round(x + width / 2), Math.round(y - 40));
                await move(Math.round(x + width / 2), Math.round(y + height / 2));
                for (let attempt = 0; attempt < 10 && !menu()?.isOpen; attempt++)
                    await sleep(100);
            }
            await sleep(300);
            return menu()?.isOpen === true || "preview did not open";
        })()')
        echo "$result"
        [[ $result == "(true, 'true')" ]]
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const item = state.member ?? ext._core.taskbarController.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
            const find = actor => actor.has_style_class_name?.("simple-taskbar-preview-media-volume-button")
                ? actor : actor.get_children().map(find).find(Boolean);
            const button = find(Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton).box);
            if (!button?.mapped)
                return "no volume button";
            const [x, y] = button.get_transformed_position();
            const [width, height] = button.get_transformed_size();
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            return true;'
        sleep 0.3
        check 'const {Clutter, GLib} = imports.gi;
            const {pointer} = global.testVolume;
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            return true;'
        sleep 0.3
        # With the popup opened by hovering, the pointer rests on the part of the
        # bubble beyond the preview box, past every leave delay.
        if [[ ${1:-} == beyond ]]; then
            check 'const {GLib} = imports.gi;
                const state = global.testVolume;
                const popover = ext._core.windowPreviews._volumeStrip?.volumePopover;
                const box = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.member._taskbarButton).box.get_transformed_extents();
                const bubble = popover?.get_transformed_extents();
                if (!bubble)
                    return "the volume bubble did not open";
                const x = bubble.get_x() + bubble.get_width() / 2;
                const y = [bubble.get_y() + 2, bubble.get_y() + bubble.get_height() - 2]
                    .find(py => py < box.get_y() || py >= box.get_y() + box.get_height());
                if (y === undefined)
                    return "no part of the bubble lies beyond the preview box";
                state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                return true;'
            sleep 0.9
            check 'const state = global.testVolume;
                const previews = ext._core.windowPreviews;
                const result = {popup: Boolean(ext._core.taskbarController._appFolderPopupController._surface),
                    preview: Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.member._taskbarButton)?.isOpen === true,
                    bubble: previews._volumeStrip?.volumePopover.visible === true,
                    lock: previews.isPointerInMemberPreview()};
                return Object.values(result).every(Boolean) || JSON.stringify(result);'
        fi
        # The press lands on the far half of the slider from its value.
        check 'const {GLib} = imports.gi;
            const state = global.testVolume;
            const popover = ext._core.windowPreviews._volumeStrip?.volumePopover;
            if (!popover?.visible)
                return "the volume bubble did not open";
            const box = popover.slider.get_transformed_extents();
            state.popover = popover;
            state.before = popover.slider.value;
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), box.get_x() + box.get_width() / 2,
                box.get_y() + box.get_height() * (state.before > 0.5 ? 0.8 : 0.2));
            return true;'
        # Long enough for a popup that closes after the pointer leaves it.
        sleep 0.8
        check 'const {Clutter, GLib} = imports.gi;
            const state = global.testVolume;
            if (!state.popover.visible)
                return "the volume bubble closed under the pointer";
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
            return true;'
        sleep 0.3
        check 'const {Clutter, GLib} = imports.gi;
            const state = global.testVolume;
            const open = state.popover.visible;
            const value = state.popover.slider.value;
            state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
            return (open && Math.abs(value - state.before) > 0.2) ||
                JSON.stringify({open, value, before: state.before});'
        sleep 0.3
        check 'const state = global.testVolume;
            const open = state.popover.visible;
            ext._core.windowPreviews.hide();
            delete state.popover;
            return open || "the volume bubble closed after the release";'
    }

    volume_reset() {
        check 'ext._core.taskbarController._appFolderPopupController.close(false);
            return true;'
        # The closed popup goes away in an idle, before its folder may.
        sleep 0.3
        check 'const state = global.testVolume;
            if (state.folder)
                ext._core.taskbarController.getAppFolderModel().removeFolder(state.folder);
            global.settings.set_strv("favorite-apps", state.favorites);
            ext._overlayModel._removeLauncherSender("volume-test");
            for (const key of ["show-notification-badges",
                "notification-badge-offset-x", "notification-badge-offset-y", "app-folder-hover-action",
                "style-library", "style-assignments"])
                ext._settings.reset(key);
            delete state.folder;
            delete state.member;
            return true;'
        sleep 0.5
    }

    echo "Bar item"
    volume_press
    volume_reset
    # Glass on the cards and a raised badge stack more actors in Main.uiGroup
    # above the preview; the bottom bar takes presses at the screen edge.
    echo "Member of a folder popup opened by a click, with Glass and a raised badge"
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        global.surfaceEffect(settings, "liquid-glass");
        settings.set_boolean("show-notification-badges", true);
        settings.set_int("notification-badge-offset-x", 6);
        settings.set_int("notification-badge-offset-y", -6);
        ext._overlayModel._handleLauncherUpdate("volume-test", new GLib.Variant("(sa{sv})", [
            "application://org.gnome.TextEditor.desktop",
            {"count": new GLib.Variant("x", 5), "count-visible": new GLib.Variant("b", true)},
        ]));
        return true;'
    volume_folder false
    volume_press
    volume_reset
    echo "Member of a folder popup opened by hovering"
    # A small miniature makes the card shorter than the bubble, which then
    # reaches beyond the preview box.
    check 'const {GLib} = imports.gi;
        const settings = ext._settings;
        settings.set_string("app-folder-hover-action", "open-popup");
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {mini: {name: "Mini", styles: {
            "windowPopups-miniatures-normal": {options: {"window-preview-miniature-max-size": 40}}}}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            previewMiniature: "user:mini/windowPopups-miniatures-normal",
            previewMiniatureHover: "user:mini/windowPopups-miniatures-normal",
        }));
        return true;'
    volume_folder true
    volume_press beyond
    volume_reset
    check 'const {Gio} = imports.gi;
        for (const key of ["window-preview-media-controls-enabled", "show-window-previews-timeout",
            "animate-appicon-hover-animation-type"])
            ext._settings.reset(key);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", global.testVolume.hotCorners);
        delete global.testVolume;
        return true;'
    kill "$player" "$editor"
    wait "$player" "$editor" 2>/dev/null || :
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

preview_heading() {
    # Moving diagonally from an icon to its open preview crosses the neighbour
    # icon. The switch waits while the pointer heads into the box
    # (src/taskbar/windowPreviewController.js:scheduleSwitch, upstream 767c2c2e);
    # before, the neighbour took over at once or, without windows, closed the
    # preview. Resting on the neighbour or moving along the bar still switches or
    # closes at once.
    test "Check that window previews stay open while the pointer heads for them"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    # The editor may bring back more than one window from earlier tests.
    for ((attempt=0; ; attempt++)); do
        drawn=$(shell_eval 'JSON.stringify(global.display.get_tab_list(0, null).filter(window => !window.is_hidden() &&
            window.get_compositor_private()?.get_size().every(size => size > 0))
            .map(window => imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id()))')
        [[ $drawn == *org.gnome.TextEditor.desktop*org.gnome.Calculator.desktop* ||
            $drawn == *org.gnome.Calculator.desktop*org.gnome.TextEditor.desktop* ]] && break
        ((attempt < 200)) || { echo "The editor and calculator did not draw within 20 s: $drawn" >&2; exit 1; }
        sleep 0.1
    done
    check 'const {Clutter, Gio, GLib} = imports.gi;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const settings = ext._settings;
        const state = global.testHeading = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
            favorites: global.settings.get_strv("favorite-apps"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        global.settings.set_strv("favorite-apps",
            ["org.gnome.Nautilus.desktop", "org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"]);
        settings.set_int("show-window-previews-timeout", 100);
        settings.set_string("animate-appicon-hover-animation-type", "none");
        Main.overview.hide();
        const previews = () => ext._core.windowPreviews;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const move = ([x, y]) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        const rect = actor => {
            const box = actor.get_transformed_extents();
            return {x1: box.get_x(), y1: box.get_y(),
                x2: box.get_x() + box.get_width(), y2: box.get_y() + box.get_height()};
        };
        const centre = (r, axis) => (r[axis + "1"] + r[axis + "2"]) / 2;
        const inTriangle = ([px, py], [ax, ay], [bx, by], [cx, cy]) => {
            const side = (x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
            const d = [side(ax, ay, bx, by), side(bx, by, cx, cy), side(cx, cy, ax, ay)];
            return !(d.some(value => value < 0) && d.some(value => value > 0));
        };
        state.sleep = sleep;
        state.move = move;
        state.rect = rect;
        state.owner = () => previews()._previewItem?._taskbarApp?.get_id() ?? null;
        // "folder" stands for the icon of the folder on the bar.
        state.item = id => {
            if (id !== "folder")
                return ext._core.taskbarController.getOrderedApplicationItems()
                    .find(actor => actor.mapped && actor._taskbarApp?.get_id() === id);
            const folders = [];
            const walk = actor => {
                if (actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder)
                    folders.push(actor);
                actor.get_children().forEach(walk);
            };
            walk(global.stage);
            return folders[0];
        };
        // Opens the preview of the editor from its centre and lets the box settle.
        state.open = async () => {
            previews().hide();
            move([640, 360]);
            await sleep(80);
            const editor = state.item("org.gnome.TextEditor.desktop");
            const r = rect(editor);
            move([Math.round(centre(r, "x")), Math.round(centre(r, "y"))]);
            const shown = () => previews()._previewItem === editor &&
                Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton)?.isOpen &&
                Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton).box.mapped;
            for (let waited = 0; !shown() && waited < 2000; waited += 50)
                await sleep(50);
            // The box stops growing once its open animation ends.
            await sleep(400);
            return shown() ? editor : null;
        };
        // S lies on the editor next to the neighbour and T inside the box. When
        // heading, the line from S to T crosses the neighbour at C; otherwise C
        // lies on the neighbour level with S. `areas` gives the actors that take
        // the hover of folder popup members, their cells.
        state.path = (editor, neighbour, heading, areas = {}) => {
            const e = rect(areas.editor ?? editor), n = rect(areas.neighbour ?? neighbour);
            const box = rect(Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton).box);
            const vertical = Math.abs(centre(n, "y") - centre(e, "y")) > Math.abs(centre(n, "x") - centre(e, "x"));
            const [a, c] = vertical ? ["y", "x"] : ["x", "y"];
            const u = Math.sign(centre(n, a) - centre(e, a));
            const v = Math.sign(centre(box, c) - centre(e, c));
            const near = u > 0 ? n[a + "1"] : n[a + "2"];
            const edge = v > 0 ? box[c + "1"] : box[c + "2"];
            const at = (along, across) => vertical
                ? [Math.round(across), Math.round(along)] : [Math.round(along), Math.round(across)];
            const sAlong = (u > 0 ? e[a + "2"] : e[a + "1"]) - u * 3;
            const crossAlong = near + u * 5;
            // Far enough along that the line is still on the neighbour at C,
            // a quarter of its width towards the box, within the box.
            const tAcross = edge + v * 12;
            const reach = Math.abs(crossAlong - sAlong) * Math.abs(tAcross - centre(e, c)) /
                ((n[c + "2"] - n[c + "1"]) / 4);
            const tAlong = Math.min(box[a + "2"] - 8, Math.max(box[a + "1"] + 8,
                sAlong + u * Math.max(Math.abs(crossAlong - sAlong) + 10, reach)));
            const s = at(sAlong, centre(e, c));
            const t = at(tAlong, tAcross);
            const cross = at(crossAlong, centre(e, c) + (heading
                ? (tAcross - centre(e, c)) * (crossAlong - sAlong) / (tAlong - sAlong) : 0));
            const corners = vertical ? [[edge, box.y1], [edge, box.y2]] : [[box.x1, edge], [box.x2, edge]];
            const contains = ([x, y], r) => x >= r.x1 && x < r.x2 && y >= r.y1 && y < r.y2;
            return {s, cross, t, box: [box.x1, box.y1, box.x2, box.y2].map(Math.round),
                valid: inTriangle(cross, s, ...corners) && contains(cross, n) && contains(s, e) && contains(t, box)};
        };
        // Moves in steps of at most 8 px, 16 ms apart, and records the owner of
        // the preview after each step.
        state.walk = async (from, to, owners) => {
            const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 8));
            for (let i = 1; i <= steps; i++) {
                move([Math.round(from[0] + (to[0] - from[0]) * i / steps),
                    Math.round(from[1] + (to[1] - from[1]) * i / steps)]);
                await sleep(16);
                owners.push(state.owner());
            }
        };
        return true;'
    heading_eval() {
        local result
        result=$(shell_eval '(async () => {
            const state = global.testHeading;
            const editor = await state.open();
            if (!editor)
                return "The editor preview did not open";
            const neighbour = state.item("'"$2"'");
            const areas = {};
            '"$3"'
        })()')
        echo "$1: $result"
        [[ $result == "(true, 'true')" ]] || { echo "Failed: $1" >&2; exit 1; }
    }
    heading_across='const {s, cross, t, box, valid} = state.path(editor, neighbour, true, areas);
            if (!valid)
                return `The path ${s} ${cross} ${t} does not cross the neighbour towards the box ${box}`;
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.walk(cross, t, owners);
            await state.sleep(400);
            return (owners.every(owner => owner === "org.gnome.TextEditor.desktop") &&
                state.owner() === "org.gnome.TextEditor.desktop") || JSON.stringify(owners);'
    for position in bottom left top right; do
        check 'ext._settings.set_string("panel-position", "'"$position"'"); return true;'
        sleep 1.2
        heading_eval "Heading for the preview across a windowed icon on a $position bar" \
            org.gnome.Calculator.desktop "$heading_across"
    done
    check 'ext._settings.set_string("panel-position", "bottom"); return true;'
    sleep 1.2
    heading_eval "Heading for the preview across a window-less icon" org.gnome.Nautilus.desktop "$heading_across"
    # The corridor leads to the box at its custom distance.
    check 'ext._settings.set_boolean("window-preview-offset-enabled", true);
        ext._settings.set_int("window-preview-offset", 40);
        return true;'
    heading_eval "Heading for a preview at a custom distance" org.gnome.Calculator.desktop "$heading_across"
    check 'ext._settings.reset("window-preview-offset-enabled");
        ext._settings.reset("window-preview-offset");
        return true;'
    # The previews of folder popup members follow the same corridor.
    result=$(shell_eval '(async () => {
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const state = global.testHeading;
        const taskbar = ext._core.taskbarController;
        const model = taskbar.getAppFolderModel();
        ext._core.windowPreviews.hide();
        ext._settings.set_string("app-folder-popup-appicon-hover-animation-type", "none");
        state.folder = model.createFolder("org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop");
        await state.sleep(800);
        const folders = [];
        const walk = actor => {
            if (actor._taskbarApp?._simpleTaskbarAppFolder)
                folders.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        taskbar.toggleAppFolderPopup(folders[0], folders[0]);
        await state.sleep(500);
        const members = taskbar._appFolderPopupController._surface.members;
        const member = id => members.find(({item}) => item._taskbarApp?.get_id() === id);
        const {item: editor, cell: editorCell} = member("org.gnome.TextEditor.desktop");
        const {item: neighbour, cell: neighbourCell} = member("org.gnome.Calculator.desktop");
        const areas = {editor: editorCell, neighbour: neighbourCell};
        const r = state.rect(editorCell);
        state.move([Math.round((r.x1 + r.x2) / 2), Math.round((r.y1 + r.y2) / 2) + 1]);
        await state.sleep(40);
        state.move([Math.round((r.x1 + r.x2) / 2), Math.round((r.y1 + r.y2) / 2)]);
        await state.sleep(700);
        if (state.owner() !== "org.gnome.TextEditor.desktop" || !Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(editor._taskbarButton)?.box.mapped)
            return `The preview of the editor member did not open: ${state.owner()}`;
        '"$heading_across"'
    })()')
    echo "Heading for the preview of a folder popup member: $result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: Heading for the preview of a folder popup member" >&2; exit 1; }
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        ext._core.taskbarController._appFolderPopupController.close(false);
        return true;'
    sleep 0.3
    check 'ext._core.taskbarController.getAppFolderModel().removeFolder(global.testHeading.folder);
        ext._settings.reset("app-folder-popup-appicon-hover-animation-type");
        return true;'
    sleep 0.8
    heading_eval "Resting on the neighbour after heading for the preview" org.gnome.Calculator.desktop \
        'const {s, cross} = state.path(editor, neighbour, true);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.sleep(150);
            return state.owner() === "org.gnome.Calculator.desktop" || JSON.stringify([...owners, state.owner()]);'
    heading_eval "Moving along the bar onto a windowed icon" org.gnome.Calculator.desktop \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            return owners.at(-1) === "org.gnome.Calculator.desktop" || JSON.stringify(owners);'
    heading_eval "Moving along the bar onto a window-less icon" org.gnome.Nautilus.desktop \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            return owners.at(-1) === null || JSON.stringify(owners);'
    # A folder icon on the bar shows no previews: crossing it on the way into the
    # preview holds the preview like any icon, while resting on it or moving
    # along the bar onto it closes the preview at once
    # (src/taskbar/taskbarItemInteractionController.js:hover).
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        state.barFolder = ext._core.taskbarController.getAppFolderModel()
            .createFolder("org.gnome.Nautilus.desktop", "org.gnome.Calculator.desktop");
        return Boolean(state.barFolder);'
    sleep 0.8
    heading_eval "Heading for the preview across a folder icon" folder "$heading_across"
    heading_eval "Resting on a folder icon after heading for the preview" folder \
        'const {s, cross} = state.path(editor, neighbour, true);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            await state.sleep(150);
            return state.owner() === null || JSON.stringify([...owners, state.owner()]);'
    heading_eval "Moving along the bar onto a folder icon" folder \
        'const {s, cross} = state.path(editor, neighbour, false);
            const owners = [];
            await state.walk(s, s, owners);
            await state.walk(s, cross, owners);
            return owners.at(-1) === null || JSON.stringify(owners);'
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        ext._core.taskbarController.getAppFolderModel().removeFolder(state.barFolder);
        return true;'
    sleep 0.3
    check 'const state = global.testHeading;
        ext._core.windowPreviews.hide();
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 360);
        for (const key of ["show-window-previews-timeout", "animate-appicon-hover-animation-type", "panel-position"])
            ext._settings.reset(key);
        global.settings.set_strv("favorite-apps", state.favorites);
        state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testHeading;
        return true;'
    kill "$editor" "$calculator"
    wait "$editor" "$calculator" 2>/dev/null || :
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '0')" ]] && break
        sleep 0.1
    done
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

undrawn_windows() {
    # A Wayland window joins the tab list before it draws, with a 0×0 actor that
    # gives no preview. Hovering its icon then opened nothing until the pointer
    # entered again; the preview now opens once the window draws
    # (src/taskbar/windowPreviewController.js:_waitForFirstDraw).
    test "Check that hovering the icon of a window that has not drawn opens its preview once it draws"
    toggle EnableExtension 1
    release="$HOME/undrawn-window-release"
    rm -f "$release"
    gjs -m tests/fixtures/undrawnWindow.js "$release" &
    undrawn=$!
    for ((attempt=0; ; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).some(window =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop")') == "(true, 'true')" ]] && break
        ((attempt < 100)) || { echo "The undrawn test window did not appear" >&2; exit 1; }
        sleep 0.1
    done
    result=$(shell_eval '(async () => {
        const {Clutter, Gio, GLib} = imports.gi;
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
        const state = global.testUndrawn = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        desktop.set_boolean("enable-hot-corners", false);
        ext._settings.set_int("show-window-previews-timeout", 100);
        ext._settings.set_string("animate-appicon-hover-animation-type", "none");
        Main.overview.hide();
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
        move(640, 360);
        await sleep(80);
        move(640, 361);
        await sleep(300);
        const item = state.item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "simple-taskbar-test-01.desktop");
        if (!item)
            return "The icon of the undrawn window is missing";
        const [x, y] = item.get_transformed_position();
        const [width, height] = item.get_transformed_size();
        move(Math.round(x + width / 2), Math.round(y + height / 2));
        await sleep(600);
        const window = global.display.get_tab_list(0, null).find(candidate =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(candidate)?.get_id() === "simple-taskbar-test-01.desktop");
        const undrawn = window.get_compositor_private()?.get_size().some(size => size <= 0) ?? true;
        return (item.hover && undrawn && !ext._core.windowPreviews._previewItem) ||
            JSON.stringify({hover: item.hover, undrawn, owner: Boolean(ext._core.windowPreviews._previewItem)});
    })()')
    echo "Hovered before the window drew: $result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: the undrawn window was not hovered as expected" >&2; exit 1; }
    touch "$release"
    for ((attempt=0; ; attempt++)); do
        result=$(shell_eval '(() => {
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const item = global.testUndrawn.item;
            const menu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(item._taskbarButton);
            return ext._core.windowPreviews._previewItem === item && Boolean(menu?.isOpen);
        })()')
        [[ $result == "(true, 'true')" ]] && break
        ((attempt < 40)) || { echo "Failed: no preview opened after the window drew: $result" >&2; exit 1; }
        sleep 0.1
    done
    # A window of the app that has not drawn yet joins the open preview once it
    # draws (src/taskbar/windowPreviewController.js:_watchUndrawn).
    test "Check that an open preview adds a new window of its app once it draws"
    second_release="$HOME/undrawn-window-release-2"
    rm -f "$second_release"
    gjs -m tests/fixtures/undrawnWindow.js "$second_release" &
    second_undrawn=$!
    for ((attempt=0; ; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).filter(window =>
            imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop")
            .length') == "(true, '2')" ]] && break
        ((attempt < 100)) || { echo "The second undrawn test window did not appear" >&2; exit 1; }
        sleep 0.1
    done
    # Whether the preview of the test window is open with $1 cards while $2 of
    # its windows have not drawn; the state otherwise.
    preview_cards() {
        shell_eval '(() => {
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const item = global.testUndrawn.item;
            const button = item._taskbarButton;
            const undrawn = global.display.get_tab_list(0, null).filter(window =>
                imports.gi.Shell.WindowTracker.get_default().get_window_app(window)?.get_id() === "simple-taskbar-test-01.desktop" &&
                (window.get_compositor_private()?.get_size().some(size => size <= 0) ?? true)).length;
            const state = {open: ext._core.windowPreviews._previewItem === item && Boolean(ext._core.windowPreviews.previewMenu(button)?.isOpen),
                cards: ext._core.windowPreviews.previewMenu(button)?.previewBox.get_n_children() ?? 0, undrawn};
            return (state.open && state.cards === '"$1"' && state.undrawn === '"$2"') || JSON.stringify(state);
        })()'
    }
    sleep 0.6
    result=$(preview_cards 1 1)
    echo "Open preview before the new window drew: $result"
    [[ $result == "(true, 'true')" ]] ||
        { echo "Failed: the preview was not open with one card beside the undrawn window" >&2; exit 1; }
    touch "$second_release"
    for ((attempt=0; ; attempt++)); do
        result=$(preview_cards 2 0)
        [[ $result == "(true, 'true')" ]] && break
        ((attempt < 40)) || { echo "Failed: the open preview did not add the window once it drew: $result" >&2; exit 1; }
        sleep 0.1
    done
    echo "Open preview after the new window drew: $result"
    check 'const state = global.testUndrawn;
        ext._core.windowPreviews.hide();
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 360);
        for (const key of ["show-window-previews-timeout", "animate-appicon-hover-animation-type"])
            ext._settings.reset(key);
        state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testUndrawn;
        return true;'
    kill "$undrawn" "$second_undrawn"
    wait "$undrawn" "$second_undrawn" 2>/dev/null || :
    rm -f "$release" "$second_release"
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '0')" ]] && break
        sleep 0.1
    done
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
