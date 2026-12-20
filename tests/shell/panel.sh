# SPDX-License-Identifier: GPL-2.0-or-later
bar_padding() {
    test "Check taskbar bar padding around every button"
    check 'const settings = ext._settings;
        global.barPaddingSaved = global.settings.get_strv("favorite-apps");
        global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
        settings.set_boolean("panel-height-follow-icon-size", false);
        settings.set_int("icon-edge-padding", 3);
        settings.set_int("icon-size", 42);
        settings.set_int("panel-height", 48);
        settings.set_boolean("show-desktop-button-visible", true);
        return true;'
    sleep 1  # settle
    if [[ -n ${BAR_PADDING_SCREENSHOTS:-} ]]; then
        screenshot unstyled-rest
        for target in app clock system start; do
            shell_eval "(async () => {
                const {Clutter, GLib} = imports.gi;
                const {startButtonController, taskbarController} =
                    Main.extensionManager.lookup('$UUID').stateObj._core;
                const actors = {app: taskbarController.getItems()[0], clock: Main.panel.statusArea.dateMenu,
                    system: Main.panel.statusArea.quickSettings, start: startButtonController.actor};
                const actor = actors['$target'];
                const [x, y] = actor.get_transformed_position();
                const [w, h] = actor.get_transformed_size();
                global.barPaddingPointer ??= global.stage.context.get_backend().get_default_seat()
                    .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
                for (let i = 0; i < 4; i++) {
                    global.barPaddingPointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2 + i, y + h / 2);
                    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
                        resolve(); return GLib.SOURCE_REMOVE;
                    }));
                }
                return true;
            })()"
            sleep 0.4  # frames
            screenshot "unstyled-$target"
        done
        shell_eval '(global.barPaddingPointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 600, 300),
            delete global.barPaddingPointer, true)'
    fi
    check 'const settings = ext._settings;
        const background = {source: "custom", color: "rgb(80,120,190)", transparency: 0};
        const pad = n => ({top: n, right: 0, bottom: n, left: 0});
        const styles = {
            "taskbar-bar-normal": {padding: pad(0)},
            "taskbar-bar-touched": {padding: {top: 2, right: 7, bottom: 5, left: 9}},
            "appButtons-buttons-normal": {background, padding: pad(0)},
            "otherButtons-buttons-normal": {background},
            "otherButtons-showDesktop-normal": {background},
        };
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {bar: {name: "Bar", partsRevision: 5, styles}}}));
        const assignments = {};
        for (const [part, places] of Object.entries({
            "taskbar-bar-normal": ["taskbar"],
            "taskbar-bar-touched": ["taskbarTouched"],
            "appButtons-buttons-normal": ["iconRestIdle", "iconRestRunning", "startButtonRest"],
            "otherButtons-buttons-normal": ["menuButtonRest", "plainButtonRest"],
            "otherButtons-showDesktop-normal": ["showDesktop", "showDesktopRest"],
        })) {
            for (const place of places)
                assignments[place] = "user:bar/" + part;
        }
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", assignments));
        settings.set_int("icon-size", 42);
        global.measureBarPadding = () => {
            const {taskbarController, startButtonController} = ext._core;
            const buttons = ext._primaryPanelController._buttonPaddingController;
            const item = taskbarController.getItems()[0];
            const panel = Main.panel;
            const [, py] = panel.get_transformed_position();
            const rect = actor => {
                const [x, y] = actor.get_transformed_position().map(Math.round);
                const [w, h] = actor.get_transformed_size().map(Math.round);
                return [x, y - py, x + w, y - py + h];
            };
            const highlights = [...buttons._highlightLayer._entries.values()]
                .filter(entry => entry.item.mapped).map(entry => entry.item);
            const actors = [item, item._taskbarHighlightHost, startButtonController.actor,
                startButtonController._highlightHost, ext._showDesktopButton,
                ...buttons._panelBoxes.flatMap(box => box.get_children().filter(actor => actor.mapped)),
                ...highlights];
            return {height: panel.height, icon: item._taskbarAppliedIconSize,
                bounds: actors.map(rect), clips: buttons._panelBoxes.map(box => box.has_clip ? box.get_clip() : null),
                start: rect(startButtonController.actor), desktop: rect(ext._showDesktopButton),
                clock: rect(Main.panel.statusArea.dateMenu), highlights: highlights.length,
                viewport: viewportClip()};
        };
        // The taskbar clips along the bar only: what its buttons draw into the
        // bar padding, such as a running indicator, shows.
        const viewportClip = () => {
            const viewport = ext._core.taskbarViewport;
            const clip = viewport.has_clip ? viewport.get_clip().map(Math.round) : null;
            return {clip: clip && [clip[1], clip[3] - Math.round(viewport.height)],
                allocation: viewport.clip_to_allocation, view: viewport.child.clip_to_view};
        };
        global.setBarPadding = n => {
            const library = JSON.parse(settings.get_string("style-library"));
            library.sets.bar.styles["taskbar-bar-normal"].padding = pad(n);
            settings.set_string("style-library", JSON.stringify(library));
        };
        return true;'
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-zero
    check 'global.zeroBarPadding = global.measureBarPadding(); return true;'
    check 'global.setBarPadding(6); return true;'
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-fixed
    check 'global.fixedBarPadding = global.measureBarPadding();
        ext._settings.set_boolean("panel-height-follow-icon-size", true);
        global.setBarPadding(0);
        return true;'
    sleep 0.5  # settle
    check 'global.followZeroBarPadding = global.measureBarPadding();
        global.setBarPadding(6);
        return true;'
    sleep 0.5  # frames
    [[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-follow
    check 'global.followBarPadding = global.measureBarPadding();
        ext._primaryPanelController._buttonPaddingController.setTouched(true);
        return true;'
    sleep 0.5  # settle
    check 'global.touchedBarPadding = global.measureBarPadding();
        ext._primaryPanelController._buttonPaddingController.setTouched(false);
        ext._settings.set_boolean("panel-height-follow-icon-size", false);
        ext._settings.set_int("panel-height", global.followZeroBarPadding.height);
        return true;'
    sleep 0.5  # settle
    check 'global.equalHeightBarPadding = global.measureBarPadding();
        ext._settings.set_boolean("panel-height-follow-icon-size", true);
        return true;'
    sleep 0.5  # settle
    check 'const zero = global.zeroBarPadding;
        const fixed = global.fixedBarPadding;
        const followZero = global.followZeroBarPadding;
        const follow = global.followBarPadding;
        const touched = global.touchedBarPadding;
        const equalHeightFixed = global.equalHeightBarPadding;
        const equalHeightFollowing = global.measureBarPadding();
        const fits = (m, padding, bottomPadding = padding) => m.highlights >= 2 && !m.clips.some(Boolean) &&
            m.bounds.every(([, top, , bottom]) => top === padding && bottom === m.height - bottomPadding);
        const valid = zero.height === 48 && fixed.height === 48 && fits(zero, 0) && fits(fixed, 6) &&
            fixed.icon < zero.icon && follow.height === followZero.height + 12 &&
            follow.icon === followZero.icon && fits(follow, 6) &&
            Math.min(...zero.bounds.map(([x]) => x)) === 0 && zero.clock[2] === zero.desktop[0] &&
            touched.height === followZero.height + 7 && fits(touched, 2, 5) &&
            Math.min(...touched.bounds.map(([x]) => x)) === 9 &&
            touched.desktop[2] === zero.desktop[2] - 7 && touched.clock[2] === touched.desktop[0] &&
            equalHeightFixed.height === followZero.height && fits(equalHeightFixed, 6) &&
            equalHeightFollowing.height === follow.height && fits(equalHeightFollowing, 6) &&
            JSON.stringify(zero.viewport) === JSON.stringify({clip: null, allocation: true, view: true}) &&
            JSON.stringify(fixed.viewport) === JSON.stringify({clip: [-6, 12], allocation: false, view: false}) &&
            JSON.stringify(touched.viewport) === JSON.stringify({clip: [-2, 7], allocation: false, view: false});
        const numbers = JSON.stringify({zero, fixed, followZero, follow, touched, equalHeightFixed, equalHeightFollowing});
        log("Taskbar padding measurements: " + numbers);
        global.settings.set_strv("favorite-apps", global.barPaddingSaved);
        for (const key of ["panel-height-follow-icon-size", "panel-height", "icon-size", "icon-edge-padding",
            "show-desktop-button-visible", "style-library", "style-assignments"])
            ext._settings.reset(key);
        for (const key of ["barPaddingSaved", "zeroBarPadding", "fixedBarPadding",
            "followZeroBarPadding", "followBarPadding", "touchedBarPadding", "equalHeightBarPadding",
            "setBarPadding", "measureBarPadding"])
            delete global[key];
        return valid || numbers;'
    sleep 0.5  # settle
}

clock_alignment() {
    # A panel position change rebuilds the extension from an idle, and the new
    # clock controller lays the clock out again after the next stage update.
    # Under load both can come after any fixed wait, so wait until neither is
    # pending and a frame has been painted since.
    test "Check clock alignment in horizontal and vertical panels"
    wait_clock_settled() {
        local result
        result=$(shell_eval '(async () => {
            const {GLib} = imports.gi;
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const painted = () => new Promise(resolve => {
                let timeoutId = 0;
                const paintId = global.stage.connect("after-paint", () => {
                    global.stage.disconnect(paintId);
                    GLib.source_remove(timeoutId);
                    resolve();
                });
                timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                    global.stage.disconnect(paintId);
                    resolve();
                    return GLib.SOURCE_REMOVE;
                });
                global.stage.queue_redraw();
            });
            const deadline = GLib.get_monotonic_time() + 5000000;
            while (GLib.get_monotonic_time() < deadline) {
                await painted();
                const clock = ext._primaryPanelController?._clockController;
                if (!ext._rebuildId && clock && !clock._clockAfterUpdateId) {
                    await painted();
                    return true;
                }
            }
            return false;
        })()')
        [[ $result == "(true, 'true')" ]] || { echo "The clock did not settle: $result" >&2; exit 1; }
    }
    toggle EnableExtension 1
    check 'ext._settings.set_int("panel-height", 100);
        ext._settings.set_string("clock-style", "windows");
        return true;'
    for position in bottom left; do
        check "ext._settings.set_string('panel-position', '$position'); return true;"
        wait_clock_settled
        for alignment in left center right; do
            check "ext._settings.set_string('clock-custom-alignment', '$alignment'); return true;"
            sleep 0.2  # settle
            check "const {Clutter, Pango} = imports.gi;
                const clock = Main.panel.statusArea.dateMenu._clockDisplay.clutter_text;
                const alignment = '$alignment';
                const expected = Pango.Alignment[alignment.toUpperCase()];
                const actorAlignment = {left: Clutter.ActorAlign.START, center: Clutter.ActorAlign.CENTER,
                    right: Clutter.ActorAlign.END}[alignment];
                return clock.text.includes(String.fromCharCode(10)) && clock.get_layout().get_alignment() === expected &&
                    ('$position' !== 'left' || clock.x_align === actorAlignment) ||
                    [clock.text, clock.get_layout().get_alignment(), clock.x_align];"
        done
    done
    check 'ext._settings.set_string("panel-position", "bottom");
        ext._settings.set_string("clock-style", "gnome");
        ext._settings.set_string("clock-custom-alignment", "right");
        return true;'
    wait_clock_settled
    check 'const dateMenu = Main.panel.statusArea.dateMenu;
        const clock = dateMenu._clockDisplay.clutter_text;
        const {Clutter, Pango} = imports.gi;
        return clock.text === dateMenu._clock.clock && clock.x_align === Clutter.ActorAlign.END &&
            clock.get_layout().get_alignment() === Pango.Alignment.RIGHT ||
            [clock.text, dateMenu._clock.clock, clock.x_align, clock.get_layout().get_alignment()];'
    check 'for (const key of ["panel-position", "panel-height", "clock-style", "clock-custom-alignment"])
            ext._settings.reset(key);
        return true;'
    toggle DisableExtension 2
}

other_buttons() {
    test "Check other button padding, shadow and icon size"
    toggle EnableExtension 1
    check 'const fx = {color: "rgb(255,0,0)", transparency: 0, size: 2, spread: 4, offset: 0, angle: 180};
        const settings = ext._settings;
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {t: {name: "T", styles: {
            "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx, shadow: fx,
                padding: {top: 5, right: 25, bottom: 5, left: 25}}
        }, options: {}}}}));
        settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
            menuButtonRest: "user:t/otherButtons-buttons-normal",
            plainButtonRest: "user:t/otherButtons-buttons-normal",
        }));
        return true;'
    sleep 1  # settle
    check 'const counts = {effects: 0, shadows: 0};
        const walk = actor => {
            if (actor.get_effect("simple-taskbar-style-effects")) counts.effects++;
            if (/simple-taskbar-content-shadow-/.test(actor.get_style_class_name?.() ?? "")) counts.shadows++;
            actor.get_children().forEach(walk);
        };
        walk(Main.panel);
        return (counts.effects > 0 && counts.shadows > 0) || counts;'
    check 'const qs = Main.panel.statusArea.quickSettings;
        const style = qs.get_style() ?? "";
        return style.includes("natural-hpadding: 25px") || style;'
    # A panel button pads both sides alike, so uneven sides meet halfway.
    check 'const settings = ext._settings;
        const library = JSON.parse(settings.get_string("style-library"));
        library.sets.t.styles["otherButtons-buttons-normal"].padding = {top: 0, right: 30, bottom: 0, left: 10};
        settings.set_string("style-library", JSON.stringify(library));
        settings.set_int("other-button-icon-size", 24);
        return true;'
    wait_until 'const qs = Main.panel.statusArea.quickSettings;
        const style = qs.get_style() ?? "";
        return style.includes("natural-hpadding: 20px") || style;'
    # The icon size comes in a stylesheet of its own.
    wait_until 'const icons = [];
        const walk = actor => {
            if (actor.is_mapped() && actor.has_style_class_name?.("system-status-icon"))
                icons.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(Main.panel);
        const sizes = icons.map(icon => icon.get_theme_node().get_length("icon-size"));
        return (sizes.length > 0 && sizes.every(size => size === 24)) || JSON.stringify(sizes);'
    check 'for (const key of ["panel-buttons-follow-app-highlight", "style-library", "style-assignments", "other-button-icon-size"])
            ext._settings.reset(key);
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_border() {
    # The Show desktop button is a part of the other buttons: its border is the
    # line beside it, and its hover state has a background of its own.
    test "Check the border and hover background of the Show desktop button"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const autohide = settings.get_boolean("panel-autohide-enabled");
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
            "otherButtons-showDesktop-normal": {border: {source: "custom", color: "rgb(255,0,0)", width: 3,
                transparency: 0}, shadow: {size: 3, spread: 5}},
            "otherButtons-showDesktop-hover": {background: {source: "custom", color: "rgb(0,0,255)",
                transparency: 0}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            showDesktop: "user:sd/otherButtons-showDesktop-normal",
            showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
            showDesktopHover: "user:sd/otherButtons-showDesktop-hover",
        }));
        await sleep(500);
        const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
            : actor.get_children().map(find).find(Boolean) ?? null;
        const button = find(Main.layoutManager.uiGroup);
        const styles = actor => [actor.get_style?.() ?? "", ...actor.get_children().flatMap(styles)].join(" ");
        const rest = button ? styles(button) : "";
        const shadow = button?.get_effect("simple-taskbar-style-effects");
        const shape = ext._showDesktopButtonController._elementLayer;
        const shaped = shadow?._box(button).node === shape;
        button?.set_hover(true);
        await sleep(300);
        const hover = button ? styles(button) : "";
        button?.set_hover(false);
        settings.reset("style-library");
        settings.reset("style-assignments");
        settings.reset("show-desktop-button-visible");
        settings.set_boolean("panel-autohide-enabled", autohide);
        await sleep(300);
        // No backslashes: the D-Bus call parses the script as text.
        const has = (text, rgb) => text.includes(rgb.join(", ")) || text.includes(rgb.join(","));
        const red = has(rest, [255, 0, 0]);
        const line = red && /border-(left|right|top|bottom)-width: 3px/.test(rest);
        const lineCorner = red && /background-color: rgba?.255/.test(rest);
        const blue = has(hover, [0, 0, 255]) && !has(rest, [0, 0, 255]);
        return (Boolean(button) && (line || lineCorner) && blue && shaped) || JSON.stringify({found: Boolean(button), rest, hover, shaped});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_styled() {
    # A styled Show desktop button draws what its style says: Border off draws
    # no line, its margin replaces the gap of the stylesheet, its padding widens
    # it, and Desktop shown without a style of its own inherits Normal, where
    # Background off draws no theme background.
    test "Check that a styled Show desktop button draws no theme line, gap or background"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const autohide = settings.get_boolean("panel-autohide-enabled");
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
            "otherButtons-showDesktop-normal": {options: {"show-desktop-button-width": 16},
                padding: {top: 0, right: 4, bottom: 0, left: 4}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            showDesktop: "user:sd/otherButtons-showDesktop-normal",
            showDesktopRest: "user:sd/otherButtons-showDesktop-normal",
        }));
        await sleep(800);
        const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
            : actor.get_children().map(find).find(Boolean) ?? null;
        const button = find(Main.layoutManager.uiGroup);
        const node = button.get_theme_node();
        const line = Math.max(...[0, 1, 2, 3].map(side => node.get_border_width(side)));
        const gap = Math.max(...[0, 1, 2, 3].map(side => node.get_margin(side)));
        const width = button.width;
        button.checked = true;
        await sleep(500);
        const shown = button.get_theme_node().get_background_color().alpha;
        button.checked = false;
        settings.reset("style-library");
        settings.reset("style-assignments");
        settings.reset("show-desktop-button-visible");
        settings.set_boolean("panel-autohide-enabled", autohide);
        await sleep(300);
        return (line === 0 && gap === 0 && width === 24 && shown === 0) || JSON.stringify({line, gap, width, shown});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_padding() {
    # The padding of a Hover, Pressed or Desktop shown style widens the button in
    # that state, also in a set that leaves Normal without a style.
    test "Check that the Show desktop button takes the padding of its state without a Normal style"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const autohide = settings.get_boolean("panel-autohide-enabled");
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        const padding = {top: 0, right: 4, bottom: 0, left: 4};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {sd: {name: "SD", styles: {
            "otherButtons-showDesktop-hover": {padding},
            "otherButtons-showDesktop-pressed": {padding},
            "otherButtons-showDesktop-active": {padding},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            showDesktopHover: "user:sd/otherButtons-showDesktop-hover",
            showDesktopPressed: "user:sd/otherButtons-showDesktop-pressed",
            showDesktopShown: "user:sd/otherButtons-showDesktop-active",
        }));
        // The button takes a new width at the next layout. Under load that can
        // come after any fixed wait (the rest width was once read as 17 for 12),
        // so read it once the button has an up-to-date allocation that held over
        // two painted frames.
        const painted = () => new Promise(resolve => {
            let timeoutId = 0;
            const paintId = global.stage.connect("after-paint", () => {
                global.stage.disconnect(paintId);
                GLib.source_remove(timeoutId);
                resolve();
            });
            timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                global.stage.disconnect(paintId);
                resolve();
                return GLib.SOURCE_REMOVE;
            });
            global.stage.queue_redraw();
        });
        const settledWidth = async button => {
            const deadline = GLib.get_monotonic_time() + 2000000;
            let last = null;
            while (GLib.get_monotonic_time() < deadline) {
                await painted();
                const width = button.has_allocation() ? button.width : null;
                if (width !== null && width === last)
                    return width;
                last = width;
            }
            return `unsettled ${last}`;
        };
        await sleep(500);
        const button = ext._showDesktopButtonController.actor;
        const rest = await settledWidth(button);
        button.set_hover(true);
        await sleep(300);
        const hover = await settledWidth(button);
        button.set_hover(false);
        button.checked = true;
        await sleep(300);
        const shown = await settledWidth(button);
        button.checked = false;
        settings.reset("style-library");
        settings.reset("style-assignments");
        settings.reset("show-desktop-button-visible");
        settings.set_boolean("panel-autohide-enabled", autohide);
        await sleep(300);
        return (hover === rest + 8 && shown === rest + 8) || JSON.stringify({rest, hover, shown});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_floating() {
    # At the end of a floating bar with padding, the button follows the curve of
    # the bar: its corners on the bar's side take the bar radius less the
    # padding (12 - 4), at the full height of the button.
    test "Check that the Show desktop button follows the corner of a padded floating bar"
    toggle EnableExtension 1
    result=$(shell_eval '(async () => {
        const {GLib, St} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const autohide = settings.get_boolean("panel-autohide-enabled");
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        settings.set_boolean("taskbar-floating", true);
        const fill = {source: "custom", color: "rgb(200,200,200)", transparency: 0};
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {pad: {name: "Pad", styles: {
            "taskbar-bar-normal": {radius: 12, padding: {top: 4, right: 0, bottom: 4, left: 0}},
            "otherButtons-showDesktop-normal": {background: fill},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            taskbar: "user:pad/taskbar-bar-normal",
            showDesktop: "user:pad/otherButtons-showDesktop-normal",
            showDesktopRest: "user:pad/otherButtons-showDesktop-normal",
        }));
        await sleep(1000);
        const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") ? actor
            : actor.get_children().map(find).find(Boolean) ?? null;
        const button = find(Main.layoutManager.uiGroup);
        const layer = button.get_child()?.get_children().find(child => !child.style_class) ?? null;
        const node = layer?.get_theme_node();
        const drawn = node ? [St.Corner.TOPLEFT, St.Corner.TOPRIGHT, St.Corner.BOTTOMRIGHT, St.Corner.BOTTOMLEFT]
            .map(corner => node.get_border_radius(corner)) : null;
        const full = layer?.height === button.get_allocation_box().get_height();
        settings.reset("style-library");
        settings.reset("style-assignments");
        settings.reset("taskbar-floating");
        settings.reset("show-desktop-button-visible");
        settings.set_boolean("panel-autohide-enabled", autohide);
        await sleep(300);
        return (JSON.stringify(drawn) === "[0,8,8,0]" && full) || JSON.stringify({drawn, full});
    })()')
    echo "$result"
    [[ $result == "(true, 'true')" ]]
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

show_desktop_corner() {
    # Extend to corner: the pointer hovers and clicks the Show desktop button
    # anywhere between it and the nearest screen corner, while the button keeps
    # its size; in each orientation of the bar, floating too.
    test "Check that the Show desktop button extends to the nearest corner"
    toggle EnableExtension 1
    check 'const {Clutter} = imports.gi;
        const settings = ext._settings;
        global.testCorner = {autohide: settings.get_boolean("panel-autohide-enabled"), from: global.get_pointer(),
            pointer: global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
        settings.set_boolean("panel-autohide-enabled", false);
        settings.set_boolean("show-desktop-button-visible", true);
        return true;'
    for position in bottom left top right; do
        # Each axis keeps its own settings: floating is switched off again
        # before the bar leaves the axis.
        check 'ext._settings.set_string("panel-position", "'"$position"'");
            ext._settings.set_boolean("taskbar-floating", true);
            return true;'
        sleep 1  # settle
        result=$(shell_eval '(async () => {
            const {Clutter, GLib} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const settings = ext._settings;
            const {pointer} = global.testCorner;
            const move = async (x, y) => {
                // The first motions of a new virtual pointer reach no actor.
                for (let i = 0; i < 2; i++) {
                    pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
                    await sleep(60);
                }
            };
            const click = async () => {
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
                await sleep(50);
                pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
                await sleep(200);
            };
            const find = actor => actor.has_style_class_name?.("simple-taskbar-show-desktop") && actor.mapped ? actor
                : actor.get_children().map(find).find(Boolean) ?? null;
            const box = actor => {
                const [x, y] = actor.get_transformed_position().map(Math.round);
                const [w, h] = actor.get_transformed_size().map(Math.round);
                return [x, y, x + w, y + h];
            };
            const areas = () => (ext._showDesktopButtonController._cornerArea?.area.currentReaches() ?? [])
                .map(({x, y, width, height}) => [x, y, x + width, y + height]);
            const button = find(Main.layoutManager.uiGroup);
            // The bar moved to another edge: wait until the button rests.
            let size = box(button);
            for (let wait = 0; wait < 20; wait++) {
                await sleep(100);
                const now = box(button);
                if (JSON.stringify(now) === JSON.stringify(size))
                    break;
                size = now;
            }
            settings.set_boolean("show-desktop-button-extend-to-corner", true);
            const monitor = Main.layoutManager.findMonitorForActor(button);
            const corner = [size[0] + size[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
                size[1] + size[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y];
            // The corner is covered by the area, or by the button itself where it
            // reaches the corner already.
            const covered = rects => [...rects, size].some(([x1, y1, x2, y2]) =>
                corner[0] >= x1 && corner[0] < x2 && corner[1] >= y1 && corner[1] < y2);
            // A bar that moved to another edge may still be settling.
            for (let wait = 0; wait < 20 && !covered(areas()); wait++)
                await sleep(100);
            const [b, rects] = [box(button), areas()];
            const covers = covered(rects);
            const overlaps = rects.some(([x1, y1, x2, y2]) => x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]);
            let clicks = 0;
            const id = button.connect("clicked", () => clicks++);
            await move(monitor.x + monitor.width / 2, monitor.y + monitor.height / 2);
            await move(...corner);
            await sleep(200);
            const hovered = button.hover;
            await click();
            await click();
            await move(monitor.x + monitor.width / 2, monitor.y + monitor.height / 2);
            await sleep(200);
            const left = !button.hover;
            button.disconnect(id);
            settings.set_boolean("show-desktop-button-extend-to-corner", false);
            settings.set_boolean("taskbar-floating", false);
            await sleep(300);
            const result = {same: JSON.stringify(size) === JSON.stringify(b), covers, overlaps, hovered,
                clicks, left, gone: areas().length === 0, tracks: button.track_hover};
            if (!covers)
                result.geometry = {size, b, rects, corner};
            const expected = {same: true, covers: true, overlaps: false, hovered: true, clicks: 2, left: true,
                gone: true, tracks: true};
            return JSON.stringify(result) === JSON.stringify(expected) || JSON.stringify(result);
        })()')
        echo "$position $result"
        [[ $result == "(true, 'true')" ]]
    done
    check 'const settings = ext._settings;
        for (const key of ["panel-position", "taskbar-floating", "show-desktop-button-visible"])
            settings.reset(key);
        settings.set_boolean("panel-autohide-enabled", global.testCorner.autohide);
        // The pointer goes back, away from the popups of later checks.
        const [x, y] = global.testCorner.from;
        global.testCorner.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), x, y);
        delete global.testCorner;
        return true;'
    sleep 0.5  # settle
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
