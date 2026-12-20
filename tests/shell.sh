#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail

check() {
    local result
    result=$(shell_eval "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        $1
    })()") || { echo "$result" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: $1" >&2; exit 1; }
}

toggle() {
    local result
    result=$(extension_call "$UUID" "$1")
    [[ $result == '(true,)' ]] || { echo "$result" >&2; exit 1; }
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(extension_call "$UUID" GetExtensionInfo) == *"'state': <$2.0>"* ]]; then
            return
        fi
        sleep 0.1
    done
    extension_call "$UUID" GetExtensionErrors >&2
    exit 1
}

shell_stats() {
    local file
    for file in /proc/[0-9]*/comm; do
        if [[ $(cat "$file") == gnome-shell ]]; then
            awk '/^(VmRSS|Threads):/' "${file%/*}/status"
            local descriptors=("${file%/*}"/fd/*)
            echo "File descriptors: ${#descriptors[@]}"
            return
        fi
    done
}

sleep 2
shell_stats
echo "Check allocation owners after disable"
for ((i=0; i<${CYCLES:-3}; i++)); do
    toggle EnableExtension 1
    check 'const refs = global.testOwners ??= [];
        const trayButton = ext._trayOverflowController._button;
        if (!trayButton || !trayButton._clickGesture)
            return false;
        refs.push(
            new WeakRef(ext._primaryPanelController),
            new WeakRef(ext._overviewIntegration),
            new WeakRef(trayButton),
            new WeakRef(trayButton._clickGesture)
        );
        return true;'
    if ((i == 0)); then
        check 'ext._queueRebuild(); return true;'
        sleep 0.4
        check 'return !!ext._primaryPanelController &&
            ext._primaryPanelController !== global.testOwners[0].deref();'
    fi
    toggle DisableExtension 2
done
sleep 0.5
for pass in 1 2 3; do
    shell_eval '(imports.system.gc(), true)'
done
check 'const retained = global.testOwners.filter(ref => ref.deref()).length;
    delete global.testOwners;
    return retained === 0 || "Retained owners: " + retained;'
shell_stats
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check style subscriptions and disconnection"
toggle EnableExtension 1
check 'const backend = ext._settings._styleKeys;
    const owner = {};
    let count = 0;
    const changed = () => count++;
    const id = backend.connect("changed::test", changed);
    backend.connectObject("changed::test", changed, "changed::other", changed, owner);
    backend._emit("changed::test", "test");
    if (count !== 2)
        return false;
    backend.disconnectObject(owner);
    backend._emit("changed::other", "other");
    backend._emit("changed::test", "test");
    backend.disconnect(id);
    backend._emit("changed::test", "test");
    return count === 3;'

# A highlight that waits for a width (it is shown, but laid out anew) and
# loses its blur meanwhile, as an item collapsed into the overflow does,
# stops waiting: the stage handler goes with the last waiting highlight
# instead of running on every stage update until the blur is destroyed.
echo "Check that a highlight losing its blur while it waits for a width leaves no stage handler"
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    global.testWaiting = {};
    import(extension.dir.get_child("src/panel/highlightBlur.js").get_uri()).then(module => {
        const target = new imports.gi.St.Widget({width: 40, height: 40,
            style: "background-color: rgba(255, 0, 0, 0.5);"});
        Main.uiGroup.add_child(target);
        const blur = new module.HighlightBlur({settings: ext._settings, targets: [target]});
        blur.setTargetOverride(target, {enabled: false, radius: 8, mode: "dynamic"});
        blur.enable();
        Object.assign(global.testWaiting, {target, blur});
    }).catch(error => {
        global.testWaiting.error = String(error);
    });
    return true;'
sleep 0.5
check 'const {target, blur, error} = global.testWaiting;
    if (error)
        return error;
    target.width = 0;
    blur.setTargetOverride(target, {enabled: true, radius: 8, mode: "dynamic"});
    blur._sync();
    const waited = blur._waiting.has(target) && blur._afterUpdateId !== 0;
    blur.setTargetOverride(target, {enabled: false, radius: 8, mode: "dynamic"});
    blur._sync();
    global.testWaiting.waited = waited;
    return waited || "the highlight did not wait";'
sleep 0.3
check 'const {target, blur, waited} = global.testWaiting;
    const result = [waited, blur._waiting.size, blur._afterUpdateId, target.width];
    blur.destroy();
    target.destroy();
    delete global.testWaiting;
    return (waited && result[1] === 0 && result[2] === 0) || JSON.stringify(result);'

echo "Check taskbar bar padding around every button"
check 'const settings = ext._settings;
    global.barPaddingSaved = global.settings.get_strv("favorite-apps");
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
    settings.set_boolean("panel-height-follow-icon-size", false);
    settings.set_int("icon-edge-padding", 3);
    settings.set_int("icon-size", 42);
    settings.set_int("panel-height", 48);
    settings.set_boolean("show-desktop-button-visible", true);
    return true;'
sleep 1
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
        sleep 0.4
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
sleep 0.5
[[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-zero
check 'global.zeroBarPadding = global.measureBarPadding(); return true;'
check 'global.setBarPadding(6); return true;'
sleep 0.5
[[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-fixed
check 'global.fixedBarPadding = global.measureBarPadding();
    ext._settings.set_boolean("panel-height-follow-icon-size", true);
    global.setBarPadding(0);
    return true;'
sleep 0.5
check 'global.followZeroBarPadding = global.measureBarPadding();
    global.setBarPadding(6);
    return true;'
sleep 0.5
[[ -z ${BAR_PADDING_SCREENSHOTS:-} ]] || screenshot styled-follow
check 'global.followBarPadding = global.measureBarPadding();
    ext._primaryPanelController._buttonPaddingController.setTouched(true);
    return true;'
sleep 0.5
check 'global.touchedBarPadding = global.measureBarPadding();
    ext._primaryPanelController._buttonPaddingController.setTouched(false);
    ext._settings.set_boolean("panel-height-follow-icon-size", false);
    ext._settings.set_int("panel-height", global.followZeroBarPadding.height);
    return true;'
sleep 0.5
check 'global.equalHeightBarPadding = global.measureBarPadding();
    ext._settings.set_boolean("panel-height-follow-icon-size", true);
    return true;'
sleep 0.5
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
sleep 0.5

echo "Check popup dismissal and pending tray hides"
sleep 0.5
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    global.testQueries = 0;
    menu._searchController._getProviders = () => [{
        getInitialResultSet() { global.testQueries++; return []; },
        filterResults: ids => ids,
    }];
    menu.open();
    menu._searchView.entry.set_text("test");
    const pending = menu.isOpen && menu._searchController._searchTimeoutId;
    menu._menu.close({animate: false});
    return !!pending && !menu.isOpen;'
sleep 0.35
check 'const role = "appindicator-test";
    const tray = ext._trayOverflowController;
    const container = new imports.gi.St.Widget({visible: true});
    Main.panel.statusArea[role] = {container};
    tray._onPanelChildAdded(container);
    const hidden = !container.visible;
    ext._settings.set_boolean("tray-overflow-enabled", false);
    const restored = container.visible;
    delete Main.panel.statusArea[role];
    container.destroy();
    const calls = global.testQueries;
    delete global.testQueries;
    return (hidden && restored && calls === 0) || {hidden, restored, calls};'
check 'const spotlight = ext._core.startButtonController._menuController.ensureSpotlightController();
    spotlight.open();
    const opened = spotlight.isOpen;
    spotlight.close(false);
    return opened && !spotlight.isOpen;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check tray teardown before the rescan"
toggle EnableExtension 1
check 'ext._settings.set_boolean("tray-overflow-enabled", true);
    for (const [name, visible] of [["visible", true], ["hidden", false], ["gone", true]]) {
        const container = new imports.gi.St.Widget({visible});
        Main.panel.statusArea["appindicator-" + name] = {container};
        ext._trayOverflowController._onPanelChildAdded(container);
        if (name === "gone") {
            container.destroy();
            delete Main.panel.statusArea["appindicator-gone"];
        }
    }
    ext._trayOverflowController._releaseAll();
    let ok = true;
    for (const name of ["visible", "hidden"]) {
        const {container} = Main.panel.statusArea["appindicator-" + name];
        ok &&= container.visible === (name === "visible");
        delete Main.panel.statusArea["appindicator-" + name];
        container.destroy();
    }
    return ok;'
toggle DisableExtension 2

echo "Check panel and overflow tray hit areas"
# Under load the indicator, the overflow cell and the pointer motion can
# all lag a fixed wait, so each step waits until its actor is laid out or
# hovered before the next move or click.
wait_tray() {
    for ((attempt=0; attempt<100; attempt++)); do
        [[ $(shell_eval "(() => {
            const ext = Main.extensionManager.lookup('$UUID').stateObj;
            const state = global.testTrayHit;
            const cell = () => ext._trayOverflowController._stashed.get('appindicator-hit-test')?.cell;
            return Boolean($1);
        })()") == "(true, 'true')" ]] && return
        sleep 0.05
    done
    echo "Tray hit areas: timed out waiting for $1" >&2
    exit 1
}
laid_out='a => a?.mapped && a.has_allocation() && a.width > 0'
toggle EnableExtension 1
check 'const {Clutter, GLib, St} = imports.gi;
    const tray = ext._trayOverflowController;
    const settings = ext._settings;
    settings.set_boolean("tray-overflow-enabled", false);
    settings.set_int("panel-button-padding", 18);
    const indicator = new tray._button.constructor(0.5, "Test tray indicator", true);
    const icon = new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"});
    indicator.add_child(icon);
    Main.panel.addToStatusArea("appindicator-hit-test", indicator);
    const state = global.testTrayHit = {indicator, icon, clicks: 0};
    indicator.connect("button-press-event", () => { state.clicks++; return Clutter.EVENT_STOP; });
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (actor, offset = null) => {
        const [x, y] = actor.get_transformed_position();
        const [, height] = actor.get_transformed_size();
        const [iconX] = icon.get_transformed_position();
        const point = [Math.floor(offset === null ? (x + iconX) / 2 : x + offset),
            Math.floor(y + height / 2)];
        if (point[0] <= x || point[0] >= iconX)
            throw new Error("No left padding to exercise");
        for (let step = 0; step < 3; step++)
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
    };
    state.click = () => {
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    };
    return true;'
sleep 0.4
wait_tray "($laid_out)(state.indicator) && ($laid_out)(state.icon)"
check 'const state = global.testTrayHit;
    state.move(state.indicator);
    return true;'
sleep 0.2
wait_tray 'state.indicator.hover'
check 'const state = global.testTrayHit;
    state.click();
    return state.indicator.hover;'
sleep 0.2
check 'const settings = ext._settings;
    const {GLib} = imports.gi;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {tray: {name: "Tray", styles: {
        "trayPopups-trayItems-normal": {
            border: {source: "custom", color: "rgb(255,190,80)", width: 3},
            padding: {top: 12, right: 12, bottom: 12, left: 12},
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        trayItemRest: "user:tray/trayPopups-trayItems-normal",
    }));
    settings.set_boolean("tray-overflow-enabled", true);
    return global.testTrayHit.clicks === 1;'
sleep 0.5
check 'const tray = ext._trayOverflowController;
    tray._toggleMenuFrom(tray._button);
    return tray._menu.isOpen;'
sleep 0.4
wait_tray "($laid_out)(cell()) && ($laid_out)(state.icon)"
check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
    const {St} = imports.gi;
    const node = cell.get_theme_node();
    global.testTrayHit.move(cell);
    return node.get_padding(St.Side.LEFT) === 12 && node.get_border_width(St.Side.LEFT) === 3;'
sleep 0.2
wait_tray 'cell().has_style_pseudo_class("hover")'
check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
    global.testTrayHit.click();
    return cell.has_style_pseudo_class("hover");'
sleep 0.5
check 'const state = global.testTrayHit;
    const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
    state.move(cell, 1);
    return state.clicks === 2;'
sleep 0.2
wait_tray 'cell().has_style_pseudo_class("hover")'
check 'const {cell} = ext._trayOverflowController._stashed.get("appindicator-hit-test");
    global.testTrayHit.click();
    return cell.has_style_pseudo_class("hover");'
sleep 0.2
check 'const state = global.testTrayHit;
    const clicked = state.clicks === 3;
    const settings = ext._settings;
    settings.set_boolean("tray-overflow-enabled", false);
    state.indicator.destroy();
    delete global.testTrayHit;
    settings.reset("panel-button-padding");
    settings.reset("tray-overflow-enabled");
    settings.reset("style-assignments");
    settings.reset("style-library");
    return clicked;'
toggle DisableExtension 2

echo "Check clock alignment in horizontal and vertical panels"
# A panel position change rebuilds the extension from an idle, and the new
# clock controller lays the clock out again after the next stage update.
# Under load both can come after any fixed wait, so wait until neither is
# pending and a frame has been painted since.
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
    sleep 0.6
    wait_clock_settled
    for alignment in left center right; do
        check "ext._settings.set_string('clock-custom-alignment', '$alignment'); return true;"
        sleep 0.2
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
sleep 0.6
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

echo "Check per-app window scans and pressure barrier lifetime"
toggle EnableExtension 1
check 'Main.overview.hide();
    ext._settings.set_boolean("hot-edge-overview-enabled", false);
    ext._settings.set_boolean("panel-autohide-enabled", true);
    ext._settings.set_string("panel-autohide-reveal-mode", "pressure");
    return true;'
sleep 2
check 'const auto = ext._primaryPanelController._autoHideController;
    const original = auto._edgePressureBarrier;
    auto._syncPressureBarrier();
    const reused = !!original && original === auto._edgePressureBarrier;
    ext._settings.set_int("panel-autohide-pressure-threshold", 111);
    const changed = !!auto._edgePressureBarrier && original !== auto._edgePressureBarrier;

    const taskbar = Object.create(ext._core.taskbarController);
    let reads = 0;
    const windows = Array.from({length: 100}, () => ({
        get skip_taskbar() { reads++; return false; },
        get_title: () => "test",
    }));
    const app = {get_windows: () => windows};
    taskbar._appButtons = windows.map(window => ({
        _taskbarApp: app,
        _taskbarWindow: window,
        _taskbarButton: {remove_style_pseudo_class() {}},
        _taskbarStateKey: "false|true|true|1|false|test|",
        set_style_class_name() {},
    }));
    taskbar.syncButtonStates();
    const first = reads;
    taskbar.syncButtonStates();
    return (reused && changed && first === 100 && reads === 200) ||
        {reused, changed, first, reads};'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check superseded volume actions and late search results"
result=$(shell_eval '(async () => {
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {LocationApp} = await import("file://" + path + "/src/locations/locationApp.js");
    const replacement = new imports.gi.Gio.Cancellable();
    const action = {
        get_actions: () => [{id: "mount", label: "Mount"}],
        _volume: {
            get_drive: () => null,
            mount() { action._actionCancellable = replacement; },
        },
    };
    const mounted = await LocationApp.prototype._runVolumeAction.call(action, "mount");
    if (mounted !== false || action._actionCancellable !== replacement)
        return false;

    const {StartMenuSearchController} = await import("file://" + path + "/src/startMenu/startMenuSearchController.js");
    const search = new StartMenuSearchController();
    let updates = 0;
    const provider = {getInitialResultSet: async () => [], filterResults: ids => ids};
    const group = {provider, results: [], complete: false};
    const pending = search._queryProvider(group, ["test"], null, new imports.gi.Gio.Cancellable(),
        search._generation, [group], () => updates++);
    search.destroy();
    await pending;
    return updates === 0 && !group.complete;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

echo "Check command deadlines with inherited pipes"
result=$(shell_eval '(async () => {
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
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

echo "Check system and custom Grid Alt-Tab shortcuts"
toggle EnableExtension 1
check 'const grid = ext._gridAltTabController;
    const none = imports.gi.Meta.KeyBindingAction.NONE;
    const wm = new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.wm.keybindings"});
    const settings = ext._settings;
    const registered = () => [grid._forwardAction !== none, grid._backwardAction !== none];
    const system = registered();
    settings.set_strv("grid-alt-tab-hotkey", ["<Alt>Tab", "<Control><Alt>F9"]);
    const mixed = registered();
    const saved = settings.get_strv("grid-alt-tab-hotkey");
    if (saved.length !== 2 || saved[0] !== "<Alt>Tab")
        return "Filtering changed the saved shortcuts";
    settings.reset("grid-alt-tab-hotkey");
    wm.set_strv("switch-applications-backward", []);
    const fallback = registered();
    wm.reset("switch-applications-backward");
    const restored = registered();
    const actual = [system, mixed, fallback, restored];
    return (JSON.stringify(actual) === "[[false,false],[true,false],[false,true],[false,false]]") || actual;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check Start menu footer style"
toggle EnableExtension 1
check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
    return true;'
sleep 0.5
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {footer: {name: "Footer", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 3},
            radius: 16,
            padding: {top: 14, right: 24, bottom: 14, left: 24},
            text: {source: "custom", color: "rgb(255,230,110)"},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 12, size: 2, offset: 4},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:footer/startMenu-footer-normal",
    }));
    return menu.isOpen;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const style = footer.actor.get_style() ?? "";
    const text = footer._userNameLabel.get_style() ?? "";
    return style.includes("24, 80, 100") && style.includes("255, 190, 80") &&
        style.includes("border-radius: 16px") && style.includes("padding: 14px 24px 14px 24px") &&
        text.includes("255, 230, 110") && Boolean(footer.actor.get_effect("simple-taskbar-style-effects"));'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    return true;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    return !footer.actor.get_style() && !footer._userNameLabel.get_style() &&
        !footer.actor.get_effect("simple-taskbar-style-effects");'
echo "Check Start menu footer text shadow without a surface"
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fshadow: {name: "FooterShadow", styles: {
        "startMenu-footer-normal": {
            textShadow: {color: "rgb(246,30,173)", transparency: 12, size: 4, spread: 8, offset: 5, angle: 35},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:fshadow/startMenu-footer-normal",
    }));
    return menu.isOpen;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const style = footer._userNameLabel.get_style() ?? "";
    return style.includes("-simple-taskbar-text-shadow:") && style.includes("246, 30, 173") &&
        Boolean(footer._userNameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline"));'
check 'const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fshadow: {name: "FooterShadow", styles: {
        "startMenu-footer-normal": {
            textShadow: {color: "rgb(246,30,173)", transparency: 12, size: 4, spread: 8, offset: 5, angle: 35},
        },
        "startMenu-buttons-normal": {
            textShadow: {color: "rgb(10,242,65)", transparency: 0, size: 0, spread: 4, offset: 2, angle: 180},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:fshadow/startMenu-footer-normal",
        startMenuFooterRest: "user:fshadow/startMenu-buttons-normal",
    }));
    return true;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const style = footer._userNameLabel.get_style() ?? "";
    return style.includes("text-shadow:") && style.includes("10, 242, 65") &&
        !style.includes("-simple-taskbar-text-shadow:") &&
        !footer._userNameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline");'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    return true;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    return !footer._userNameLabel.get_style() &&
        !footer._userNameLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline");'
echo "Check Start menu footer horizontal text alignment"
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    return menu.isOpen;'
sleep 0.5
check 'const Clutter = imports.gi.Clutter;
    const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const button = footer.actor.get_first_child();
    global.testFooterHalign = {baseX: footer._userNameLabel.get_transformed_position()[0]};
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
        "startMenu-footer-normal": {textHalign: "right"},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:fhalign/startMenu-footer-normal",
    }));
    return button.x_align === Clutter.ActorAlign.START;'
sleep 0.5
check 'const Clutter = imports.gi.Clutter;
    const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const button = footer.actor.get_first_child();
    const rightX = footer._userNameLabel.get_transformed_position()[0];
    global.testFooterHalign.rightX = rightX;
    return button.x_align === Clutter.ActorAlign.END && rightX > global.testFooterHalign.baseX + 100;'
check 'const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
        "startMenu-footer-normal": {textHalign: "center"},
    }}}}));
    return true;'
sleep 0.5
check 'const Clutter = imports.gi.Clutter;
    const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const button = footer.actor.get_first_child();
    const centerX = footer._userNameLabel.get_transformed_position()[0];
    return button.x_align === Clutter.ActorAlign.CENTER &&
        centerX > global.testFooterHalign.baseX + 50 &&
        centerX < global.testFooterHalign.rightX - 50;'
check 'const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fhalign: {name: "FooterHalign", styles: {
        "startMenu-footer-normal": {textHalign: "right"},
        "startMenu-buttons-normal": {textHalign: "left"},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:fhalign/startMenu-footer-normal",
        startMenuFooterRest: "user:fhalign/startMenu-buttons-normal",
    }));
    return true;'
sleep 0.5
check 'const Clutter = imports.gi.Clutter;
    const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const button = footer.actor.get_first_child();
    const x = footer._userNameLabel.get_transformed_position()[0];
    return button.x_align === Clutter.ActorAlign.START && Math.abs(x - global.testFooterHalign.baseX) <= 2;'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    delete global.testFooterHalign;
    return true;'
sleep 0.5
check 'const Clutter = imports.gi.Clutter;
    const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    return footer.actor.get_first_child().x_align === Clutter.ActorAlign.START;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check Start menu footer style at the widened ends of the Look sliders"
toggle EnableExtension 1
check 'ext._settings.set_boolean("windows-start-menu-enabled", true);
    return true;'
sleep 0.5
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    const settings = ext._settings;
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {wide: {name: "Wide", styles: {
        "startMenu-footer-normal": {
            background: {source: "custom", color: "rgb(24,80,100)"},
            border: {source: "custom", color: "rgb(255,190,80)", width: 15},
            radius: 70,
            padding: {top: 60, right: 62, bottom: 60, left: 62},
            shadow: {color: "rgb(0,0,0)", transparency: 0, spread: 70, size: 60, offset: 30},
        },
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        startMenuFooterBar: "user:wide/startMenu-footer-normal",
    }));
    return menu.isOpen;'
sleep 0.5
check 'const footer = ext._core.startButtonController._menuController.startMenu._footerController;
    const St = imports.gi.St;
    const node = footer.actor.get_theme_node();
    const shadow = footer.actor.get_effect("simple-taskbar-style-effects")?._shadow;
    const drawn = [node.get_border_width(St.Side.RIGHT), node.get_border_radius(0), node.get_padding(St.Side.TOP),
        node.get_padding(St.Side.LEFT), shadow?.size, shadow?.spread, shadow?.offset];
    return JSON.stringify(drawn) === "[15,70,60,62,60,70,30]" || JSON.stringify(drawn);'
check 'const menu = ext._core.startButtonController._menuController.startMenu;
    ext._settings.reset("style-assignments");
    ext._settings.reset("style-library");
    menu.close();
    return true;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check that disabling takes back style shadows from shell actors"
toggle EnableExtension 1
check 'const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, offset: 2};
    const settings = ext._settings;
    const text = {source: "theme", transparency: 60};
    global.originalPanelRedirect = Main.panel.offscreen_redirect;
    settings.set_boolean("taskbar-floating", true);
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "taskbar-bar-normal": {shadow: fx, text},
        "tooltips-tooltips-normal": {shadow: fx, glow: fx, textShadow: fx},
        "otherButtons-buttons-normal": {textShadow: fx, iconShadow: fx},
        "otherButtons-buttons-hover": {shadow: fx},
    }}}}));
    settings.set_value("style-assignments", new imports.gi.GLib.Variant("a{ss}", {
        taskbar: "user:fx/taskbar-bar-normal",
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        menuButtonRest: "user:fx/otherButtons-buttons-normal",
        plainButtonRest: "user:fx/otherButtons-buttons-normal",
        menuButtonHover: "user:fx/otherButtons-buttons-hover",
        plainButtonHover: "user:fx/otherButtons-buttons-hover",
    }));
    return true;'
sleep 1
check 'Main.panel.statusArea.dateMenu.set_hover(true);
    Main.panel.statusArea.quickSettings.menu.open(false);
    return true;'
sleep 1
count_styled='const counts = {effects: 0, shadows: 0, inline: 0};
    const walk = actor => {
        if (actor.get_effect("simple-taskbar-style-effects"))
            counts.effects++;
        if (/simple-taskbar-content-shadow-/.test(actor.get_style_class_name?.() ?? ""))
            counts.shadows++;
        if (/(text|icon)-shadow/.test(actor.get_style?.() ?? ""))
            counts.inline++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);'
check "$count_styled
    return (counts.effects > 0 && counts.shadows > 0) || counts;"
check 'const {ALWAYS, ON_IDLE} = imports.gi.Clutter.OffscreenRedirect;
    return Boolean(Main.panel.get_effect("simple-taskbar-style-effects")) &&
        Main.panel.offscreen_redirect === (global.originalPanelRedirect & ~(ALWAYS | ON_IDLE));'
check 'const clock = Main.panel.statusArea.dateMenu._clockDisplay;
    return clock.opacity === 255 && clock.clutter_text.opacity === 102;'
check 'Main.panel.statusArea.quickSettings.menu.close(false);
    Main.panel.statusArea.dateMenu.set_hover(false);
    return true;'
toggle DisableExtension 2
check "$count_styled
    return (counts.effects === 0 && counts.shadows === 0 && counts.inline === 0) || counts;"
check 'return Main.panel.offscreen_redirect === global.originalPanelRedirect;'
check 'return Main.panel.statusArea.dateMenu._clockDisplay.clutter_text.opacity === 255;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

echo "Check other button padding, shadow and icon size"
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
sleep 1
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
sleep 1
check 'const qs = Main.panel.statusArea.quickSettings;
    const style = qs.get_style() ?? "";
    return style.includes("natural-hpadding: 20px") || style;'
check 'const icons = [];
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

# The surface effect is a field of the styles (surfaceEffectPlaces.js).
# global.effectSet(settings, {styleId: effect}) uses a set whose styles draw
# only those effects (null for None), over the theme look;
# global.surfaceEffect(settings, id, styleIds, options) gives the same
# effect to each style (by default the states that drew the Hover and Focus
# Effect of before).
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testEffectHelper = {};
    Promise.all(["src/shared/styles.js", "src/shared/legacyHighlightEffect.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([styles, legacy]) => {
        global.effectSet = (settings, effects) => {
            const raw = Object.fromEntries(Object.entries(effects).filter(([, effect]) => effect)
                .map(([id, effect]) => [id, {highlightEffect: effect}]));
            const set = styles.normalizeSet({name: "FX", partsRevision: styles.SET_PARTS_REVISION, styles: raw});
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: set}}));
            settings.set_value("style-assignments",
                new imports.gi.GLib.Variant("a{ss}", styles.setAssignments("user:fx", set)));
        };
        global.surfaceEffect = (settings, id, ids = legacy.LEGACY_EFFECT_STATES, options = {}) =>
            global.effectSet(settings, Object.fromEntries(ids.map(styleId => [styleId, id && {id, options}])));
        state.done = true;
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.3
check 'const state = global.testEffectHelper;
    delete global.testEffectHelper;
    return state.done === true || String(state.error);'

echo "Check that the Glass effect draws its material while hovered and None and disable take it away"
toggle EnableExtension 1
check 'global.glassRedirect = Main.panel.offscreen_redirect;
    global.surfaceEffect(ext._settings, "liquid-glass");
    ext._core.startButtonController.actor.set_hover(true);
    return true;'
sleep 0.5
glass_materials='const materials = [];
    const walk = actor => {
        const effect = actor.get_effect?.("simple-taskbar-glass-material");
        if (effect)
            materials.push(effect);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);'
# The backdrop is read below the panel, so its caching redirect is held.
check 'const {ALWAYS, ON_IDLE} = imports.gi.Clutter.OffscreenRedirect;
    const effect = ext._core.startButtonController._hover.get_effect("simple-taskbar-glass-material");
    return (effect?.strength === 1 && !(Main.panel.offscreen_redirect & (ALWAYS | ON_IDLE))) ||
        JSON.stringify([effect?.strength, Main.panel.offscreen_redirect]);'
# Glass draws through the base every Hover and Focus Effect shares: the
# layer's effect is the base's, drawing the Glass module of the registry.
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testGlassBase = {};
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects]) => {
        const layer = ext._core.startButtonController._hover;
        const effect = paint.highlightEffectOn(layer);
        state.result = (effect?.definition === effects.highlightEffect("liquid-glass") &&
            effect === layer.get_effect("simple-taskbar-glass-material")) || String(effect?.definition?.id);
    }).catch(error => {
        state.result = String(error);
    });
    return true;'
sleep 0.3
check 'const result = global.testGlassBase.result;
    delete global.testGlassBase;
    return result === true || String(result);'
check 'ext._core.startButtonController.actor.set_hover(false);
    return true;'
sleep 0.5
# The Normal state has no effect: the material fades out and is taken away.
check 'return !ext._core.startButtonController._hover.get_effect("simple-taskbar-glass-material") &&
    Main.panel.offscreen_redirect === global.glassRedirect;'
check 'global.surfaceEffect(ext._settings, null);
    return true;'
sleep 0.5
check "$glass_materials
    return materials.length === 0 || materials.length;"
check 'global.surfaceEffect(ext._settings, "liquid-glass");
    ext._core.startButtonController.actor.set_hover(true);
    return true;'
sleep 0.5
toggle DisableExtension 2
check "$glass_materials
    return (materials.length === 0 && Main.panel.offscreen_redirect === global.glassRedirect) || materials.length;"
toggle EnableExtension 1
check 'for (const key of ["style-library", "style-assignments"])
        ext._settings.reset(key);
    return true;'
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A member of a folder popup takes the popup's own hover animation, and a
# click plays the click animation before the popup closes. The window the
# click focuses used to close the popup at once.
echo "Check folder popup hover and click animations"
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

# The Attention style of an icon is its mark and picks its animation: every
# click animation and the old motions play on application buttons, the spark
# runs around the mark in the border color of the style, and a folder popup
# member plays the animation of the folder items' Attention style. Window
# cards and Start menu apps play through the same player.
echo "Check the Attention animations, spark and mark on app buttons and folder items"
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

# While its mark shows, an app button takes the text colour and the padding
# of the Attention style, and gives them back when the mark goes.
echo "Check that the Attention style colours the label and pads the button"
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

echo "Check the folder item Attention options and the focused folder item alignment and blur"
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

# With a large hover zoom the enlarged member holds the hover, and the pointer
# hands it straight to the neighbour it reaches. The leave of the old member
# came after the enter of a member earlier in the grid and cancelled the
# preview waiting to open there.
echo "Check that a folder member reached from its neighbour schedules its preview"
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

echo "Check that a hovered taskbar icon keeps its hover animation while its menu is open"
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

echo "Check that a grid folder spins on hover and offers every icon arrangement"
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

# The Show desktop button is a part of the other buttons: its border is the
# line beside it, and its hover state has a background of its own.
echo "Check the border and hover background of the Show desktop button"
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

# A styled Show desktop button draws what its style says: Border off draws
# no line, its margin replaces the gap of the stylesheet, its padding widens
# it, and Desktop shown without a style of its own inherits Normal, where
# Background off draws no theme background.
echo "Check that a styled Show desktop button draws no theme line, gap or background"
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

# The padding of a Hover, Pressed or Desktop shown style widens the button in
# that state, also in a set that leaves Normal without a style.
echo "Check that the Show desktop button takes the padding of its state without a Normal style"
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

# At the end of a floating bar with padding, the button follows the curve of
# the bar: its corners on the bar's side take the bar radius less the
# padding (12 - 4), at the full height of the button.
echo "Check that the Show desktop button follows the corner of a padded floating bar"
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

# Extend to corner: the pointer hovers and clicks the Show desktop button
# anywhere between it and the nearest screen corner, while the button keeps
# its size; in each orientation of the bar, floating too.
echo "Check that the Show desktop button extends to the nearest corner"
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
    sleep 1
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
sleep 0.5
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# St disposes every theme node when the theme changes. A highlight layer that
# kept its node warned on each later restyle, which run.sh fails on.
echo "Check that highlight layers restyle after a theme change"
result=$(shell_eval '(async () => {
    const {GLib, Gio, St} = imports.gi;
    const {path} = Main.extensionManager.lookup("simple-taskbar@sultech");
    const {setHighlightLayerStyle} = await import("file://" + path + "/src/shared/highlightSettings.js");
    const layer = new St.Widget({width: 20, height: 20});
    global.stage.add_child(layer);
    setHighlightLayerStyle(layer, "background-color: rgb(255, 0, 0); transition-duration: 200ms;");
    // The next look counts from the frame after this one, while the red one
    // still fades in.
    await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const file = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_tmp_dir(), "simple-taskbar-theme-change.css"]));
    file.replace_contents(new TextEncoder().encode(".simple-taskbar-theme-change {}"), null, false, 0, null);
    const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
    theme.load_stylesheet(file);
    theme.unload_stylesheet(file);
    file.delete(null);
    setHighlightLayerStyle(layer, "background-color: rgb(0, 0, 255); transition-duration: 200ms;");
    const previous = layer._highlightPreviousPaint?.background;
    layer.destroy();
    return JSON.stringify(previous) === "[255,0,0,255]" || previous;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

echo "Check live progress, badge and attention on the preferences icon"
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
echo "Check live badge offsets and overlay borders"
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

echo "Check tooltip shadow shape, content shadow size, and Start menu style fixes"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib, Shell, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const favorites = global.settings.get_strv("favorite-apps");
    global.settings.set_strv("favorite-apps", []);
    settings.set_strv("start-menu-pinned-apps", ["org.gnome.Calculator.desktop"]);
    const usage = Shell.AppUsage.get_default();
    const originalMostUsed = usage.get_most_used;
    const installed = Shell.AppSystem.get_default().get_installed()
        .filter(info => info.should_show())
        .map(info => Shell.AppSystem.get_default().lookup_app(info.get_id()))
        .filter(Boolean);
    usage.get_most_used = () => installed.slice(0, 4);

    const menu = ext._core.startButtonController._menuController.startMenu;
    menu._pinnedViewController._pinnedSignature = null;
    menu.open();
    await sleep(150);
    const findRecommendedRows = root => {
        const rows = [];
        const walk = actor => {
            if (actor.get_style_class_name?.()?.includes("simple-taskbar-windows-start-recommended-row"))
                rows.push(actor);
            actor.get_children().forEach(walk);
        };
        walk(root);
        return rows;
    };
    const measureLayout = () => {
        const row = findRecommendedRows(menu._content)[0];
        const [left, right] = row.get_children();
        return {
            menuSize: [menu._root.width, menu._root.height].map(Math.round),
            left: [...left.get_transformed_position(), ...left.get_transformed_size()].map(Math.round),
            right: [...right.get_transformed_position(), ...right.get_transformed_size()].map(Math.round),
        };
    };
    const baselineLayout = measureLayout();
    const baselineScroll = menu._scrollView.get_style();
    menu.close(false);

    const fx = {color: "rgb(255,0,0)", transparency: 0, size: 6, spread: 10, offset: 0, angle: 180};
    const iconFx = {color: "rgb(255,120,0)", transparency: 0, size: 4, spread: 2, offset: 0, angle: 180};
    const textFx = {color: "rgb(0,120,255)", transparency: 0, size: 3, spread: 2, offset: 0, angle: 180};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {fx: {name: "FX", styles: {
        "tooltips-tooltips-normal": {shadow: fx},
        "startMenu-popups-normal": {
            text: {source: "custom", color: "rgb(12,210,84)", transparency: 0},
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
        },
        "startMenu-apps-normal": {
            border: {source: "custom", color: "rgb(220,40,160)", width: 3, transparency: 0},
            shadow: fx,
            iconShadow: iconFx,
            textShadow: textFx,
        },
    }}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
        tooltipPopup: "user:fx/tooltips-tooltips-normal",
        startMenuPopup: "user:fx/startMenu-popups-normal",
        spotlightPopup: "user:fx/startMenu-popups-normal",
        startMenuPinnedRestIdle: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestRunning: "user:fx/startMenu-apps-normal",
        startMenuPinnedRestFocused: "user:fx/startMenu-apps-normal",
        startMenuAppRestIdle: "user:fx/startMenu-apps-normal",
        startMenuAppRestRunning: "user:fx/startMenu-apps-normal",
        startMenuAppRestFocused: "user:fx/startMenu-apps-normal",
        spotlightResultRestIdle: "user:fx/startMenu-apps-normal",
        spotlightResultRestRunning: "user:fx/startMenu-apps-normal",
        spotlightResultRestFocused: "user:fx/startMenu-apps-normal",
    }));
    await sleep(150);

    // Tooltip shadow follows the pill corners without offscreen FBO cropping.
    const appItems = [];
    const walkApps = actor => {
        if (actor._taskbarApp && actor.mapped)
            appItems.push(actor);
        actor.get_children().forEach(walkApps);
    };
    walkApps(Main.layoutManager.uiGroup);
    const tooltips = ext._core.windowPreviews._tooltipController;
    tooltips._showTooltip(appItems[0]);
    const tooltip = tooltips._appTooltip;
    const caching = Clutter.OffscreenRedirect.ALWAYS | Clutter.OffscreenRedirect.ON_IDLE;
    const tooltipRadius = tooltip.get_theme_node().get_border_radius(0);
    const tooltipUncached = Boolean(tooltip.get_effect("simple-taskbar-style-effects")) &&
        (tooltip.offscreen_redirect & caching) === 0;
    tooltips.hide(false);

    // Start menu text color, transparent-background border, content shadow size, and unclipped Recommended shadows.
    menu.open();
    await sleep(200);
    const shadowedLayout = measureLayout();

    const headingColor = menu._headerTitle.get_theme_node().get_foreground_color().to_string();
    const recRow = findRecommendedRows(menu._content)[0];
    const [leftBtn, rightBtn] = recRow.get_children();
    const findLabel = actor => actor instanceof St.Label ? actor : actor.get_children().map(findLabel).find(Boolean);
    const findIcon = actor => actor instanceof St.Icon ? actor : actor.get_children().map(findIcon).find(Boolean);
    const recLabel = findLabel(leftBtn);
    const recIcon = findIcon(leftBtn);
    const labelColor = recLabel.get_theme_node().get_foreground_color().to_string();
    const textOutline = Boolean(recLabel.clutter_text.get_effect("simple-taskbar-content-shadow-outline"));
    const iconOutline = Boolean(recIcon.get_effect("simple-taskbar-content-shadow-outline"));
    // Off means off: a styled state with Background off draws no background, theme or own.
    const borderAlone = rightBtn.get_theme_node().get_border_width(St.Side.RIGHT) === 3 &&
        rightBtn.get_theme_node().get_background_color().alpha === 0;

    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const reach = (fx.size + fx.spread) * scale;
    const scrollNode = menu._scrollView.get_theme_node();
    const [scrollX, scrollY] = menu._scrollView.get_transformed_position();
    const contentBox = scrollNode.get_content_box(new Clutter.ActorBox({x2: menu._scrollView.width, y2: menu._scrollView.height}));
    const clipLeft = scrollX + contentBox.x1;
    const clipTop = scrollY + contentBox.y1;
    const clipRight = scrollX + contentBox.x2;
    const [leftX] = leftBtn.get_transformed_position();
    const [rightX] = rightBtn.get_transformed_position();
    const [rightW] = rightBtn.get_transformed_size();
    const pinnedFirst = menu._content.get_first_child();
    const [, firstY] = pinnedFirst.get_transformed_position();
    const shadowUnclipped = leftX - reach >= clipLeft - 1 &&
        rightX + rightW + reach <= clipRight + 1 &&
        firstY - reach >= clipTop - 1;

    const popupBorder = menu._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    menu.close(false);

    const spotlight = ext._core.startButtonController._menuController.ensureSpotlightController();
    spotlight.open();
    const [app] = installed;
    spotlight._searchView.displayResults([{provider: {id: "test"}, results: [{
        provider: {id: "test"}, id: app.get_id(), app, name: app.get_name(), meta: {createIcon: size => app.create_icon_texture(size)},
    }]}], true);
    await sleep(250);
    const spotlightLabel = [...spotlight._itemStyles._items.values()].find(item =>
        item.prefix === "spotlightResult")?.labels[0];
    const spotlightColor = spotlightLabel?.get_theme_node().get_foreground_color().to_string();
    const spotlightBorder = spotlight._menu.box.get_theme_node().get_border_width(St.Side.RIGHT) === 3;
    spotlight.close(false);
    settings.reset("style-library");
    settings.reset("style-assignments");
    await sleep(250);
    menu.open();
    await sleep(200);
    const defaultLayout = baselineScroll === menu._scrollView.get_style() &&
        JSON.stringify(baselineLayout) === JSON.stringify(measureLayout());
    menu.close(false);
    global.settings.set_strv("favorite-apps", favorites);
    usage.get_most_used = originalMostUsed;
    settings.reset("start-menu-pinned-apps");
    const summary = {
        tooltipRadius: tooltipRadius > 0,
        tooltipUncached,
        defaultLayout,
        headingColor,
        labelColor,
        textOutline,
        iconOutline,
        borderAlone,
        shadowUnclipped,
        popupBorder,
        spotlightColor,
        spotlightBorder,
    };
    const expected = {
        tooltipRadius: true,
        tooltipUncached: true,
        defaultLayout: true,
        headingColor: "#0cd254ff",
        labelColor: "#0cd254ff",
        textOutline: true,
        iconOutline: true,
        borderAlone: true,
        shadowUnclipped: true,
        popupBorder: true,
        spotlightColor: "#0cd254ff",
        spotlightBorder: true,
    };
    return JSON.stringify(summary) === JSON.stringify(expected) ||
        JSON.stringify({summary, baselineLayout, shadowedLayout, clipLeft, clipRight, leftX, rightX, rightW, reach});
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
check 'let outlines = 0;
    const walk = actor => {
        if (actor.get_effect("simple-taskbar-content-shadow-outline"))
            outlines++;
        if (actor.clutter_text?.get_effect("simple-taskbar-content-shadow-outline"))
            outlines++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    return outlines === 0 || outlines;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# The Alt-Tab grid and the hover preview need a window. A Wayland window joins
# the tab list before its first frame, and a preview skips a window whose
# actor has no size yet, so wait until it has drawn.
wait_for_drawn_window() {
    for ((attempt=0; attempt<200; attempt++)); do
        [[ $(shell_eval 'global.display.get_tab_list(0, null).filter(window => !window.is_hidden() &&
            window.get_compositor_private()?.get_size().every(size => size > 0)).length') == "(true, '1')" ]] &&
            return
        sleep 0.1
    done
    echo "The test window did not draw within 20 s" >&2
    exit 1
}
toggle EnableExtension 1
gnome-text-editor >/dev/null 2>&1 &
editor=$!
wait_for_drawn_window
echo "Check that a window hover preview draws its miniature style"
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

echo "Check that Alt-Tab cards and titles take corners apart from the hover previews"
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
echo "Check the Alt-Tab preview height and width limits"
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
echo "Check text alignment of app labels, a tooltip, Start menu items and titles"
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
echo "Check that an Active style alone aligns the label of the focused button"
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

echo "Check all Alt-Tab title alignments against the title box"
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
echo "Check all window preview title vertical alignments"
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
echo "Check the Alt-Tab icon, paddings and title states"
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
# Glass is the material of the states of the elements that choose it: the
# other panel buttons, window previews and Alt-Tab cards show it while
# hovered, the tray items and Start menu items draw no effect, None takes
# it away, and so does disable. In dock mode the elements keep their own.
echo "Check that Glass draws its material under the highlights of the bar in use"
check 'const {Clutter, GLib, St} = imports.gi;
    const settings = ext._settings;
    const tray = ext._trayOverflowController;
    const indicator = new tray._button.constructor(0.5, "Glass tray indicator", true);
    indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-glass-test", indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    global.surfaceEffect(settings, "liquid-glass");
    const find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => find(child, test)).find(Boolean) ?? null;
    const state = global.testGlassAll = {indicator, find};
    state.editor = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    state.names = ["panel", "altTab"];
    state.without = ["tray", "start"];
    const menu = ext._core.startButtonController._menuController.startMenu;
    menu.open();
    state.menu = menu;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        state.popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 1
glass_targets='const state = global.testGlassAll;
    const qs = Main.panel.statusArea.quickSettings;
    const layer = ext._primaryPanelController._buttonPaddingController._highlightLayer;
    const entry = layer._entries.get(qs);
    const previewMenu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.editor._taskbarButton);
    const targets = {
        panel: [qs, [entry?.highlightLayer, entry?.elementLayer]],
        tray: [ext._trayOverflowController._stashed.get("appindicator-glass-test")?.cell],
        start: [[...state.menu._itemStyles._items.values()].find(item => item.button.mapped)?.button],
        preview: [previewMenu?.isOpen ? state.find(previewMenu.box, actor =>
            actor.has_style_class_name?.("simple-taskbar-preview-item")) : null],
        altTab: [state.popup?._switcherList.cards[0]],
    };
    targets.tray[1] = [targets.tray[0]];
    targets.start[1] = [[...state.menu._itemStyles._items.values()].find(item => item.button === targets.start[0])?.surface];
    targets.preview[1] = [targets.preview[0]];
    targets.altTab[1] = [targets.altTab[0]];
    const strength = name => {
        const effects = (targets[name][1] ?? []).map(actor => actor?.get_effect("simple-taskbar-glass-material"))
            .filter(Boolean);
        return effects.length ? Math.max(...effects.map(effect => effect.strength)) : null;
    };
    // Nothing of the material paints over content: a layer with children
    // has the rim drawn before a content actor inside it, the bent copy
    // always paints before the layer.
    const rimBelowContent = name => (targets[name][1] ?? []).every(actor => {
        const effect = actor?.get_effect("simple-taskbar-glass-material");
        if (!effect)
            return true;
        if (actor.get_n_children() === 0)
            return effect.rimOwner === actor;
        // An element in a closed popup does not paint: its content
        // carries the rim instead.
        const owner = actor.mapped ? effect.rimOwner
            : [effect.content, ...actor.get_children()].find(child => child?.visible);
        return Boolean(owner) && owner !== actor && actor.contains(owner) &&
            Boolean(owner.get_effect("simple-taskbar-glass-rim"));
    });
    const hover = value => [...state.names, ...state.without].forEach(name => targets[name][0]?.set_hover(value));
    const names = state.names;
    // The places that draw no effect.
    const stray = () => state.without.filter(name => (targets[name][1] ?? [])
        .some(actor => actor?.get_effect("simple-taskbar-glass-material")));'
glass_phases() {
check "$glass_targets
    if (state.error || names.some(name => !targets[name][0]))
        return JSON.stringify([state.error, names.filter(name => !targets[name][0]), Boolean(state.editor),
            Main.overview.visible, Boolean(previewMenu), previewMenu?.isOpen, state.menu.isOpen]);
    hover(true);
    return true;"
sleep 0.6
check "$glass_targets
    const result = Object.fromEntries(names.map(name => [name, strength(name)]));
    const below = names.filter(rimBelowContent);
    const drawn = stray();
    hover(false);
    return (names.every(name => result[name] === 1) && below.length === names.length && !drawn.length) ||
        JSON.stringify([result, below, drawn]);"
sleep 0.6
check "$glass_targets
    const result = Object.fromEntries(names.map(name => [name, strength(name)]));
    global.surfaceEffect(ext._settings, null);
    // Unhovered, the Normal state has no effect: faded out and taken away.
    return names.every(name => result[name] === null) || JSON.stringify(result);"
sleep 0.4
# With None the app buttons, the Start button and the other panel buttons
# keep their layers, and no Classic layer is left.
check "$glass_targets
    const start = ext._core.startButtonController;
    const layers = [state.editor._taskbarHighlightHost, start._highlightHost, entry.item]
        .flatMap(host => host.get_children());
    const result = [state.editor._taskbarHighlight.visible, start._hover.visible, entry.highlightLayer.visible,
        layers.some(layer => [\"simple-taskbar-classic-hover\", \"simple-taskbar-classic-focus\",
            \"simple-taskbar-start-classic-hover\"].some(name => layer.has_style_class_name?.(name)))];
    return JSON.stringify(result) === JSON.stringify([true, true, true, false]) || JSON.stringify(result);"
# None draws the other elements without the material.
check "$glass_targets
    hover(true);
    const result = Object.fromEntries(names.map(name => [name, strength(name)]));
    global.surfaceEffect(ext._settings, null);
    return names.every(name => result[name] === null) || JSON.stringify(result);"
sleep 0.4
check "$glass_targets
    const result = Object.fromEntries(names.map(name => [name, strength(name)]));
    global.surfaceEffect(ext._settings, \"liquid-glass\");
    return names.every(name => result[name] === null) || JSON.stringify(result);"
sleep 0.6
}
glass_phases
# The editor button draws the material of its Hover state too.
check 'global.testGlassAll.editor.set_hover(true);
    return true;'
sleep 0.4
# The refraction width sets the band of every material of the bar: 28 by
# default, which is the band of before (0.4 of the smaller side, 5 to 28).
# Wider values keep widening the band of small shapes, past half the side
# (a dome lens) up to 96.
check "$glass_targets
    const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
        .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
    const bands = effects.map(effect => [effect.options.refractionWidth, effect._metrics(1000).band,
        effect._metrics(20).band, effect._metrics(5).band]);
    global.surfaceEffect(ext._settings, \"liquid-glass\", undefined, {refractionWidth: 6});
    return (effects.length === names.length + 1 &&
        bands.every(band => band.join() === [28, 28, 8, 5].join())) || JSON.stringify(bands);"
sleep 0.4
check "$glass_targets
    const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
        .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
    const bands = effects.map(effect => [effect.options.refractionWidth, effect._metrics(1000).band, effect._metrics(5).band]);
    global.surfaceEffect(ext._settings, \"liquid-glass\");
    const effect = effects[0];
    const saved = effect.options;
    const button = [4, 20, 28, 35, 48, 64, 96].map(width => {
        effect.options = {...saved, refractionWidth: width};
        return Math.round(effect._metrics(48).band * 10) / 10;
    });
    effect.options = saved;
    const rising = button.every((band, i) => i === 0 || band > button[i - 1]);
    return (effects.length === names.length + 1 && rising && button[0] === 4 && button[2] === 19.2 &&
        button[6] === 65.8 && bands.every(band => band.join() === [6, 6, 5].join())) ||
        JSON.stringify({bands, button});"
sleep 0.4
# The chromatic aberration reaches every material of the bar: 50 % by
# default.
check "$glass_targets
    const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
        .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
    const values = effects.map(effect => effect.options.chromaticAberration);
    global.surfaceEffect(ext._settings, \"liquid-glass\", undefined, {chromaticAberration: 0});
    return (effects.length === names.length + 1 && values.every(value => value === 50)) || JSON.stringify(values);"
sleep 0.4
check "$glass_targets
    const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
        .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
    const values = effects.map(effect => [effect.options.chromaticAberration, effect._metrics(48).dispersion, effect._metrics(48).fringe]);
    global.surfaceEffect(ext._settings, \"liquid-glass\");
    state.editor.set_hover(false);
    return (effects.length === names.length + 1 && values.every(value => value.join() === [0, 0, 0].join())) ||
        JSON.stringify(values);"
sleep 0.4
# A copy that draws a layer in its place (the hover zoom of an app button)
# takes the new width of the layer at once, not at its next move.
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testGlassMirror = {};
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        const layer = new St.Widget();
        const copy = new St.Widget();
        const definition = effects.highlightEffect("liquid-glass");
        module.syncHighlightEffect(layer, {definition, options: {refractionWidth: 28}}, {blurRadius: 4});
        module.mirrorHighlightEffect(layer, copy);
        module.syncHighlightEffect(layer, {definition, options: {refractionWidth: 60, chromaticAberration: 20}},
            {blurRadius: 8});
        const effect = copy.get_effect("simple-taskbar-glass-material");
        state.result = [effect?.options.refractionWidth, effect?._blurRadius, effect?.options.chromaticAberration];
        module.syncHighlightEffect(copy, null);
        module.syncHighlightEffect(layer, null);
        layer.destroy();
        copy.destroy();
    }).catch(error => {
        state.result = String(error);
    });
    return true;'
sleep 0.3
check 'const result = JSON.stringify(global.testGlassMirror.result);
    delete global.testGlassMirror;
    return result === "[60,8,20]" || result;'
# A window preview menu closes the Start menu, so it is checked on its own.
check 'const state = global.testGlassAll;
    state.menu.close(false);
    state.names = ["preview"];
    state.without = [];
    return true;'
sleep 0.5
check 'const state = global.testGlassAll;
    Main.overview.hide();
    ext._core.windowPreviews.show(state.editor);
    return true;'
sleep 1
glass_phases
# The rim leaves every pixel of the close button, which overlaps the edge of
# the hovered card, as the card draws it without the rim. (The material
# under the card shows through the translucent button, as glass does.)
check "$glass_targets
    hover(true);
    return true;"
sleep 0.8
close_box=$(shell_eval "(() => {
    const ext = Main.extensionManager.lookup('$UUID').stateObj;
    $glass_targets
    // The enhanced button sits in a layer of its own over the previews.
    const close = state.find(previewMenu.actor, actor => actor.mapped &&
        (actor.has_style_class_name?.('simple-taskbar-preview-close') ||
            actor.has_style_class_name?.('simple-taskbar-preview-close-enhanced')));
    if (!close || strength('preview') !== 1 || !rimBelowContent('preview'))
        return 'none';
    const [x, y] = close.get_transformed_position();
    const [width, height] = close.get_transformed_size();
    return [x, y, width, height].map(Math.round).join(' ');
})()")
[[ $close_box =~ ^\(true,\ \'\"([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+)\"\'\)$ ]] || { echo "No close button: $close_box" >&2; exit 1; }
close_box=${BASH_REMATCH[1]}
screenshot glass-close-rim >/dev/null
check "$glass_targets
    const effect = targets.preview[1][0].get_effect(\"simple-taskbar-glass-material\");
    effect.rimOwner.remove_effect_by_name(\"simple-taskbar-glass-rim\");
    targets.preview[0].queue_redraw();
    return true;"
sleep 0.5
check "$glass_targets
    return targets.preview[1][0].get_effect(\"simple-taskbar-glass-material\").rimOwner === null;"
screenshot glass-close-no-rim >/dev/null
python3 -I - "$OUT_DIR/glass-close-rim.png" "$OUT_DIR/glass-close-no-rim.png" $close_box <<'PY' || exit 1
import sys
from PIL import Image
rim, plain = (Image.open(path).convert('RGB') for path in sys.argv[1:3])
x, y, width, height = map(int, sys.argv[3:])
changed = [(px, py) for px in range(x, x + width) for py in range(y, y + height)
           if max(abs(a - b) for a, b in zip(rim.getpixel((px, py)), plain.getpixel((px, py)))) > 2]
if changed:
    sys.exit(f'The Glass rim changed {len(changed)} close button pixels, first {changed[:5]}')
PY
# None and Glass again give the card its rim back.
check "$glass_targets
    hover(false);
    global.surfaceEffect(ext._settings, null);
    return true;"
sleep 0.4
check "$glass_targets
    global.surfaceEffect(ext._settings, \"liquid-glass\");
    return true;"
sleep 0.4
check 'const state = global.testGlassAll;
    ext._core.windowPreviews.hide();
    state.menu.open();
    state.names = ["panel", "altTab"];
    state.without = ["tray", "start"];
    return true;'
sleep 1
glass_count='const materials = [];
    const walk = actor => {
        if (actor.get_effect?.("simple-taskbar-glass-material"))
            materials.push(actor);
        actor.get_children().forEach(walk);
    };
    walk(global.stage);'
check "$glass_targets
    hover(true);
    return true;"
sleep 0.6
check "$glass_targets
    $glass_count
    const result = Object.fromEntries(names.map(name => [name, strength(name)]));
    return (names.every(name => result[name] === 1) && materials.length >= names.length) ||
        JSON.stringify([result, materials.length]);"
# Alt-Tab and the Start menu keep the popup open over the disable: the
# extension takes every material away.
toggle DisableExtension 2
check "$glass_count
    return materials.length === 0 || materials.length;"
toggle EnableExtension 1
check 'const state = global.testGlassAll;
    for (const cleanup of [() => state.popup?.destroy(), () => state.indicator.destroy()]) {
        try {
            cleanup();
        } catch {}
    }
    delete global.testGlassAll;
    for (const key of ["tray-overflow-enabled", "style-library", "style-assignments"])
        ext._settings.reset(key);
    return true;'
sleep 0.5
# In dock mode the elements keep the effect of their own styles: an Alt-Tab
# card draws the Glass of its Hover style, and None takes it away.
check 'global.surfaceEffect(ext._settings, "liquid-glass", ["altTab-cards-hover"]);
    ext._settings.set_boolean("dock-mode", true);
    return true;'
sleep 2
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testGlassDock = {};
    import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri()).then(module => {
        const grid = ext._gridAltTabController;
        const monitor = Main.layoutManager.primaryMonitor;
        state.popup = new module.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
            {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
        state.popup._switcherList.cards[0].set_hover(true);
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.6
check 'const state = global.testGlassDock;
    const card = state.popup?._switcherList.cards[0];
    const dock = card?.get_effect("simple-taskbar-glass-material")?.strength;
    global.surfaceEffect(ext._settings, null);
    return dock === 1 || JSON.stringify([state.error, dock]);'
sleep 0.6
check 'const state = global.testGlassDock;
    const card = state.popup._switcherList.cards[0];
    const none = card.get_effect("simple-taskbar-glass-material");
    state.popup.destroy();
    delete global.testGlassDock;
    for (const key of ["dock-mode", "style-library", "style-assignments"])
        ext._settings.reset(key);
    return none === null || none.strength;'
sleep 2

# Chromatic aberration splits the colours of the rim also over an even
# backdrop, where splitting the copy of the backdrop shows nothing: at the
# default the red and blue of the rim part, at 0 the rim stays white.
echo "Check that Glass chromatic aberration splits the rim colours over an even backdrop"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testGlassChroma = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #303030;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("liquid-glass");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testGlassChroma;
    const effect = state.layer.get_effect("simple-taskbar-glass-material");
    return (!state.error && effect?.strength === 1 && effect.options.chromaticAberration === 50) ||
        JSON.stringify([state.error, effect?.options.chromaticAberration]);'
screenshot glass-chroma-default >/dev/null
check 'const state = global.testGlassChroma;
    state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {chromaticAberration: 0}},
        {active: true});
    return true;'
sleep 0.4
screenshot glass-chroma-none >/dev/null
check 'const state = global.testGlassChroma;
    state.module.syncHighlightEffect(state.layer, null);
    state.backdrop.destroy();
    delete global.testGlassChroma;
    return true;'
# The layer is at 140,126, 120 by 48: the top and bottom edges of its middle.
python3 -I - "$OUT_DIR/glass-chroma-default.png" "$OUT_DIR/glass-chroma-none.png" <<'PY' || exit 1
import sys
from PIL import Image
def split(path):
    image = Image.open(path).convert('RGB')
    rows = [*range(124, 136), *range(164, 176)]
    return max(abs(image.getpixel((x, y))[0] - image.getpixel((x, y))[2]) for x in range(170, 230) for y in rows)
default, none = map(split, sys.argv[1:3])
print(f'Rim red and blue apart by {default} at the default, {none} at 0')
if default < 60 or none > 4:
    sys.exit(f'Chromatic aberration split the rim by {default} at the default and {none} at 0')
PY

# A flat, opaque surface makes the inner bevel and its reversal measurable.
echo "Check that Emboss reverses its inner lighting for the pressed look"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testEmboss = {};
    state.layer = new St.Widget({x: 140, y: 126, width: 120, height: 48,
        style: "background-color: #606060; border-radius: 12px;"});
    Main.layoutManager.uiGroup.add_child(state.layer);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects]) => {
        const definition = effects.highlightEffect("emboss");
        state.show = inset => paint.syncHighlightEffect(state.layer,
            definition ? {definition, options: {inset}} : null, {active: true});
        state.show(false);
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.4
check 'return Boolean(global.testEmboss.show) || global.testEmboss.error;'
screenshot emboss-raised >/dev/null
check 'global.testEmboss.show(true); return true;'
screenshot emboss-inset >/dev/null
check 'global.testEmboss.layer.destroy(); delete global.testEmboss; return true;'
python3 -I - "$OUT_DIR/emboss-raised.png" "$OUT_DIR/emboss-inset.png" <<'PY' || exit 1
import sys
from PIL import Image

def samples(path):
    with Image.open(path) as image:
        image = image.convert('RGB')
        return [image.getpixel(point)[0] for point in
                [(200, 128), (142, 150), (200, 150), (257, 150), (200, 171)]]

raised, inset = map(samples, sys.argv[1:])
top, left, center, right, bottom = raised
if min(top, left) - center < 10 or center - max(right, bottom) < 10:
    sys.exit(f'Emboss raised bevel top/left/center/right/bottom: {raised}')
top, left, center, right, bottom = inset
if center - max(top, left) < 10 or min(right, bottom) - center < 10:
    sys.exit(f'Emboss inset bevel top/left/center/right/bottom: {inset}')
print(f'PASS Emboss inner bevel reverses: raised {raised}, inset {inset}')
PY

# A redraw of a part of the area the Glass backdrop copies (here a small
# actor in its margin above the layer) leaves the rest of the framebuffer
# from the frame before, so it is followed by one redraw of all of it, and
# then the stage stays still: the frame of that repair is not repaired again.
echo "Check that a partial redraw over the Glass backdrop is repaired once"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testGlassRepair = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #303030;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.spot = new St.Widget({x: 110, y: 32, width: 10, height: 8, style: "background-color: #505050;"});
    state.backdrop.add_child(state.layer);
    state.backdrop.add_child(state.spot);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        module.syncHighlightEffect(state.layer, {definition: effects.highlightEffect("liquid-glass")}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 1
check 'const state = global.testGlassRepair;
    const effect = state.layer.get_effect("simple-taskbar-glass-material");
    if (state.error || effect?.strength !== 1 || effect._metrics(48).margin < 20)
        return JSON.stringify([state.error, effect?.strength, effect?._metrics(48)]);
    state.effect = effect;
    state.repairs = effect.repairs;
    state.paints = effect.paints;
    state.frames = 0;
    state.paintId = global.stage.connect("after-paint", () => state.frames++);
    state.spot.set_style("background-color: #707070;");
    return true;'
sleep 1
check 'const state = global.testGlassRepair;
    const result = [state.effect.repairs - state.repairs, state.effect.paints - state.paints, state.frames];
    state.frames = 0;
    return (result[0] === 1 && result[1] >= 2 && result[2] <= 4) || JSON.stringify(result);'
sleep 1
check 'const state = global.testGlassRepair;
    global.stage.disconnect(state.paintId);
    const frames = state.frames;
    state.module.syncHighlightEffect(state.layer, null);
    state.backdrop.destroy();
    delete global.testGlassRepair;
    return frames === 0 || frames;'

# Acrylic lays a fine grain over the blurred backdrop that shows also over
# an even one, and stays the same from frame to frame (no shimmer): at the
# default the inside of the shape varies, after a repaint every pixel is
# the same, and at Grain 0 it is even. Luminosity draws the colour of a
# dark blue backdrop toward grey and keeps its brightness.
echo "Check that Acrylic grain shows over an even backdrop and stays the same between frames"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testAcrylicGrain = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #183060;"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("acrylic");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testAcrylicGrain;
    const effect = state.layer.get_effect("simple-taskbar-acrylic-material");
    return (!state.error && effect?.strength === 1 && effect.options.grain === 30) ||
        JSON.stringify([state.error, effect?.options.grain]);'
screenshot acrylic-grain-first >/dev/null
check 'const state = global.testAcrylicGrain;
    state.paints = state.layer.get_effect("simple-taskbar-acrylic-material").paints;
    state.layer.queue_redraw();
    return true;'
sleep 0.4
check 'const state = global.testAcrylicGrain;
    const paints = state.layer.get_effect("simple-taskbar-acrylic-material").paints;
    return paints > state.paints || `No repaint: ${paints}`;'
screenshot acrylic-grain-second >/dev/null
check 'const state = global.testAcrylicGrain;
    state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {grain: 0}},
        {active: true});
    return true;'
sleep 0.4
screenshot acrylic-grain-none >/dev/null
check 'const state = global.testAcrylicGrain;
    state.module.syncHighlightEffect(state.layer, null);
    state.backdrop.destroy();
    delete global.testAcrylicGrain;
    return true;'
# The layer is at 140,126, 120 by 48: its inside, clear of the corners.
python3 -I - "$OUT_DIR"/acrylic-grain-{first,second,none}.png <<'PY' || exit 1
import statistics, sys
from PIL import Image
def pixels(path):
    image = Image.open(path).convert('RGB')
    return [image.getpixel((x, y)) for x in range(156, 244) for y in range(132, 168)]
first, second, none = map(pixels, sys.argv[1:4])
spread = lambda values: statistics.pstdev(sum(pixel) / 3 for pixel in values)
default, flat = spread(first), spread(none)
changed = sum(a != b for a, b in zip(first, second))
print(f'Grain spread {default:.2f} at the default, {flat:.2f} at 0; {changed} pixels changed between frames')
if default < 1.5 or flat > 0.3 or changed:
    sys.exit(f'Acrylic grain spread {default:.2f} at the default and {flat:.2f} at 0, {changed} pixels changed')
# The backdrop #183060: brightness 46.4, blue 72 over red.
luma = lambda pixel: 0.2126 * pixel[0] + 0.7152 * pixel[1] + 0.0722 * pixel[2]
brightness = statistics.fmean(map(luma, none))
tint = statistics.fmean(pixel[2] - pixel[0] for pixel in none)
print(f'Luminosity keeps brightness {brightness:.1f} of 46.4, blue over red {tint:.1f} of 72')
if abs(brightness - 46.4) > 2 or not 10 < tint < 50:
    sys.exit(f'Acrylic luminosity drew brightness {brightness:.1f} and blue over red {tint:.1f}')
PY

# The base gives an effect that asks for them the pointer, a clock and the
# desktop background (a synthetic effect here, as no registered effect asks
# for them yet): the pointer in layer pixels, redrawn on each move and
# followed near the layer at rest within its reach; a clock that runs only
# while the effect shows; and the wallpaper, not what covers it, below the
# layer.
echo "Check the pointer, clock and wallpaper a Hover and Focus Effect can ask for"
check 'const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testEffectSources = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    const background = state.backgroundSettings = new Gio.Settings({schema_id: "org.gnome.desktop.background"});
    state.background = ["picture-uri", "picture-uri-dark", "primary-color", "color-shading-type", "picture-options"]
        .map(key => [key, background.get_value(key)]);
    background.set_string("picture-uri", "");
    background.set_string("picture-uri-dark", "");
    background.set_string("primary-color", "#336699");
    background.set_string("color-shading-type", "solid");
    background.set_string("picture-options", "none");
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(600, 360);
    state.cover = new St.Widget({x: 0, y: 0, width: 640, height: 400, style: "background-color: rgb(255,0,0);"});
    state.layer = new St.Widget({x: 200, y: 150, width: 160, height: 80});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffectSources.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, sources]) => {
        state.paint = paint;
        state.sources = sources;
        // White within 6 px of the pointer, the wallpaper elsewhere.
        state.definition = {id: "test-sources", name: "test-sources", title: "", options: [],
            needs: {pointer: {reach: 40}, clock: true, wallpaper: true},
            material: `
                vec2 point = cogl_tex_coord0_in.st * effect_size;
                float spot = 1.0 - step(6.0, length(point - effect_pointer));
                vec3 color = mix(effect_wallpaper(point), vec3(1.0), spot);
                cogl_color_out = vec4(color * effect_opacity, effect_opacity);`};
        paint.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
        state.effect = paint.highlightEffectOn(state.layer);
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testEffectSources;
    state.move(240, 190);
    return (!state.error && state.effect?.clockRunning && state.sources.pointerFollowed() &&
        state.sources.wallpaperCount() === 1) || JSON.stringify([state.error, state.effect?.clockRunning]);'
sleep 0.5
screenshot effect-sources-left >/dev/null
check 'const state = global.testEffectSources;
    state.move(320, 190);
    state.paints = state.effect.paints;
    return true;'
sleep 0.5
screenshot effect-sources-right >/dev/null
# The clock redraws the effect each frame while it shows, and stops when the
# layer hides or the effect leaves.
check 'const state = global.testEffectSources;
    const paints = state.effect.paints - state.paints;
    state.layer.hide();
    return (paints > 5 && !state.effect.clockRunning) || JSON.stringify([paints, state.effect.clockRunning]);'
check 'const state = global.testEffectSources;
    state.layer.show();
    const running = state.effect.clockRunning;
    state.move(600, 360);
    state.paint.syncHighlightEffect(state.layer, {definition: state.definition}, {active: false});
    return (running && !state.effect.clockRunning && state.effect.strength === 0) ||
        JSON.stringify([running, state.effect.clockRunning]);'
sleep 0.3
# At rest it paints only while the pointer is within its reach.
check 'const state = global.testEffectSources;
    const far = [state.effect.near, state.effect.clockRunning];
    state.paints = state.effect.paints;
    state.move(180, 190);
    return JSON.stringify(far) === "[false,false]" || JSON.stringify(far);'
sleep 0.3
check 'const state = global.testEffectSources;
    const near = [state.effect.near, state.effect.paints > state.paints];
    state.move(600, 360);
    return JSON.stringify(near) === "[true,true]" || JSON.stringify(near);'
sleep 0.3
check 'const state = global.testEffectSources;
    const near = state.effect.near;
    state.paint.syncHighlightEffect(state.layer, null);
    const left = [near, state.paint.highlightEffectOn(state.layer), state.sources.pointerFollowed(),
        state.sources.wallpaperCount()];
    state.cover.destroy();
    for (const [key, value] of state.background)
        state.backgroundSettings.set_value(key, value);
    new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
        .set_boolean("enable-hot-corners", state.hotCorners);
    delete global.testEffectSources;
    return JSON.stringify(left) === "[false,null,false,0]" || JSON.stringify(left);'
# The layer is at 200,150 on a red cover: a white spot where the pointer
# was (left of the pointer, clear of the cursor), the wallpaper (#336699)
# elsewhere in it, red outside.
python3 -I - "$OUT_DIR/effect-sources-left.png" "$OUT_DIR/effect-sources-right.png" <<'PY' || exit 1
import sys
from PIL import Image
left, right = (Image.open(path).convert('RGB') for path in sys.argv[1:3])
def near(pixel, color, tolerance=6):
    return max(abs(a - b) for a, b in zip(pixel, color)) <= tolerance
white, wallpaper, red = (255, 255, 255), (51, 102, 153), (255, 0, 0)
checks = [
    near(left.getpixel((237, 190)), white), near(left.getpixel((317, 190)), wallpaper),
    near(right.getpixel((317, 190)), white), near(right.getpixel((237, 190)), wallpaper),
    near(left.getpixel((210, 220)), wallpaper), near(left.getpixel((150, 120)), red),
]
if not all(checks):
    sys.exit(f'The pointer and wallpaper effect drew {checks}: {[left.getpixel(p) for p in ((237, 190), (317, 190), (210, 220), (150, 120))]}')
PY

# Reveal light follows the pointer: the brightest point of a shown
# highlight is next to the pointer wherever it moves, a highlight at rest
# within reach lights its edge while one out of reach draws nothing, and
# nothing redraws while the pointer stands still.
echo "Check that Reveal light follows the pointer and lights neighbours within reach"
check 'const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testReveal = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(700, 360);
    state.cover = new St.Widget({x: 0, y: 0, width: 800, height: 300, style: "background-color: rgb(40,40,40);"});
    state.layers = [[100, 200], [310, 120], [600, 120]].map(([x, width]) => {
        const layer = new St.Widget({x, y: 100, width, height: 60, style: "border-radius: 12px;"});
        state.cover.add_child(layer);
        return layer;
    });
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects]) => {
        state.paint = paint;
        state.definition = effects.highlightEffect("reveal");
        state.layers.forEach((layer, index) =>
            paint.syncHighlightEffect(layer, {definition: state.definition}, {active: index === 0}));
        state.effects = state.layers.map(layer => paint.highlightEffectOn(layer));
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testReveal;
    state.move(120, 130);
    return (!state.error && state.effects[0].strength === 1) || JSON.stringify([state.error]);'
sleep 0.5
screenshot reveal-left >/dev/null
check 'const state = global.testReveal;
    state.move(280, 130);
    return true;'
sleep 0.5
screenshot reveal-right >/dev/null
# The pointer stands still: nothing redraws (a screenshot paints the stage).
check 'const state = global.testReveal;
    state.paints = state.effects.map(effect => effect.paints);
    const near = state.effects.map(effect => effect.near);
    return JSON.stringify(near) === "[true,true,false]" || JSON.stringify(near);'
sleep 1
check 'const state = global.testReveal;
    const paints = state.effects.map((effect, index) => effect.paints - state.paints[index]);
    state.layers.forEach(layer => state.paint.syncHighlightEffect(layer, null));
    state.cover.destroy();
    state.move(700, 360);
    new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
        .set_boolean("enable-hot-corners", state.hotCorners);
    delete global.testReveal;
    return JSON.stringify(paints) === "[0,0,0]" || JSON.stringify(paints);'
# The shown layer is at 100,100, 200 by 60; at rest one 10 px to its right
# (within reach of the pointer at 280,130) and one at 600 (out of reach),
# on rgb(40,40,40). The cursor sprite below and right of the pointer is
# left out.
python3 -I - "$OUT_DIR/reveal-left.png" "$OUT_DIR/reveal-right.png" <<'PY' || exit 1
import sys
from PIL import Image
left, right = (Image.open(path).convert('L') for path in sys.argv[1:3])
def brightest(image, pointer):
    px, py = pointer
    return max(((image.getpixel((x, y)), x, y) for x in range(100, 300) for y in range(100, 160)
                if not (px - 2 <= x <= px + 32 and py - 2 <= y <= py + 40)))
def edge(image, x0, width):
    ring = [(x, y) for x in range(x0, x0 + width) for y in (100, 101, 158, 159)] + \
        [(x, y) for y in range(100, 160) for x in (x0, x0 + 1, x0 + width - 2, x0 + width - 1)]
    return max(image.getpixel(point) for point in ring)
spots = [brightest(left, (120, 130)), brightest(right, (280, 130))]
near, far = edge(right, 310, 120), edge(right, 600, 120)
print(f'Brightest {spots}, edge within reach {near}, out of reach {far}')
problems = [f'brightest {spot} not at the pointer {pointer}' for spot, pointer in zip(spots, ((120, 130), (280, 130)))
            if spot[0] < 70 or abs(spot[1] - pointer[0]) > 24 or abs(spot[2] - pointer[1]) > 32]
if near < 55 or far > 42:
    problems.append(f'edge within reach {near}, out of reach {far}')
if problems:
    sys.exit('Reveal light: ' + '; '.join(problems))
PY

# The other panel buttons hide their highlight at rest, so a neighbour of
# the pointer could not light its edge. An effect with a pointer reach
# (Reveal light) keeps it shown at rest: the edge of the Quick Settings
# button lights up with the pointer beside it, while None and Glass still
# hide the button at rest.
echo "Check that Reveal light lights the edge of a panel button beside the pointer"
check 'const {Clutter, Gio, GLib} = imports.gi;
    const state = global.testRevealPanel = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const qs = Main.panel.statusArea.quickSettings;
    state.entry = ext._primaryPanelController._buttonPaddingController._highlightLayer._entries.get(qs);
    const [x, y] = qs.get_transformed_position();
    const [width, height] = qs.get_transformed_size();
    state.point = [x - 10, y + height / 2];
    state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...state.point);
    state.shown = {};
    return Boolean(state.entry);'
# The effect is on the Hover state only: the button at rest draws none of
# its own (surfaceEffectPlaces.js:stateSurfaceEffect).
for effect in none liquid-glass reveal; do
    check 'const state = global.testRevealPanel;
        const effect = "'"$effect"'";
        global.surfaceEffect(ext._settings, effect === "none" ? null : effect,
            ["otherButtons-buttons-hover"]);
        return true;'
    sleep 0.6
    # The base sees the pointer near only once it moves.
    check 'const state = global.testRevealPanel;
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.point[0], state.point[1] + 1);
        state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), ...state.point);
        return true;'
    sleep 0.6
    check 'const state = global.testRevealPanel;
        state.shown["'"$effect"'"] = [state.entry.item.visible, Boolean(state.entry.button.hover),
            state.entry.highlightLayer.get_effect("simple-taskbar-reveal-material")?.near ?? null];
        // The glass layer of the button, which may sit inside its box.
        const [x, y] = state.entry.highlightLayer.get_transformed_position();
        const [width, height] = state.entry.highlightLayer.get_transformed_size();
        state.rect = state.entry.item.visible ? [x, y, width, height].map(Math.round).join(" ") : state.rect;
        return true;'
    screenshot "reveal-panel-$effect" >/dev/null
done
shell_eval '(() => {
    const {entry} = global.testRevealPanel;
    const effect = entry.highlightLayer.get_effect("simple-taskbar-reveal-material");
    return JSON.stringify({opacity: [entry.item.opacity, entry.highlightLayer.opacity], mapped: entry.highlightLayer.mapped,
        paints: effect?.paints, strength: effect?.strength, near: effect?.near, rect: global.testRevealPanel.rect});
})()'
panel_rect=$(shell_eval 'global.testRevealPanel.rect')
[[ $panel_rect =~ ([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+) ]] || { echo "No Quick Settings button: $panel_rect" >&2; exit 1; }
panel_rect=${BASH_REMATCH[1]}
check 'const state = global.testRevealPanel;
    const shown = JSON.stringify(state.shown);
    ext._settings.reset("style-library");
    ext._settings.reset("style-assignments");
    state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 600, 360);
    new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
        .set_boolean("enable-hot-corners", state.hotCorners);
    delete global.testRevealPanel;
    return shown === JSON.stringify({none: [false, false, null], "liquid-glass": [false, false, null],
        reveal: [true, false, true]}) || shown;'
python3 -I - "$OUT_DIR"/reveal-panel-{none,reveal}.png $panel_rect <<'PY' || exit 1
import sys
from PIL import Image, ImageChops
none, reveal = (Image.open(path).convert('RGB') for path in sys.argv[1:3])
x, y, width, height = map(int, sys.argv[3:])
box = (x, y, x + width, y + height)
difference = ImageChops.difference(none.crop(box), reveal.crop(box))
lit = max(high for _, high in difference.getextrema())
print(f'Reveal light lights the edge of Quick Settings at rest by {lit} in {difference.getbbox()} of {box}')
if lit < 24:
    sys.exit(f'Reveal light lit the edge of Quick Settings at rest by {lit} in {box}')
PY

# Iridescent lays a rainbow over the highlight whose hues follow the
# pointer: the shown highlight holds several distinct hues, the hue of a
# fixed pixel changes when the pointer moves across it, and nothing
# redraws while the pointer stands still.
echo "Check that Iridescent shifts its rainbow hues with the pointer"
check 'const {Clutter, Gio, GLib, St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testIridescent = {};
    const interfaceSettings = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    state.hotCorners = interfaceSettings.get_boolean("enable-hot-corners");
    interfaceSettings.set_boolean("enable-hot-corners", false);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.move = (x, y) => state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    state.move(700, 360);
    state.cover = new St.Widget({x: 0, y: 0, width: 800, height: 300, style: "background-color: rgb(40,40,40);"});
    state.layer = new St.Widget({x: 100, y: 100, width: 240, height: 60, style: "border-radius: 12px;"});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects]) => {
        state.paint = paint;
        const definition = effects.highlightEffect("iridescent");
        paint.syncHighlightEffect(state.layer,
            {definition, options: {...effects.effectDefaults(definition), strength: 100}}, {active: true});
        state.effect = paint.highlightEffectOn(state.layer);
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testIridescent;
    state.move(120, 130);
    return (!state.error && state.effect.strength === 1 && state.effect.options.strength === 100) ||
        JSON.stringify([state.error, state.effect?.strength]);'
sleep 0.5
screenshot iridescent-left >/dev/null
check 'const state = global.testIridescent;
    state.move(320, 130);
    return true;'
sleep 0.5
screenshot iridescent-right >/dev/null
# The pointer stands still: nothing redraws (a screenshot paints the stage).
check 'const state = global.testIridescent;
    state.paints = state.effect.paints;
    return true;'
sleep 1
check 'const state = global.testIridescent;
    const paints = state.effect.paints - state.paints;
    state.paint.syncHighlightEffect(state.layer, null);
    state.cover.destroy();
    state.move(700, 360);
    new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
        .set_boolean("enable-hot-corners", state.hotCorners);
    delete global.testIridescent;
    return paints === 0 || String(paints);'
# The layer is at 100,100, 240 by 60, on rgb(40,40,40). The cursor sprite
# below and right of each pointer (120,130 and 320,130) is left out; the
# fixed pixels are above it, in the middle of the top half.
python3 -I - "$OUT_DIR/iridescent-left.png" "$OUT_DIR/iridescent-right.png" <<'PY' || exit 1
import colorsys, sys
from PIL import Image
left, right = (Image.open(path).convert('RGB') for path in sys.argv[1:3])
def hsv(pixel):
    return colorsys.rgb_to_hsv(*(channel / 255 for channel in pixel))
def cursor(x, y):
    return any(px - 2 <= x <= px + 32 and py - 2 <= y <= py + 40 for px, py in ((120, 130), (320, 130)))
inside = [(x, y) for x in range(106, 334) for y in range(106, 154) if not cursor(x, y)]
buckets = {}
for point in inside:
    h, s, v = hsv(left.getpixel(point))
    if s > 0.15:
        buckets[int(h * 6) % 6] = buckets.get(int(h * 6) % 6, 0) + 1
hues = sorted(bucket for bucket, count in buckets.items() if count >= 40)
def turn(a, b):
    d = abs(a - b) % 1
    return min(d, 1 - d) * 360
fixed = [(x, 112) for x in range(200, 241, 10)]
shifts = [turn(hsv(left.getpixel(point))[0], hsv(right.getpixel(point))[0]) for point in fixed]
print(f'Iridescent hues {hues} ({buckets}), fixed pixels turn by {[round(s) for s in shifts]} degrees')
if len(hues) < 3 or min(shifts) < 30:
    sys.exit(f'Iridescent showed hues {hues} and turned the fixed pixels by {shifts}')
PY

# Every registered surface effect (highlightEffects/index.js; a new one
# needs no change here): it can be chosen, it paints under the highlight of
# each element that draws one while hovered (and not under the tray and
# Start menu items) (with its rim, if any, before
# the content), it fades and stops its clock when it leaves, and choosing
# None again takes it away and draws the hovered app button as before.
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testEffects = {};
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js",
        "src/windowSwitching/gridAltTabPopup.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([paint, effects, altTab]) => {
        state.paint = paint;
        state.effects = effects;
        state.altTab = altTab;
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.3
effect_ids=$(shell_eval '(() => {
    const state = global.testEffects;
    return state.error ?? state.effects.HIGHLIGHT_EFFECTS.map(effect => effect.id).join(" ");
})()')
[[ $effect_ids =~ ^\(true,\ \'\"([a-z0-9\ -]+)\"\'\)$ ]] || { echo "No effects: $effect_ids" >&2; exit 1; }
effect_ids=${BASH_REMATCH[1]}
check 'const state = global.testEffects;
    state.find = (actor, test) => test(actor) ? actor :
        actor.get_children().map(child => state.find(child, test)).find(Boolean) ?? null;
    state.editor = ext._core.taskbarController.getOrderedApplicationItems()
        .find(actor => actor.mapped && actor._taskbarApp?.get_id() === "org.gnome.TextEditor.desktop");
    state.editor.set_hover(true);
    const [x, y] = state.editor.get_transformed_position();
    const [width, height] = state.editor.get_transformed_size();
    state.rect = [x, y, width, height].map(Math.round).join(" ");
    return true;'
sleep 0.6
none_rect=$(shell_eval 'global.testEffects.rect')
[[ $none_rect =~ ([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+) ]] || { echo "No app button: $none_rect" >&2; exit 1; }
none_rect=${BASH_REMATCH[1]}
screenshot effect-none-before >/dev/null
check 'const {St} = imports.gi;
    const settings = ext._settings;
    const state = global.testEffects;
    state.editor.set_hover(false);
    const tray = ext._trayOverflowController;
    state.indicator = new tray._button.constructor(0.5, "Effect tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-effect-test", state.indicator);
    settings.set_boolean("tray-overflow-enabled", true);
    state.menu = ext._core.startButtonController._menuController.startMenu;
    state.menu.open();
    const grid = ext._gridAltTabController;
    const monitor = Main.layoutManager.primaryMonitor;
    state.popup = new state.altTab.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    // The open Start menu keeps the Start button in its open state, so it
    // is checked with the previews.
    state.names = ["app", "panel", "altTab"];
    // The tray items and Start menu items draw no effect.
    state.without = ["tray", "startItem"];
    return true;'
sleep 1
effect_targets='const state = global.testEffects;
    const {paint} = state;
    const qs = Main.panel.statusArea.quickSettings;
    const entry = ext._primaryPanelController._buttonPaddingController._highlightLayer._entries.get(qs);
    const start = ext._core.startButtonController;
    const startItem = [...state.menu._itemStyles._items.values()].find(item => item.button.mapped);
    const cell = ext._trayOverflowController._stashed.get("appindicator-effect-test")?.cell;
    const card = state.popup?._switcherList.cards[0];
    const previewMenu = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj._core.windowPreviews.previewMenu(state.editor._taskbarButton);
    const preview = previewMenu?.isOpen ? state.find(previewMenu.box, actor =>
        actor.has_style_class_name?.("simple-taskbar-preview-item")) : null;
    const targets = {
        app: [state.editor, [state.editor._taskbarHighlight]],
        startButton: [start.actor, [start._hover, start._elementLayer]],
        panel: [qs, [entry?.highlightLayer, entry?.elementLayer]],
        tray: [cell, [cell]],
        startItem: [startItem?.button, [startItem?.surface]],
        altTab: [card, [card]],
        preview: [preview, [preview]],
    };
    const names = state.names;
    const effectsOf = name => targets[name][1].filter(Boolean).map(actor => paint.highlightEffectOn(actor))
        .filter(Boolean);
    const hover = value => [...names, ...state.without].forEach(name => targets[name][0]?.set_hover(value));
    // The rim pass of an effect that has one paints before the content of
    // a layer with children, on the layer itself otherwise.
    const rimBelowContent = effect => {
        const actor = effect.get_actor();
        if (!effect.definition.rim)
            return effect.rimOwner === null;
        if (actor.get_n_children() === 0)
            return effect.rimOwner === actor;
        const owner = actor.mapped ? effect.rimOwner
            : [effect.content, ...actor.get_children()].find(child => child?.visible);
        return Boolean(owner) && owner !== actor && actor.contains(owner) &&
            Boolean(owner.get_effect(effect.rimEffectName));
    };'
effect_phases() {
    local effect=$1
    check "$effect_targets
        if (names.some(name => !targets[name][0]))
            return JSON.stringify(names.filter(name => !targets[name][0]));
        global.surfaceEffect(ext._settings, \"$effect\");
        hover(true);
        return true;"
    sleep 0.6
    # Shown under the highlight of each place, painted while mapped.
    check "$effect_targets
        const wrong = names.filter(name => {
            const effects = effectsOf(name);
            return effects.length !== 1 || effects[0].definition.id !== \"$effect\" ||
                effects[0].strength !== 1 || !rimBelowContent(effects[0]) ||
                !(effects[0].paints > 0 || !effects[0].get_actor().mapped);
        });
        wrong.push(...state.without.filter(name => targets[name][0] && effectsOf(name).length));
        hover(false);
        return wrong.length === 0 || JSON.stringify(wrong.map(name => [name, effectsOf(name).map(effect =>
            [effect.definition.id, effect.strength, effect.paints, effect.get_actor().mapped])]));"
    sleep 0.6
    check "$effect_targets
        const left = names.filter(name => effectsOf(name).some(effect => effect.strength !== 0 || effect.clockRunning));
        global.surfaceEffect(ext._settings, null);
        return left.length === 0 || JSON.stringify(left);"
    sleep 0.4
    check "$effect_targets
        const left = names.filter(name => effectsOf(name).length > 0);
        return left.length === 0 || JSON.stringify(left);"
}
for effect in $effect_ids; do
    echo "Check the Hover and Focus Effect $effect on every place kind"
    effect_phases "$effect"
    # It fades in and out, and its clock runs only while it shows on a
    # mapped layer.
    check 'const {St} = imports.gi;
        const state = global.testEffects;
        const definition = state.effects.highlightEffect("'"$effect"'");
        St.Settings.get().uninhibit_animations();
        state.layer = new St.Widget({x: 40, y: 200, width: 120, height: 48, style: "border-radius: 12px;"});
        Main.layoutManager.uiGroup.add_child(state.layer);
        state.paint.syncHighlightEffect(state.layer, {definition}, {active: true, fade: true});
        const effect = state.paint.highlightEffectOn(state.layer);
        const fadeIn = [effect.strength < 1, Boolean(effect._timeline)];
        state.definition = definition;
        return JSON.stringify(fadeIn) === "[true,true]" || JSON.stringify(fadeIn);'
    sleep 0.6
    check 'const state = global.testEffects;
        const effect = state.paint.highlightEffectOn(state.layer);
        const clock = Boolean(state.definition.needs?.clock);
        const shown = [effect.strength, effect.clockRunning === clock];
        state.layer.hide();
        const hidden = !effect.clockRunning;
        state.layer.show();
        state.paint.syncHighlightEffect(state.layer, {definition: state.definition}, {active: false, fade: true});
        const fadeOut = [effect.strength, Boolean(effect._timeline)];
        return JSON.stringify([shown, hidden, fadeOut]) === "[[1,true],true,[1,true]]" ||
            JSON.stringify([shown, hidden, fadeOut]);'
    sleep 0.6
    check 'const {St} = imports.gi;
        const state = global.testEffects;
        const effect = state.paint.highlightEffectOn(state.layer);
        const result = [effect.strength, effect.busy, effect.clockRunning];
        state.paint.syncHighlightEffect(state.layer, null);
        state.layer.destroy();
        St.Settings.get().inhibit_animations();
        return JSON.stringify(result) === "[0,false,false]" || JSON.stringify(result);'
    # A copy that draws a layer in its place (the hover zoom) takes the
    # effect and, at once, every new option value of the layer.
    check 'const {St} = imports.gi;
        const state = global.testEffects;
        const {paint} = state;
        const definition = state.effects.highlightEffect("'"$effect"'");
        const other = option => {
            switch (option.kind) {
            case "int":
                return option.default === option.upper ? option.lower : option.upper;
            case "bool":
                return !option.default;
            case "choice":
                return option.choices.find(([value]) => value !== option.default)[0];
            default:
                return option.default === "#123456" ? "#654321" : "#123456";
            }
        };
        const changed = Object.fromEntries(definition.options.map(option => [option.name, other(option)]));
        const layer = new St.Widget();
        const copy = new St.Widget();
        paint.syncHighlightEffect(layer, {definition}, {active: true, blurRadius: 4});
        paint.mirrorHighlightEffect(layer, copy);
        paint.syncHighlightEffect(layer, {definition, options: changed}, {active: true, blurRadius: 8});
        const effect = paint.highlightEffectOn(copy);
        const result = [effect?.definition.id, effect?._blurRadius, effect?.strength,
            JSON.stringify(effect?.options) === JSON.stringify({...state.effects.effectDefaults(definition), ...changed})];
        paint.syncHighlightEffect(copy, null);
        paint.syncHighlightEffect(layer, null);
        layer.destroy();
        copy.destroy();
        return JSON.stringify(result) === JSON.stringify([definition.id, 8, 1, true]) || JSON.stringify(result);'
done
# A window preview menu closes the Start menu, so it is checked on its own,
# with the Start button.
check 'const state = global.testEffects;
    state.menu.close(false);
    state.popup.destroy();
    state.popup = null;
    Main.overview.hide();
    ext._core.windowPreviews.show(state.editor);
    state.names = ["preview", "startButton"];
    state.without = [];
    return true;'
sleep 1
for effect in $effect_ids; do
    echo "Check the Hover and Focus Effect $effect on window previews"
    effect_phases "$effect"
done
check 'const state = global.testEffects;
    ext._core.windowPreviews.hide();
    state.indicator.destroy();
    for (const key of ["tray-overflow-enabled", "style-library", "style-assignments"])
        ext._settings.reset(key);
    state.editor.set_hover(true);
    return true;'
sleep 0.6
screenshot effect-none-after >/dev/null
check 'global.testEffects.editor.set_hover(false);
    delete global.testEffects;
    return true;'
python3 -I - "$OUT_DIR/effect-none-before.png" "$OUT_DIR/effect-none-after.png" $none_rect <<'PY' || exit 1
import sys
from PIL import Image, ImageChops
before, after = (Image.open(path).convert('RGB') for path in sys.argv[1:3])
x, y, width, height = map(int, sys.argv[3:])
box = (x - 8, y - 8, x + width + 8, y + height + 8)
difference = ImageChops.difference(before.crop(box), after.crop(box))
largest = max(high for _, high in difference.getextrema())
if largest > 0:
    sys.exit(f'None drew the hovered app button differently after the effects: {largest} at {difference.getbbox()}')
PY

# Each state of an element draws the effect of its own style: Glass on the
# Hover state alone paints while the focused app button is hovered and not
# while it is only focused, and Glass on the Focused state alone the other
# way round.
echo "Check that each state of an app button draws its own surface effect"
result=$(shell_eval '(async () => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const window = global.display.get_tab_list(0, null)[0];
    if (!window)
        return "no window to focus";
    Main.activateWindow(window);
    let item = null;
    for (let wait = 0; wait < 20 && !item; wait++) {
        await sleep(100);
        item = ext._core.taskbarController.getOrderedApplicationItems()
            .find(actor => actor.mapped && actor._taskbarFocused);
    }
    if (!item)
        return "no focused app button";
    const strength = () => item._taskbarHighlight.get_effect("simple-taskbar-glass-material")?.strength ?? 0;
    const look = async state => {
        global.surfaceEffect(settings, "liquid-glass", [state]);
        await sleep(500);
        const focused = strength();
        item.set_hover(true);
        await sleep(500);
        const hovered = strength();
        item.set_hover(false);
        return [focused, hovered];
    };
    const result = {hover: await look("appButtons-buttons-hover"), active: await look("appButtons-buttons-active")};
    for (const key of ["style-library", "style-assignments"])
        settings.reset(key);
    return JSON.stringify(result) === JSON.stringify({hover: [0, 1], active: [1, 0]}) || JSON.stringify(result);
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]

# The surfaces draw the effect of their style under their whole background,
# each only its own: Glass on one of the bar, the Start menu, Alt-Tab, the
# folder popup and the tray menu shows on that surface alone, and on the
# shown bar and Start menu it paints.
echo "Check that each surface draws its own surface effect"
# An auto-hidden bar is off the screen and paints nothing, so the bar stays
# shown here.
check 'const {St} = imports.gi;
    const state = global.testSurfaces = {};
    state.autohide = ext._settings.get_boolean("panel-autohide-enabled");
    ext._settings.set_boolean("panel-autohide-enabled", false);
    const tray = ext._trayOverflowController;
    state.indicator = new tray._button.constructor(0.5, "Surface tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-surface-test", state.indicator);
    ext._settings.set_boolean("tray-overflow-enabled", true);
    state.favorites = global.settings.get_strv("favorite-apps");
    const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    state.folder = ext._core.taskbarController.getAppFolderModel().createFolder(apps[0], apps[1]);
    return true;'
sleep 0.8
surface_check() {
    local style=$1
    result=$(shell_eval '(async () => {
        try {
            const {GLib} = imports.gi;
            const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                resolve();
                return GLib.SOURCE_REMOVE;
            }));
            const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
            const extension = Main.extensionManager.lookup("simple-taskbar@sultech");
            const paint = await import(extension.dir.get_child("src/shared/highlightEffectPaint.js").get_uri());
            const altTab = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
            const settings = ext._settings;
            global.surfaceEffect(settings, "liquid-glass", ["'"$style"'"]);
            await sleep(400);
            const effectsIn = root => {
                const found = [];
                const walk = actor => {
                    const effect = paint.highlightEffectOn(actor);
                    if (effect?.strength === 1)
                        found.push(effect);
                    actor.get_children().forEach(walk);
                };
                walk(root);
                return found;
            };
            const drawn = {};
            // A shown surface paints its effect on its next frame.
            const painted = async effects => {
                const before = effects.map(effect => effect.paints);
                effects.forEach(effect => effect.get_actor().queue_redraw());
                for (let wait = 0; wait < 10; wait++) {
                    await sleep(100);
                    if (effects.some((effect, i) => effect.paints > before[i]))
                        return true;
                }
                return false;
            };
            const bar = paint.highlightEffectOn(Main.panel);
            drawn.bar = bar?.strength === 1 && bar.definition.id === "liquid-glass" && await painted([bar]);
            const menu = ext._core.startButtonController._menuController.startMenu;
            menu.open();
            await sleep(400);
            const inMenu = effectsIn(menu._menu.actor);
            drawn.startMenu = inMenu.length > 0 && await painted(inMenu);
            menu.close(false);
            const grid = ext._gridAltTabController;
            const monitor = Main.layoutManager.primaryMonitor;
            const popup = new altTab.GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
                {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
            await sleep(200);
            drawn.altTab = effectsIn(popup._switcherList).length > 0;
            popup.destroy();
            const taskbar = ext._core.taskbarController;
            const folder = taskbar.getOrderedApplicationItems()
                .find(actor => actor.mapped && actor._taskbarApp?._simpleTaskbarAppFolder);
            taskbar.toggleAppFolderPopup(folder, folder);
            await sleep(500);
            const surface = taskbar._appFolderPopupController._surface;
            drawn.folder = Boolean(surface) && effectsIn(surface.content).length > 0;
            taskbar.toggleAppFolderPopup(folder, folder);
            const tray = ext._trayOverflowController;
            tray._toggleMenuFrom(tray._button);
            await sleep(400);
            drawn.tray = tray._menu.isOpen && effectsIn(tray._menu.actor).length > 0;
            tray._menu.close();
            await sleep(300);
            // A closed popup paints nothing.
            const closed = effectsIn(menu._menu.actor).concat(effectsIn(tray._menu.actor))
                .filter(effect => effect.get_actor().mapped);
            const result = JSON.stringify([Object.keys(drawn).filter(name => drawn[name]), closed.length]);
            const where = effectsIn(global.stage).map(effect => {
                const actor = effect.get_actor();
                return [actor.constructor.name, actor.style_class, actor.mapped];
            });
            return result === JSON.stringify([["'"$2"'"], 0]) || JSON.stringify({result, where,
                bar: [bar?.strength, bar?.paints, Main.panel.get_transformed_position()]});
        } catch (error) {
            return `${error}\n${error.stack}`;
        }
    })()') || :
    [[ $result == "(true, 'true')" ]] || { echo "Glass on $style drew $result" >&2; exit 1; }
}
surface_check taskbar-bar-normal bar
surface_check startMenu-popups-normal startMenu
surface_check altTab-popups-normal altTab
surface_check appPopups-popups-normal folder
surface_check trayPopups-popups-normal tray
check 'const state = global.testSurfaces;
    ext._core.taskbarController.getAppFolderModel().removeFolder(state.folder);
    global.settings.set_strv("favorite-apps", state.favorites);
    state.indicator.destroy();
    ext._settings.set_boolean("panel-autohide-enabled", state.autohide);
    delete global.testSurfaces;
    for (const key of ["tray-overflow-enabled", "style-library", "style-assignments"])
        ext._settings.reset(key);
    return true;'
sleep 0.5

# Frosted ripples a straight high-contrast edge behind the highlight using a
# stable procedural normal map: wavy at the default Distortion, straight at 0,
# and pixel-identical between frames.
echo "Check that Frosted ripples a straight edge stably and flattens at Distortion 0"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testFrostedEdge = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #101010;"});
    state.rightHalf = new St.Widget({x: 120, y: 0, width: 120, height: 140, style: "background-color: #f0f0f0;"});
    state.layer = new St.Widget({x: 50, y: 30, width: 140, height: 80, style: "border-radius: 12px;"});
    state.backdrop.add_child(state.rightHalf);
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("frosted");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testFrostedEdge;
    const effect = state.layer.get_effect("simple-taskbar-frosted-material");
    return (!state.error && effect?.strength === 1 && effect.options.distortion === 50) ||
        JSON.stringify([state.error, effect?.options]);'
screenshot frosted-edge-default-1 >/dev/null
check 'global.testFrostedEdge.layer.queue_redraw(); return true;'
sleep 0.3
screenshot frosted-edge-default-2 >/dev/null
check 'const state = global.testFrostedEdge;
    state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {distortion: 0}},
        {active: true});
    return true;'
sleep 0.4
screenshot frosted-edge-flat >/dev/null
check 'const state = global.testFrostedEdge;
    state.module.syncHighlightEffect(state.layer, null);
    state.backdrop.destroy();
    delete global.testFrostedEdge;
    return true;'
python3 -I - "$OUT_DIR/frosted-edge-default-1.png" "$OUT_DIR/frosted-edge-default-2.png" "$OUT_DIR/frosted-edge-flat.png" <<'PY' || exit 1
import sys
from PIL import Image, ImageChops
first, second, flat = (Image.open(path).convert('RGB') for path in sys.argv[1:4])
def edge_cols(image):
    cols = []
    for y in range(120, 180):
        for x in range(170, 230):
            l0 = sum(image.getpixel((x, y))) / 3.0
            l1 = sum(image.getpixel((x + 1, y))) / 3.0
            if l0 < 128.0 <= l1:
                cols.append(x + (128.0 - l0) / max(l1 - l0, 1e-6))
                break
    return cols
default_cols = edge_cols(first)
flat_cols = edge_cols(flat)
if len(default_cols) != 60 or len(flat_cols) != 60:
    sys.exit(f'Frosted edge missing rows: default={len(default_cols)}, flat={len(flat_cols)}')
default_spread = max(default_cols) - min(default_cols)
flat_spread = max(flat_cols) - min(flat_cols)
box = (130, 110, 270, 190)
frame_diff = max(high for _, high in ImageChops.difference(first.crop(box), second.crop(box)).getextrema())
print(f'Frosted edge spread {default_spread:.2f} px at default, {flat_spread:.2f} px at Distortion 0, frame diff {frame_diff}')
if default_spread <= 4.0 or flat_spread > 0.5 or frame_diff > 0:
    sys.exit(f'Frosted signature check failed: default={default_spread:.2f}, flat={flat_spread:.2f}, frame_diff={frame_diff}')
PY

# Mica picks up the desktop wallpaper under the highlight even when a window
# covers it, and moves further toward the wallpaper colour as Tint strength
# rises.
echo "Check that Mica tints the highlight from the desktop wallpaper over a covering window"
check 'const {Gio, St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testMica = {};
    const background = state.backgroundSettings = new Gio.Settings({schema_id: "org.gnome.desktop.background"});
    state.background = ["picture-uri", "picture-uri-dark", "primary-color", "color-shading-type", "picture-options"]
        .map(key => [key, background.get_value(key)]);
    background.set_string("picture-uri", "");
    background.set_string("picture-uri-dark", "");
    background.set_string("primary-color", "#1a66cc");
    background.set_string("color-shading-type", "solid");
    background.set_string("picture-options", "none");
    state.cover = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: rgb(255,0,0);"});
    state.layer = new St.Widget({x: 60, y: 46, width: 120, height: 48, style: "border-radius: 12px;"});
    state.cover.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.cover);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("mica");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testMica;
    const effect = state.layer.get_effect("simple-taskbar-mica-material");
    return (!state.error && effect?.strength === 1 && effect.options.tintStrength === 50 &&
        effect.options.wallpaperBlur === 24) || JSON.stringify([state.error, effect?.options]);'
screenshot mica-wallpaper-default >/dev/null
check 'const state = global.testMica;
    state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {tintStrength: 100}},
        {active: true});
    return true;'
sleep 0.4
screenshot mica-wallpaper-strong >/dev/null
check 'const state = global.testMica;
    state.module.syncHighlightEffect(state.layer, null);
    return true;'
sleep 0.4
screenshot mica-wallpaper-none >/dev/null
check 'const state = global.testMica;
    state.cover.destroy();
    for (const [key, value] of state.background)
        state.backgroundSettings.set_value(key, value);
    delete global.testMica;
    return true;'
# The cover sits at 80,80 (240x140) and the layer at 140,126 (120x48):
# check its centre (200,150) against the red cover outside (100,100).
python3 -I - "$OUT_DIR/mica-wallpaper-none.png" "$OUT_DIR/mica-wallpaper-default.png" "$OUT_DIR/mica-wallpaper-strong.png" <<'PY' || exit 1
import sys
from PIL import Image
none_img, default_img, strong_img = (Image.open(path).convert('RGB') for path in sys.argv[1:4])
outside = default_img.getpixel((100, 100))
none_px = none_img.getpixel((200, 150))
default_px = default_img.getpixel((200, 150))
strong_px = strong_img.getpixel((200, 150))
print(f'Mica wallpaper tint over red cover: outside={outside} none={none_px} default={default_px} strong={strong_px}')
if outside[0] < 250 or outside[2] > 4 or none_px[0] < 250 or none_px[2] > 4:
    sys.exit(f'Cover or None was not solid red: outside={outside} none={none_px}')
if default_px[2] < 55 or default_px[0] > 200:
    sys.exit(f'Mica default did not move toward the blue wallpaper: {default_px}')
if strong_px[2] < default_px[2] + 30 or strong_px[0] > default_px[0] - 30:
    sys.exit(f'Mica tintStrength=100 did not strengthen the wallpaper tint: default={default_px} strong={strong_px}')
PY

# Aurora rotates a conic colour gradient around the border using the base
# clock, adds a soft inner glow controlled by Glow, and stops scheduling
# frames once no Aurora layer is visible.
echo "Check that Aurora rotates its border colors over time and stops its clock when hidden"
check 'const {St} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testAurora = {};
    state.backdrop = new St.Widget({x: 80, y: 80, width: 240, height: 140, style: "background-color: #141418;"});
    state.layer = new St.Widget({x: 50, y: 30, width: 140, height: 80, style: "border-radius: 14px;"});
    state.backdrop.add_child(state.layer);
    Main.layoutManager.uiGroup.add_child(state.backdrop);
    Promise.all(["src/shared/highlightEffectPaint.js", "src/shared/highlightEffects/index.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(([module, effects]) => {
        state.module = module;
        state.definition = effects.highlightEffect("aurora");
        module.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.5
check 'const state = global.testAurora;
    const effect = state.layer.get_effect("simple-taskbar-aurora-material");
    return (!state.error && effect?.strength === 1 && effect.clockRunning &&
        effect.options.speed === 30 && effect.options.borderWidth === 2 && effect.options.glow === 50) ||
        JSON.stringify([state.error, effect?.strength, effect?.clockRunning, effect?.options]);'
screenshot aurora-t1 >/dev/null
sleep 1.0
screenshot aurora-t2 >/dev/null
check 'const state = global.testAurora;
    const effect = state.layer.get_effect("simple-taskbar-aurora-material");
    state.layer.hide();
    state.paintsAfterHide = effect.paints;
    return !effect.clockRunning;'
sleep 0.4
check 'const state = global.testAurora;
    const effect = state.layer.get_effect("simple-taskbar-aurora-material");
    const stopped = !effect.clockRunning && effect.paints === state.paintsAfterHide;
    state.layer.show();
    state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {glow: 0}},
        {active: true});
    return (stopped && effect.clockRunning) ||
        JSON.stringify([stopped, effect.clockRunning, effect.paints, state.paintsAfterHide]);'
sleep 0.4
screenshot aurora-glow0 >/dev/null
check 'const state = global.testAurora;
    state.module.syncHighlightEffect(state.layer, null);
    const gone = state.module.highlightEffectOn(state.layer) === null;
    state.backdrop.destroy();
    delete global.testAurora;
    return gone;'
# Backdrop sits at 80,80 (240x140); layer sits at 130,110 (140x80).
python3 -I - "$OUT_DIR/aurora-t1.png" "$OUT_DIR/aurora-t2.png" "$OUT_DIR/aurora-glow0.png" <<'PY' || exit 1
import sys
from PIL import Image
t1, t2, glow0 = (Image.open(path).convert('RGB') for path in sys.argv[1:4])
outside = t1.getpixel((100, 100))
points = [(200, 111), (200, 188), (131, 150), (268, 150)]
c1 = [t1.getpixel(p) for p in points]
c2 = [t2.getpixel(p) for p in points]
def max_diff(a, b):
    return max(abs(x - y) for x, y in zip(a, b))
ring_spread = max(max_diff(a, b) for i, a in enumerate(c1) for b in c1[i + 1:])
time_shift = max(max_diff(a, b) for a, b in zip(c1, c2))
border_lift = min(max_diff(p, outside) for p in c1)
inner_default = t1.getpixel((200, 117))
inner_glow0 = glow0.getpixel((200, 117))
glow_delta = max_diff(inner_default, inner_glow0)
print(f'Aurora border lift={border_lift} ring_spread={ring_spread} time_shift={time_shift} glow_delta={glow_delta} t1={c1} t2={c2}')
if max_diff(outside, (20, 20, 24)) > 4:
    sys.exit(f'Aurora backdrop was not #141418: {outside}')
if border_lift < 50:
    sys.exit(f'Aurora border did not light up above dark backdrop: lift={border_lift} c1={c1}')
if ring_spread < 35:
    sys.exit(f'Aurora border did not vary in color around the perimeter: ring_spread={ring_spread} c1={c1}')
if time_shift < 25:
    sys.exit(f'Aurora border color did not rotate over time: time_shift={time_shift} t1={c1} t2={c2}')
if glow_delta < 12 or max_diff(inner_glow0, outside) > 4:
    sys.exit(f'Aurora glow check failed: inner_default={inner_default} inner_glow0={inner_glow0} outside={outside}')
PY

echo "Check that the Alt-Tab close button removes one window and leaves the switcher open"
gnome-text-editor --new-window >/dev/null 2>&1 &
for ((attempt=0; attempt<100; attempt++)); do
    [[ $(shell_eval 'global.display.get_tab_list(0, null).length') == "(true, '2')" ]] && break
    sleep 0.1
done
result=$(shell_eval '(async () => {
    const {Clutter, GLib} = imports.gi;
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const ext = extension.stateObj;
    const {GridAltTabPopup} = await import(extension.dir.get_child("src/windowSwitching/gridAltTabPopup.js").get_uri());
    const monitor = Main.layoutManager.primaryMonitor;
    const grid = ext._gridAltTabController;
    const settings = ext._settings;
    const library = settings.get_string("style-library");
    const assignments = settings.get_value("style-assignments");
    const popup = new GridAltTabPopup(grid._getSwitcherWindows(monitor), monitor, 200,
        {forward: new Set(), backward: new Set()}, true, grid._styleSettings);
    Main.uiGroup.add_child(popup);
    popup.add_child(popup._switcherList);
    popup.visible = true;
    const list = popup._switcherList;
    const [target, remaining] = list.cards;
    const targetWindow = target.window;
    try {
        if (list.cards.length !== 2 || target._closeButton || remaining._closeButton)
            return "The switcher did not start with two windows and the close button off";
        const options = {"grid-alt-tab-close-button-visible": true};
        const useStyle = async style => {
            settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
                "altTab-closeButtons-normal": style,
            }}}}));
            settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
                altTabCloseButton: "user:a/altTab-closeButtons-normal",
                altTabCloseButtonHover: "user:a/altTab-closeButtons-normal",
            }));
            await wait(150);
        };
        await useStyle({options});
        // The miniature border covers the whole window of the card.
        settings.set_string("style-library", JSON.stringify({version: 2, sets: {a: {name: "A", styles: {
            "altTab-closeButtons-normal": {options},
            "altTab-miniatures-normal": {border: {source: "custom", color: "rgb(16,200,80)", width: 3}},
        }}}}));
        settings.set_value("style-assignments", new GLib.Variant("a{ss}", {
            altTabCloseButton: "user:a/altTab-closeButtons-normal",
            altTabMiniature: "user:a/altTab-miniatures-normal",
        }));
        await wait(150);
        const shape = target._window ?? target._preview;
        const border = shape._miniatureBorder;
        if (!border || border.width !== shape.width || border.height !== shape.height || shape.width < 20)
            return `The Alt-Tab miniature border does not cover the window: ${border?.width}x${border?.height} of ${shape.width}x${shape.height}`;
        await useStyle({options});
        const close = target._closeButton;
        if (!close?.mapped || !remaining._closeButton?.mapped)
            return "The style did not add close buttons to both cards";
        // Only the switch: the theme look in the top right corner.
        const slotOf = button => {
            const [x, y] = button.get_parent().get_transformed_position();
            const [w, h] = button.get_parent().get_transformed_size();
            const [bx, by] = button.get_transformed_position();
            return {left: bx < x + w / 2, top: by < y + h / 2};
        };
        if (close.get_style() || close.translation_x || close.translation_y ||
            JSON.stringify(slotOf(close)) !== JSON.stringify({left: false, top: true}))
            return `The unstyled close button moved or changed: ${close.get_style()}`;
        await useStyle({options: {...options, "grid-alt-tab-close-button-position": "bottom-left",
            "grid-alt-tab-close-button-offset-x": 5, "grid-alt-tab-close-button-offset-y": -7},
        background: {source: "custom", color: "rgb(200,10,20)"},
        text: {source: "custom", color: "rgb(10,220,30)"},
        border: {source: "custom", color: "rgb(0,0,255)", width: 2}});
        const look = [close.get_theme_node().get_background_color().to_string(),
            close.child.get_theme_node().get_foreground_color().to_string(),
            close.get_style().includes("inset 0 0 0 2px"), close.translation_x, close.translation_y,
            JSON.stringify(slotOf(close))];
        if (JSON.stringify(look) !== JSON.stringify(["#c80a14ff", "#0adc1eff", true, 5, -7,
            JSON.stringify({left: true, top: false})]))
            return `The styled close button: ${JSON.stringify(look)}`;
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [x, y] = close.get_transformed_position();
        const [w, h] = close.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + w / 2, y + h / 2);
        await wait(100);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        for (let attempt = 0; list.cards.length > 1 && attempt < 15; attempt++)
            await wait(75);
        const windows = global.display.get_tab_list(0, null);
        return (popup.mapped && list.cards.length === 1 && list.cards[0] === remaining &&
            !windows.includes(targetWindow) && windows.includes(remaining.window)) ||
            "The close button did not update the open switcher";
    } finally {
        popup.destroy();
        settings.set_string("style-library", library);
        settings.set_value("style-assignments", assignments);
    }
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
kill "$editor"
wait "$editor" || true
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A click in empty space of the app grid closes it while the option is on;
# the search entry keeps its click.
echo "Check that a click in empty space closes the app grid"
toggle EnableExtension 1
result=$(shell_eval '(async () => {
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const controls = Main.overview._overview._controls;
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const click = async (x, y) => {
        // The first motions of a new virtual pointer can stop short.
        for (let attempt = 0; attempt < 20; attempt++) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(100);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                break;
        }
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(30);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await sleep(700);
    };
    const openGrid = async () => {
        Main.overview.showApps();
        for (let wait = 0; wait < 50 && (Main.overview.animationInProgress ||
            controls._stateAdjustment.value !== 2); wait++)
            await sleep(100);
        await sleep(300);
    };
    settings.set_boolean("app-grid-close-on-empty-click", true);
    await openGrid();
    // An empty spot of the grid: a point of the grid area with no icon.
    const [ax, ay] = controls._appDisplay.get_transformed_position();
    const [aw, ah] = controls._appDisplay.get_transformed_size();
    let empty = null;
    for (let row = 0.95; row > 0.05 && !empty; row -= 0.05) {
        for (let column = 0.05; column < 0.95 && !empty; column += 0.05) {
            const x = Math.round(ax + aw * column), y = Math.round(ay + ah * row);
            const actor = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y);
            if (ext._appGridEmptyClick._isEmpty(actor))
                empty = [x, y];
        }
    }
    const [ex, ey] = controls._searchEntryBin.get_transformed_position();
    const [ew, eh] = controls._searchEntryBin.get_transformed_size();
    await click(Math.round(ex + ew / 2), Math.round(ey + eh / 2));
    const afterEntry = Main.overview.visible;
    Main.overview._overview._controls._searchEntry.set_text("");
    await openGrid();
    await click(...empty);
    const afterEmpty = Main.overview.visible;
    settings.set_boolean("app-grid-close-on-empty-click", false);
    await openGrid();
    await click(...empty);
    const whenOff = Main.overview.visible;
    Main.overview.hide();
    await sleep(500);
    settings.reset("app-grid-close-on-empty-click");
    const result = JSON.stringify({found: Boolean(empty), afterEntry, afterEmpty, whenOff});
    return result === JSON.stringify({found: true, afterEntry: true, afterEmpty: false, whenOff: true}) || result;
})()')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A sideways scroll turns the pages of the app grid and of an open folder
# while the option is on; with it off only the vertical wheel turns them.
echo "Check that horizontal scrolling turns app grid and folder pages"
toggle EnableExtension 1
# Shell Eval gives up after 8 s, so the test runs in three steps.
check 'const {Gio} = imports.gi;
    const folders = new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"});
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    globalThis.testScroll = {children: folders.get_strv("folder-children"),
        hotCorners: desktop.get_boolean("enable-hot-corners")};
    // A new virtual pointer starts in the hot corner, which would toggle the overview.
    desktop.set_boolean("enable-hot-corners", false);
    const folder = Gio.Settings.new_with_path("org.gnome.desktop.app-folders.folder",
        "/org/gnome/desktop/app-folders/folders/SimpleTaskbarScroll/");
    folder.set_string("name", "Scroll test");
    folder.set_strv("apps", Array.from({length: 10}, (_, i) =>
        `simple-taskbar-test-${String(i + 1).padStart(2, "0")}.desktop`));
    folders.set_strv("folder-children", [...globalThis.testScroll.children, "SimpleTaskbarScroll"]);
    return true;'
sleep 1.5
scroll_step() {
    shell_eval '(async () => {
        const {Clutter, GLib} = imports.gi;
        const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
        const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
        const settings = ext._settings;
        const controls = Main.overview._overview._controls;
        const appDisplay = controls._appDisplay;
        const state = globalThis.testScroll;
        state.pointer ??= global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const {pointer} = state;
        const moveTo = async actor => {
            const [x, y] = actor.get_transformed_position();
            const [width, height] = actor.get_transformed_size();
            const [tx, ty] = [Math.round(x + width / 2), Math.round(y + height / 2)];
            // The first motions of a new virtual pointer can stop short.
            for (let attempt = 0; attempt < 20; attempt++) {
                pointer.notify_absolute_motion(GLib.get_monotonic_time(), tx, ty);
                await sleep(100);
                const [px, py] = global.get_pointer();
                if (Math.abs(px - tx) < 2 && Math.abs(py - ty) < 2)
                    break;
            }
        };
        const turn = async (view, direction) => {
            pointer.notify_discrete_scroll(GLib.get_monotonic_time(), direction, Clutter.ScrollSource.WHEEL);
            await sleep(600);
            return view._grid.currentPage;
        };
        const {LEFT, RIGHT, DOWN, UP} = Clutter.ScrollDirection;
        '"$1"'
    })()'
}
result=$(scroll_step 'Main.overview.showApps();
        for (let wait = 0; wait < 30 && (Main.overview.animationInProgress ||
            controls._stateAdjustment.value !== 2); wait++)
            await sleep(100);
        await sleep(300);
        await moveTo(appDisplay._scrollView);
        const grid = {pages: appDisplay._grid.nPages > 1 || appDisplay._grid.nPages};
        grid.off = await turn(appDisplay, RIGHT);
        settings.set_boolean("app-grid-horizontal-scroll", true);
        await sleep(200);
        grid.right = await turn(appDisplay, RIGHT);
        grid.left = await turn(appDisplay, LEFT);
        grid.down = await turn(appDisplay, DOWN);
        grid.up = await turn(appDisplay, UP);
        const result = JSON.stringify(grid);
        return result === JSON.stringify({pages: true, off: 0, right: 1, left: 0, down: 1, up: 0}) || result;')
echo "$result"
[[ $result == "(true, 'true')" ]]
result=$(scroll_step 'const icon = appDisplay._folderIcons.find(item => item.id === "SimpleTaskbarScroll");
        const inFolder = {found: Boolean(icon)};
        if (icon) {
            icon.open();
            await sleep(1000);
            await moveTo(icon.view._scrollView);
            inFolder.pages = icon.view._grid.nPages > 1;
            inFolder.right = await turn(icon.view, RIGHT);
            inFolder.main = appDisplay._grid.currentPage;
            inFolder.left = await turn(icon.view, LEFT);
            icon._dialog.popdown();
            await sleep(400);
        }
        settings.set_boolean("app-grid-horizontal-scroll", false);
        await sleep(200);
        inFolder.released = ext._appGridHorizontalScroll.views.length;
        Main.overview.hide();
        await sleep(500);
        settings.reset("app-grid-horizontal-scroll");
        const {Gio} = imports.gi;
        // Resetting the dropped folder keys would reach the destroyed folder
        // icon through the Shell handlers; the session home is thrown away.
        new Gio.Settings({schema_id: "org.gnome.desktop.app-folders"}).set_strv("folder-children", state.children);
        new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
        delete globalThis.testScroll;
        const result = JSON.stringify(inFolder);
        return result === JSON.stringify({found: true, pages: true, right: 1, main: 0, left: 0, released: 0}) || result;')
echo "$result"
[[ $result == "(true, 'true')" ]]
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# A raised notification badge on a taskbar button stays visible above its open
# window preview (and top icon copy) while the pointer is inside the preview,
# and returns to the clone host when the preview closes.
echo "Check that a taskbar badge stays visible above an open window preview"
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
echo "Check that a magnified folder member icon is not duplicated while its preview is open"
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
echo "Check that the folder popup builds its surface in its own module"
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

echo "Check that taskbar items carry only the fields their class declares"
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

echo "Check that open previews, icon copies, app menus and overflow stand-ins keep their state off the actors"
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

echo "Check that folder popup Magnify moves smoothly every frame like the taskbar's"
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
echo "Check that folder popup Magnify comes to rest on its targets"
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
echo "Check that a stored hover or focus highlight strength no longer scales the highlight"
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

echo "Check that a focused button takes the blur of its state style"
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
echo "Check that a focus change skips an app button destroyed outside the taskbar"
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

# The items of a bar take hover and clicks from the screen edge: a pointer
# pushed against the edge beyond an app button, the Start button, a tray
# item or the clock reaches that item, for a bar on each edge, while the
# items keep their size. A floating bar does not.
echo "Check that bar items take hover and clicks from the screen edge"
toggle EnableExtension 1
check 'const {Clutter, Gio, GLib, St} = imports.gi;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = global.testEdge = {hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps")};
    desktop.set_boolean("enable-hot-corners", false);
    global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("tray-overflow-enabled", false);
    const pad = {top: 8, right: 8, bottom: 8, left: 8};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {edge: {name: "Edge", partsRevision: 6,
        styles: {"taskbar-bar-normal": {padding: pad}}}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edge/taskbar-bar-normal"}));
    const tray = ext._trayOverflowController;
    state.indicator = new tray._button.constructor(0.5, "Edge tray indicator", true);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    Main.panel.addToStatusArea("appindicator-edge-test", state.indicator);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.from = global.get_pointer();
    return true;'
sleep 1
edge_targets='const state = global.testEdge;
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const targets = {
        app: ext._core.taskbarController.getItems().find(item => item.mapped)?._taskbarButton,
        start: ext._core.startButtonController.actor,
        tray: state.indicator,
        clock: Main.panel.statusArea.dateMenu,
    };
    const rect = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [w, h] = actor.get_transformed_size().map(Math.round);
        return [x, y, x + w, y + h];
    };
    const monitor = Main.layoutManager.primaryMonitor;
    const position = ext._settings.get_string("panel-position");
    // The point on the screen edge beyond the middle of an actor.
    const edgePoint = actor => {
        const [x1, y1, x2, y2] = rect(actor);
        const [cx, cy] = [Math.floor((x1 + x2) / 2), Math.floor((y1 + y2) / 2)];
        return {bottom: [cx, monitor.y + monitor.height - 1], top: [cx, monitor.y],
            left: [monitor.x, cy], right: [monitor.x + monitor.width - 1, cy]}[position];
    };
    const move = async point => {
        // The first motions of a new virtual pointer reach no actor.
        for (let i = 0; i < 2; i++) {
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
            await sleep(60);
        }
    };
    const press = async () => {
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(40);
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await sleep(300);
    };
    const away = () => move([monitor.x + monitor.width / 2, monitor.y + monitor.height / 2]);
    const reaches = () => ext._primaryPanelController._edgeReach.area.currentReaches();'
edge_check() {
    local result
    result=$(shell_eval "(async () => {
        $edge_targets
        $1
    })()") || { echo "$result" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: edge $2" >&2; exit 1; }
}
for position in bottom top left right; do
    check 'ext._settings.set_string("panel-position", "'"$position"'");
        return true;'
    sleep 1.2
    # Each axis keeps its own settings: the tray item stays on the bar.
    check 'ext._settings.set_boolean("tray-overflow-enabled", false);
        ext._settings.set_boolean("taskbar-floating", false);
        return true;'
    sleep 0.5
    # Hover and pick from the edge, with the items unchanged.
    edge_check 'const result = {};
        // The bar moved to another edge: wait until its items rest.
        const shown = () => JSON.stringify(Object.values(targets).map(actor => actor?.mapped ? rect(actor) : null));
        let last = shown();
        for (let wait = 0; wait < 20; wait++) {
            await sleep(100);
            if (shown() === last)
                break;
            last = shown();
        }
        for (const [name, actor] of Object.entries(targets)) {
            if (!actor?.mapped) {
                const chain = [];
                for (let parent = actor; parent; parent = parent.get_parent())
                    chain.push(`${parent.constructor.name}:${parent.visible ? "v" : "h"}${parent.mapped ? "m" : ""}`);
                result[name] = `missing ${chain.join(" ")}`;
                continue;
            }
            const before = JSON.stringify(rect(actor));
            const point = edgePoint(actor);
            const inside = JSON.parse(before);
            const gap = point[0] < inside[0] || point[0] >= inside[2] || point[1] < inside[1] || point[1] >= inside[3];
            await move(point);
            await sleep(120);
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor;
            result[name] = {gap, picked, hover: actor.hover, same: JSON.stringify(rect(actor)) === before};
            await away();
        }
        const boxes = Object.values(targets).filter(actor => actor?.mapped).map(rect);
        const overlaps = reaches().some(({x, y, width, height}) => boxes.some(([x1, y1, x2, y2]) =>
            x < x2 && x + width > x1 && y < y2 && y + height > y1));
        const expected = {gap: true, picked: true, hover: true, same: true};
        return (!overlaps && Object.values(result).every(value => JSON.stringify(value) === JSON.stringify(expected))) ||
            JSON.stringify({overlaps, result});' "$position hover"
    # A press at the edge opens the Start menu and the clock menu.
    edge_check 'const result = {};
        const menus = {start: () => ext._core.startButtonController._menuController.startMenu,
            clock: () => Main.panel.statusArea.dateMenu.menu};
        for (const name of ["start", "clock"]) {
            await move(edgePoint(targets[name]));
            await press();
            const menu = menus[name]();
            result[name] = Boolean(menu?.isOpen);
            menu?.close?.(false);
            await sleep(200);
            await away();
        }
        return (result.start && result.clock) || JSON.stringify(result);' "$position press"
done
# A floating bar keeps its items to themselves.
check 'ext._settings.set_string("panel-position", "bottom");
    ext._settings.set_boolean("taskbar-floating", true);
    return true;'
sleep 1.2
edge_check 'const result = {};
    for (const [name, actor] of Object.entries(targets)) {
        const point = edgePoint(actor);
        await move(point);
        await sleep(120);
        result[name] = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor || actor.hover;
        await away();
    }
    return (Object.values(result).every(value => value === false) && reaches().length === 0) ||
        JSON.stringify([result, reaches().length]);' "floating"
check 'const {Gio} = imports.gi;
    const state = global.testEdge;
    const settings = ext._settings;
    state.indicator.destroy();
    for (const key of ["panel-position", "taskbar-floating", "panel-autohide-enabled", "tray-overflow-enabled",
        "style-library", "style-assignments"])
        settings.reset(key);
    global.settings.set_strv("favorite-apps", state.favorites);
    new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
    // The pointer goes back, away from the popups of later checks.
    state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.from[0], state.from[1]);
    delete global.testEdge;
    return true;'
sleep 1
toggle DisableExtension 2
check 'let areas = 0;
    const walk = actor => {
        if (actor.name === "simple-taskbar-edge-reach")
            areas++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    return areas === 0 || areas;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# With a style margin, bar padding and Magnify hover animation (the Midnight
# Glass setup), every item kind still takes hover and clicks from monitor edge
# - 1 and across every pixel row between item and edge, including while Magnify
# has lifted and stretched the icons and while moving along the edge from item
# to item. Show desktop Extend to corner also works with margin and padding in
# all four orientations, both docked and floating.
echo "Check edge reach with margin, padding and magnify, and Show desktop extend to corner"
toggle EnableExtension 1
check 'const {Clutter, Gio, GLib, St} = imports.gi;
    const settings = ext._settings;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const state = global.testEdgeMag = {
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        favorites: global.settings.get_strv("favorite-apps"),
        folders: settings.get_strv("taskbar-app-folders"),
    };
    desktop.set_boolean("enable-hot-corners", false);
    Main.overview.hide();
    settings.set_boolean("panel-autohide-enabled", false);
    settings.set_boolean("windows-start-menu-enabled", true);
    settings.set_int("icon-edge-padding", 8);
    settings.set_int("panel-button-padding", 8);
    settings.set_boolean("show-desktop-peek", true);
    const pad = {top: 4, right: 6, bottom: 4, left: 16};
    const margin = {top: 1, right: 1, bottom: 1, left: 1};
    settings.set_string("style-library", JSON.stringify({version: 2, sets: {edgemag: {name: "EdgeMag", partsRevision: 8,
        styles: {"taskbar-bar-normal": {padding: pad, margin}}}}}));
    settings.set_value("style-assignments", new GLib.Variant("a{ss}", {taskbar: "user:edgemag/taskbar-bar-normal"}));
    global.settings.set_strv("favorite-apps", [
        "simple-taskbar-test-01.desktop",
        "simple-taskbar-test-02.desktop",
        "simple-taskbar-test-03.desktop",
        "simple-taskbar-test-04.desktop",
    ]);
    const tray = ext._trayOverflowController;
    state.indicator = new tray._button.constructor(0.5, "EdgeMag tray", false);
    state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
    state.indicator.menu.addAction("EdgeMag Item", () => {});
    Main.panel.addToStatusArea("appindicator-edgemag-test", state.indicator);
    state.pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    state.from = global.get_pointer();
    return true;'
sleep 0.8
check 'const model = ext._core.taskbarController.getAppFolderModel();
    global.testEdgeMag.folderId = model.createFolder("simple-taskbar-test-01.desktop", "simple-taskbar-test-02.desktop");
    return Boolean(global.testEdgeMag.folderId);'
sleep 0.6
edge_mag_helpers='const state = global.testEdgeMag;
    const {Clutter, GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const taskbar = ext._core.taskbarController;
    const items = taskbar.getItems().filter(item => item.mapped);
    const apps = items.filter(item => !item._taskbarApp?._simpleTaskbarAppFolder);
    const folderItem = items.find(item => item._taskbarApp?._simpleTaskbarAppFolder);
    const targets = {
        app1: apps[0]?._taskbarButton,
        app2: apps[1]?._taskbarButton,
        folder: folderItem?._taskbarButton,
        start: ext._core.startButtonController.actor,
        tray: state.indicator,
        clock: Main.panel.statusArea.dateMenu,
        sys: Main.panel.statusArea.quickSettings,
        showDesktop: ext._showDesktopButtonController.actor,
    };
    const itemOf = {app1: apps[0], app2: apps[1], folder: folderItem};
    const rect = actor => {
        const [x, y] = actor.get_transformed_position().map(Math.round);
        const [w, h] = actor.get_transformed_size().map(Math.round);
        return [x, y, x + w, y + h];
    };
    const monitor = Main.layoutManager.primaryMonitor;
    const position = settings.get_string("panel-position");
    const vertical = position === "left" || position === "right";
    const edgePoint = actor => {
        const [x1, y1, x2, y2] = rect(actor);
        const [cx, cy] = [Math.floor((x1 + x2) / 2), Math.floor((y1 + y2) / 2)];
        return {bottom: [cx, monitor.y + monitor.height - 1], top: [cx, monitor.y],
            left: [monitor.x, cy], right: [monitor.x + monitor.width - 1, cy]}[position];
    };
    const move = async ([x, y]) => {
        for (let attempt = 0; attempt < 6; attempt++) {
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            await sleep(30);
            const [px, py] = global.get_pointer();
            if (Math.abs(px - x) < 2 && Math.abs(py - y) < 2)
                break;
        }
    };
    const press = async () => {
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(30);
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await sleep(120);
    };
    const away = () => move([monitor.x + monitor.width / 2, monitor.y + monitor.height / 2]);
    const hoverAnim = taskbar._iconHoverAnimationController;
    const waitRest = async () => {
        await away();
        let last = null;
        for (let i = 0; i < 25; i++) {
            await sleep(30);
            const settled = !hoverAnim._animator.isMagnifyActive() &&
                !hoverAnim._cloneController.hasClones() &&
                !hoverAnim._cloneController.hasUnsettledStretches();
            const now = JSON.stringify(rect(targets.start));
            if (settled && now === last)
                break;
            last = now;
        }
    };
    const reaches = () => ext._primaryPanelController._edgeReach.area.currentReaches();'
edge_mag_check() {
    local result
    result=$(shell_eval "(async () => {
        $edge_mag_helpers
        $1
    })()") || { echo "$result" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: edge-mag $2" >&2; exit 1; }
}
for position in bottom top left right; do
    check 'const {GLib} = imports.gi;
        const s = ext._settings;
        s.set_string("panel-position", "'"$position"'");
        return true;'
    sleep 0.6
    check 'const {GLib} = imports.gi;
        const s = ext._settings;
        s.set_boolean("tray-overflow-enabled", false);
        s.set_boolean("taskbar-floating", false);
        s.set_boolean("show-desktop-button-visible", true);
        s.set_boolean("start-button-follow-app-alignment", true);
        s.set_string("animate-appicon-hover-animation-type", "magnify");
        s.set_value("animate-appicon-hover-animation-zoom", new GLib.Variant("a{sd}", {simple: 1.0, ripple: 1.25, magnify: 2.25}));
        s.set_value("animate-appicon-hover-animation-travel", new GLib.Variant("a{sd}", {simple: 0.3, ripple: 0.4, magnify: 0.4}));
        s.set_string("app-folder-hover-action", "none");
        s.set_string("app-folder-left-click-action", "open-popup");
        return true;'
    sleep 0.3
    # 1. Pick, every row between item and screen edge, hover and unchanged size
    # for all item kinds while Magnify is active.
    edge_mag_check 'const result = {};
        const shown = () => JSON.stringify(Object.values(targets).map(a => a?.mapped ? rect(a) : null));
        let last = shown();
        for (let wait = 0; wait < 20; wait++) {
            await sleep(60);
            if (shown() === last)
                break;
            last = shown();
        }
        await waitRest();
        for (const [name, actor] of Object.entries(targets)) {
            if (!actor?.mapped) {
                result[name] = "missing";
                continue;
            }
            const before = rect(actor);
            const point = edgePoint(actor);
            const gap = point[0] < before[0] || point[0] >= before[2] || point[1] < before[1] || point[1] >= before[3];
            const cloneHost = itemOf[name] ?? (name === "start" && !vertical ? actor : null);
            await move(point);
            await sleep(cloneHost ? 160 : 50);
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point) === actor;
            const hover = actor.hover && (!itemOf[name] || itemOf[name].hover);
            const after = rect(actor);
            const sameSize = after[2] - after[0] === before[2] - before[0] && after[3] - after[1] === before[3] - before[1];
            // Check every row/column from the item outer edge to monitor edge - 1.
            let allRows = true;
            if (position === "bottom") {
                for (let y = after[3]; y < monitor.y + monitor.height; y++)
                    if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, point[0], y) !== actor)
                        allRows = false;
            } else if (position === "top") {
                for (let y = monitor.y; y < after[1]; y++)
                    if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, point[0], y) !== actor)
                        allRows = false;
            } else if (position === "left") {
                for (let x = monitor.x; x < after[0]; x++)
                    if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, point[1]) !== actor)
                        allRows = false;
            } else {
                for (let x = after[2]; x < monitor.x + monitor.width; x++)
                    if (global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, point[1]) !== actor)
                        allRows = false;
            }
            const magnified = !cloneHost || Boolean(hoverAnim._cloneController.get(cloneHost));
            result[name] = {gap, picked, hover, sameSize, allRows, magnified};
            if (cloneHost)
                await waitRest();
            else
                await away();
        }
        const expected = {gap: true, picked: true, hover: true, sameSize: true, allRows: true, magnified: true};
        return Object.values(result).every(v => JSON.stringify(v) === JSON.stringify(expected)) ||
            JSON.stringify({position, result});' "$position hover+rows+magnify"
    # 2. Clicking at the screen edge activates every item kind, including while
    # Magnify has lifted the icons.
    edge_mag_check 'const result = {};
        await waitRest();
        const restPt = Object.fromEntries(Object.entries(targets).map(([k, v]) => [k, edgePoint(v)]));
        // App button click while magnified
        let appClicks = 0;
        const appId = targets.app1.connect("clicked", () => appClicks++);
        await move(restPt.app1);
        await sleep(160);
        const appMag = Boolean(hoverAnim._cloneController.get(itemOf.app1));
        await press();
        targets.app1.disconnect(appId);
        result.app1 = appClicks === 1 && appMag;
        await waitRest();
        // Folder icon click opens folder popup while magnified
        const popup = taskbar._appFolderPopupController;
        await move(restPt.folder);
        await sleep(160);
        const folderMag = Boolean(hoverAnim._cloneController.get(itemOf.folder));
        await press();
        result.folder = Boolean(popup.isOpen) && folderMag;
        popup.close(false);
        await sleep(60);
        await waitRest();
        // Menus: Start, tray, clock, system menu
        const menus = {
            start: () => ext._core.startButtonController._menuController.startMenu,
            tray: () => state.indicator.menu,
            clock: () => Main.panel.statusArea.dateMenu.menu,
            sys: () => Main.panel.statusArea.quickSettings.menu,
        };
        for (const [name, getMenu] of Object.entries(menus)) {
            await move(restPt[name]);
            await sleep(name === "start" ? 160 : 50);
            await press();
            if (name === "start" && !getMenu()?.isOpen)
                await sleep(120);
            const menu = getMenu();
            result[name] = Boolean(menu?.isOpen);
            menu?.close?.(false);
            await sleep(60);
            if (name === "start")
                await waitRest();
            else
                await away();
        }
        // Show desktop click at edge
        let sdClicks = 0;
        const sdId = targets.showDesktop.connect("clicked", () => sdClicks++);
        await move(restPt.showDesktop);
        await sleep(50);
        await press();
        targets.showDesktop.disconnect(sdId);
        result.showDesktop = sdClicks === 1;
        await away();
        return Object.values(result).every(Boolean) || JSON.stringify({position, result});' "$position click"
    # 3. Moving along the edge from item to item during Magnify has no dead
    # gap and reaches lifted clone wings, and Show desktop Extend to corner
    # works with margin and padding.
    edge_mag_check 'await waitRest();
        const alongCoord = p => vertical ? p[1] : p[0];
        const restStart = edgePoint(targets.start);
        const restApp1 = edgePoint(targets.app1);
        const restApp2 = edgePoint(targets.app2);
        const restFolder = edgePoint(targets.folder);
        await move(restApp1);
        await sleep(160);
        // While app1 is magnified, verify the wing under the lifted clone picks app1.
        const r1 = rect(targets.app1);
        const clone1 = hoverAnim._cloneController.get(itemOf.app1)?.clone;
        let wingPicked = false;
        if (clone1) {
            const cr = rect(clone1);
            const wingPoint = vertical
                ? [position === "left" ? Math.floor((r1[0] + cr[0]) / 2) : Math.floor((cr[2] + r1[2]) / 2), cr[3] - 2]
                : [cr[2] - 2, position === "top" ? Math.floor((r1[1] + cr[1]) / 2) : Math.floor((cr[3] + r1[3]) / 2)];
            // Only assert if the clone actually widened past the button and lifted.
            const widened = vertical ? cr[3] > r1[3] + 2 : cr[2] > r1[2] + 2;
            const lifted = position === "bottom" ? cr[3] < r1[3] - 1
                : position === "top" ? cr[1] > r1[1] + 1
                : position === "left" ? cr[0] > r1[0] + 1
                : cr[2] < r1[2] - 1;
            if (widened && lifted) {
                const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...wingPoint);
                wingPicked = picked === targets.app1 || picked === clone1 || picked === targets.app2;
            } else {
                wingPicked = true;
            }
        }
        // Step along the screen edge across the resting span from Start through
        // app1, app2 and folder without leaving the edge: Magnify expands the
        // row outward, so every step must stay on a bar item with no dead gap.
        const taskButtons = new Set([targets.start, ...items.map(item => item._taskbarButton)]);
        const edgeCoord = vertical ? restApp1[0] : restApp1[1];
        const rowPoints = vertical ? [restApp1, restApp2, restFolder] : [restStart, restApp1, restApp2, restFolder];
        const startA = Math.min(...rowPoints.map(alongCoord));
        const endA = Math.max(...rowPoints.map(alongCoord));
        let deadSteps = [];
        const steps = 8;
        for (let i = 0; i <= steps; i++) {
            const a = Math.round(startA + (endA - startA) * i / steps);
            const pt = vertical ? [edgeCoord, a] : [a, edgeCoord];
            await move(pt);
            await sleep(25);
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...pt);
            if (!taskButtons.has(picked))
                deadSteps.push({a, picked: picked?.name || picked?.style_class || picked?.constructor.name});
        }
        await move(restFolder);
        await sleep(120);
        const arrivedFolder = targets.folder.hover && itemOf.folder.hover;
        // Show desktop Extend to corner with margin and padding
        const sd = targets.showDesktop;
        const sdBefore = JSON.stringify(rect(sd));
        settings.set_boolean("show-desktop-button-extend-to-corner", true);
        await sleep(150);
        const sdr = rect(sd);
        const corner = [
            sdr[0] + sdr[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
            sdr[1] + sdr[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y,
        ];
        await away();
        await sleep(60);
        let cornerClicks = 0;
        const cid = sd.connect("clicked", () => cornerClicks++);
        await move(corner);
        await sleep(80);
        const cornerPicked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...corner) === sd;
        const cornerHover = sd.hover;
        await press();
        sd.disconnect(cid);
        const sdSame = JSON.stringify(rect(sd)) === sdBefore;
        settings.set_boolean("show-desktop-button-extend-to-corner", false);
        await away();
        const ok = wingPicked && deadSteps.length === 0 && arrivedFolder && cornerPicked && cornerHover && cornerClicks === 1 && sdSame;
        return ok || JSON.stringify({position, wingPicked, deadSteps, arrivedFolder, cornerPicked, cornerHover, cornerClicks, sdSame});' "$position slide+corner"
done
# Floating mode with margin + padding + magnify: bar items do NOT react at the
# edge, while Show desktop Extend to corner STILL works.
check 'ext._settings.set_string("panel-position", "bottom");
    ext._settings.set_boolean("taskbar-floating", true);
    ext._settings.set_boolean("show-desktop-button-extend-to-corner", true);
    return true;'
sleep 1.0
edge_mag_check 'await away();
    await sleep(200);
    const barBlocked = reaches().length === 0;
    const appPt = edgePoint(targets.app1);
    await move(appPt);
    await sleep(150);
    const appIgnored = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...appPt) !== targets.app1 && !targets.app1.hover;
    const sd = targets.showDesktop;
    const sdr = rect(sd);
    const corner = [
        sdr[0] + sdr[2] > 2 * monitor.x + monitor.width ? monitor.x + monitor.width - 1 : monitor.x,
        sdr[1] + sdr[3] > 2 * monitor.y + monitor.height ? monitor.y + monitor.height - 1 : monitor.y,
    ];
    let cornerClicks = 0;
    const cid = sd.connect("clicked", () => cornerClicks++);
    await move(corner);
    await sleep(150);
    const cornerPicked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...corner) === sd;
    const cornerHover = sd.hover;
    await press();
    sd.disconnect(cid);
    settings.set_boolean("show-desktop-button-extend-to-corner", false);
    settings.set_boolean("taskbar-floating", false);
    await away();
    return (barBlocked && appIgnored && cornerPicked && cornerHover && cornerClicks === 1) ||
        JSON.stringify({barBlocked, appIgnored, cornerPicked, cornerHover, cornerClicks});' "floating+corner"
check 'const {Gio} = imports.gi;
    const state = global.testEdgeMag;
    const settings = ext._settings;
    state.indicator.destroy();
    const keys = [
        "panel-position", "taskbar-floating", "panel-autohide-enabled", "tray-overflow-enabled",
        "show-desktop-button-visible", "show-desktop-button-extend-to-corner", "show-desktop-peek",
        "start-button-follow-app-alignment", "windows-start-menu-enabled", "icon-edge-padding", "panel-button-padding",
        "animate-appicon-hover-animation-type", "animate-appicon-hover-animation-zoom",
        "animate-appicon-hover-animation-travel", "app-folder-hover-action", "app-folder-left-click-action",
        "style-library", "style-assignments",
    ];
    settings.set_string("panel-position", "left");
    for (const key of keys)
        settings.reset(key);
    settings.set_string("panel-position", "bottom");
    for (const key of keys)
        settings.reset(key);
    settings.set_strv("taskbar-app-folders", state.folders);
    global.settings.set_strv("favorite-apps", state.favorites);
    new Gio.Settings({schema_id: "org.gnome.desktop.interface"}).set_boolean("enable-hot-corners", state.hotCorners);
    state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.from[0], state.from[1]);
    delete global.testEdgeMag;
    return true;'
sleep 0.8
toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# The notification badge border keeps its configured on-screen width while
# icons scale during taskbar hover (Magnify, Simple), folder popup hover,
# attention and click animations, while the badge itself still scales.
echo "Check that the notification badge border does not scale during animations"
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
echo "Check that a shadowed icon stays as sharp as a plain one under Magnify"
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
python3 -I - "$OUT_DIR" $plain_box <<'PY' || exit 1
import sys
from PIL import Image
out = sys.argv[1]
x1, y1, x2, y2 = map(int, sys.argv[2:])
plain = Image.open(f'{out}/sharp-plain.png').convert('RGB')
# The middle half of the zoomed Calculator icon is its opaque body, full of
# sharp key edges; the shadow lies below it and never shows there.
inset = (x2 - x1) // 4
inner = [(x, y) for x in range(x1 + inset, x2 - inset) for y in range(y1 + inset, y2 - inset)]
# Just outside the icon box, above the bar, the shadow darkens the wallpaper.
ring = [(x, y) for x in range(x1, x2) for y in range(y1 - 6, y1 - 1)]
diff = lambda a, b, p: max(abs(c - d) for c, d in zip(a.getpixel(p), b.getpixel(p)))
for name in ('weight1', 'weight0'):
    shadowed = Image.open(f'{out}/sharp-{name}.png').convert('RGB')
    inside = [diff(plain, shadowed, p) for p in inner]
    worst, mean = max(inside), sum(inside) / len(inside)
    shown = sum(diff(plain, shadowed, p) for p in ring) / len(ring)
    print(f'{name}: inside the icon max {worst}, mean {mean:.2f}; shadow beside it {shown:.2f}')
    if worst > 6 or shown < 1:
        sys.exit(f'The {name} shadow changed the zoomed icon (max {worst}, mean {mean:.2f}) or did not show ({shown:.2f})')
PY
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
echo "Check that a folder icon shows the icon shadow in every arrangement"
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
python3 -I - "$OUT_DIR" "${folder_boxes[@]}" <<'PY' || exit 1
import sys
from PIL import Image
failed = []
for entry in sys.argv[2:]:
    style, *box = entry.split()
    x1, y1, x2, y2 = map(int, box)
    image = Image.open(f'{sys.argv[1]}/folder-shadow-{style}.png').convert('RGB')
    # Red shadow pixels in and up to 5 px around the folder icon; the member
    # icons (Calculator, Text Editor, the test apps) have no pure red.
    red = sum(1 for x in range(x1 - 5, x2 + 5) for y in range(y1 - 5, y2 + 5)
              if (lambda r, g, b: r > 170 and g < 70 and b < 70)(*image.getpixel((x, y))))
    print(f'{style}: {red} shadow pixels')
    if red < 40:
        failed.append(f'{style} ({red})')
if failed:
    sys.exit(f'Folder icons without their shadow: {", ".join(failed)}')
PY
check 'const state = global.testFolderShadow;
    ext._core.taskbarController.getAppFolderModel().removeFolder(state.id);
    for (const key of ["app-folder-icon-cutout", "app-folder-icon-style", "style-library", "style-assignments"])
        ext._settings.reset(key);
    global.settings.set_strv("favorite-apps", state.favorites);
    delete global.testFolderShadow;
    return true;'
sleep 0.5

# The volume bubble of a preview media strip opens from its button, and a press
# on its slider changes the volume and leaves it open. The bubble lies outside
# the preview menu, so a folder popup whose member owns the preview took the
# press for one outside and closed itself, the preview and the bubble.
echo "Check that the preview volume slider takes a press"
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

# With Midnight Glass a focused app button draws Glass over the blur of the
# bar. The Glass repair of partial redraws and the blur shapes' repair set
# each other off, so the stage was redrawn in every frame (135 frames in 3 s)
# while nothing changed. The repairs are now redrawn together and ignore the
# frames they cause (src/shared/partialRedrawRepair.js).
echo "Check that Midnight Glass leaves the stage still while nothing changes"
toggle EnableExtension 1
gnome-text-editor >/dev/null 2>&1 &
editor=$!
wait_for_drawn_window
check 'const {Clutter, Cogl, Gio, GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    // The GLSL snippets made from here on, by source (see the check of
    // enabling again at the end).
    const snippetNew = Cogl.Snippet.new;
    const snippets = new Map();
    Cogl.Snippet.new = (hook, declarations, source) => {
        const key = `${declarations}${source}`;
        snippets.set(key, (snippets.get(key) ?? 0) + 1);
        return snippetNew.call(Cogl.Snippet, hook, declarations, source);
    };
    const state = global.testStill = {desktop, hotCorners: desktop.get_boolean("enable-hot-corners"),
        snippetNew, snippets,
        blink: desktop.get_boolean("cursor-blink"),
        pointer: global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)};
    desktop.set_boolean("enable-hot-corners", false);
    desktop.set_boolean("cursor-blink", false);
    Main.overview.hide();
    state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
    import(extension.dir.get_child("src/shared/styles.js").get_uri()).then(styles => {
        state.styles = styles;
        const ref = styles.builtinSetRef("midnight");
        const library = styles.parseLibrary(ext._settings.get_string("style-library"));
        styles.applySet(ext._settings, ref, styles.librarySet(library, ref));
        state.applied = true;
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 1
check 'const state = global.testStill;
    global.display.get_tab_list(0, null)[0]?.activate(global.get_current_time());
    return state.applied === true || String(state.error);'
sleep 2
# Counts the frames the stage paints in 3 s.
still_frames() {
    check 'const state = global.testStill;
        state.frames = 0;
        state.paintId = global.stage.connect("after-paint", () => state.frames++);
        return true;'
    sleep 3
    check 'const state = global.testStill;
        global.stage.disconnect(state.paintId);
        return true;'
    local frames
    frames=$(shell_eval 'global.testStill.frames')
    echo "Frames painted in 3 s, $1: $frames"
    [[ $frames =~ \'([0-9]+)\' ]] && ((BASH_REMATCH[1] <= 5)) ||
        { echo "Failed: the stage kept redrawing, $1: $frames" >&2; exit 1; }
}
check "$glass_materials
    return (global.display.focus_window && materials.some(effect => effect.strength === 1)) ||
        JSON.stringify([String(global.display.focus_window), materials.map(effect => effect.strength)]);"
still_frames "focused window, pointer away"
# Magnify sweeps over the bar keep the blur shapes redrawn in full in every
# frame: no shape is drawn from a partial redraw (the frame before shows in
# the blur as jumping lines).
check 'const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testStill;
    import(extension.dir.get_child("src/panel/nativeBlurClipEffect.js").get_uri()).then(module => {
        state.clip = module;
    }).catch(error => {
        state.error = String(error);
    });
    return true;'
sleep 0.3
check 'const {GLib} = imports.gi;
    const state = global.testStill;
    if (!state.clip)
        return String(state.error);
    const items = ext._core.taskbarController.getOrderedApplicationItems().filter(item => item.mapped);
    const [left, top] = items[0].get_transformed_position();
    const [last] = items[items.length - 1].get_transformed_position();
    const [width, height] = items[items.length - 1].get_transformed_size();
    const y = top + height / 2;
    const from = left + 1;
    const to = last + width - 1;
    state.partial = state.clip.partialShapeRedraws();
    state.sweep = {done: false, steps: 0};
    const step = (index, total, start, end) => new Promise(resolve => {
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), start + (end - start) * index / total, y);
        state.sweep.steps++;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
    (async () => {
        for (const [start, end] of [[from, to], [to, from]]) {
            for (let index = 0; index <= 90; index++)
                await step(index, 90, start, end);
        }
        state.sweep.done = true;
    })();
    return items.length >= 2 || items.length;'
for ((attempt=0; attempt<150; attempt++)); do
    [[ $(shell_eval 'global.testStill.sweep.done') == "(true, 'true')" ]] && break
    sleep 0.1
done
sleep 0.6
check 'const state = global.testStill;
    const partial = state.clip.partialShapeRedraws() - state.partial;
    return (state.sweep.done && state.sweep.steps === 182 && partial === 0) ||
        JSON.stringify([state.sweep, partial]);'
# The pointer resting on an app button keeps its Magnify clone, whose host
# holds the blur of the clone's highlight: the repair of that blur used to
# count as a change of the clones and hold the repairs forever.
check 'const {GLib} = imports.gi;
    const state = global.testStill;
    const item = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped)[0];
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    state.item = item;
    for (let i = 0; i < 4; i++)
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2 + i, y + height / 2);
    return true;'
sleep 2.5
check 'const {pointer, item} = global.testStill;
    const [x, y] = global.get_pointer();
    const [left, top] = item.get_transformed_position();
    return (item.hover && x >= left && y >= top) || JSON.stringify([item.hover, x, y, left, top]);'
still_frames "pointer resting on an app button"
# The Glass backdrop copy changes size in every frame of a Magnify zoom.
# Its texture grows in steps and is kept while the copy fits, instead of a
# new texture and framebuffer in each frame (about 10 per hover before).
# The blur surface of a highlight is parked when the highlight hides and
# shown again by its next hover, through the new clone (a new surface with
# its actors, effects and about 25 signal connections in every hover before).
# The effects keep a pipeline for each pass instead of copying one in every
# paint (about 45 copies per hover before).
check 'const {Cogl, GLib} = imports.gi;
    const extension = Main.extensionManager.lookup("'"$UUID"'");
    const state = global.testStill;
    const items = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped);
    const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    state.hovers = {done: false, count: 0};
    Promise.all(["src/shared/highlightEffectPaint.js", "src/panel/highlightBlurSurface.js"].map(path =>
        import(extension.dir.get_child(path).get_uri()))).then(async ([paint, blur]) => {
        state.textures = paint.backdropTextureCount();
        // The blur surfaces the highlights make (not those of tooltips and
        // previews, which the hovers open too).
        const prototype = blur.HighlightBlurSurface.prototype;
        const enable = prototype.enable;
        state.surfaces = 0;
        prototype.enable = function () {
            state.surfaces++;
            return enable.call(this);
        };
        const copy = Cogl.Pipeline.prototype.copy;
        state.copies = 0;
        Cogl.Pipeline.prototype.copy = function () {
            state.copies++;
            return copy.call(this);
        };
        for (let hover = 0; hover < 50; hover++) {
            const item = items[hover % items.length];
            const [x, y] = item.get_transformed_position();
            const [width, height] = item.get_transformed_size();
            state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            await wait(350);
            state.hovers.count++;
        }
        state.textures = paint.backdropTextureCount() - state.textures;
        prototype.enable = enable;
        Cogl.Pipeline.prototype.copy = copy;
        state.hovers.done = true;
    }).catch(error => {
        state.error = String(error);
        state.hovers.done = true;
    });
    return items.length >= 2 || items.length;'
for ((attempt=0; attempt<600; attempt++)); do
    [[ $(shell_eval 'global.testStill.hovers.done') == "(true, 'true')" ]] && break
    sleep 0.1
done
echo "Backdrop textures made in 50 hovers: $(shell_eval 'global.testStill.textures')"
echo "Blur surfaces made in 50 hovers: $(shell_eval 'global.testStill.surfaces')"
echo "Pipelines copied in 50 hovers: $(shell_eval 'global.testStill.copies')"
check 'const state = global.testStill;
    return (!state.error && state.hovers.count === 50 && state.textures <= 100 && state.surfaces <= 8 &&
        state.copies <= 250) ||
        JSON.stringify([state.error, state.hovers.count, state.textures, state.surfaces, state.copies]);'
# A parked surface is out of the stage and holds no repairs, so the stage
# stays still, and it goes after 10 s unused.
parked_surfaces='const parked = ext._core.taskbarController.getOrderedApplicationItems()
        .flatMap(item => [...item._taskbarHighlightBlur?._parked?.keys() ?? []]);'
check 'global.testStill.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 300);
    return true;'
sleep 1
check "$parked_surfaces
    return (parked.length > 0 && parked.every(surface => !surface.actor.get_parent() &&
        !surface._clipEffect && !surface._damageEffect)) ||
        JSON.stringify(parked.map(surface => [Boolean(surface.actor.get_parent()), Boolean(surface._clipEffect)]));"
still_frames "pointer away, blur surfaces parked"
sleep 8
check "$parked_surfaces
    return parked.length === 0 || parked.length;"
# Cogl finds a program by its snippet objects: effects made again with new
# snippets of the same GLSL compiled it again, and each time counted as one
# more program (Cogl warned of over 50 programs in the suite). A source keeps
# its snippet while the extension is enabled; disabling it lets go of what
# enabling made: the snippets, the effects with their pipelines and the
# parked blur surfaces.
hover_first='const {GLib} = imports.gi;
    const item = ext._core.taskbarController.getOrderedApplicationItems().filter(actor => actor.mapped)[0];
    const [x, y] = item.get_transformed_position();
    const [width, height] = item.get_transformed_size();
    global.testStill.pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
    return true;'
check "$hover_first"
sleep 1
check 'global.testStill.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 300);
    return true;'
sleep 1
check "$parked_surfaces
    global.testStill.parked = parked;
    return parked.length > 0 || parked.length;"
toggle DisableExtension 2
check 'const state = global.testStill;
    const counts = [...state.snippets.values()];
    state.enabledSnippets = new Map(state.snippets);
    state.snippets.clear();
    const effects = [];
    const visit = actor => {
        for (const effect of actor.get_effects()) {
            if (effect.get_name()?.startsWith("simple-taskbar"))
                effects.push(effect.get_name());
        }
        actor.get_children().forEach(visit);
    };
    visit(global.stage);
    const parked = state.parked.filter(surface => surface.actor !== null).length;
    delete state.parked;
    return (counts.length > 0 && counts.every(count => count === 1) && !effects.length && !parked) ||
        JSON.stringify([counts, effects, parked]);'
toggle EnableExtension 1
sleep 1
check "$hover_first"
sleep 1
check "$glass_materials
    const {Cogl, GLib} = imports.gi;
    const state = global.testStill;
    state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), 640, 300);
    Cogl.Snippet.new = state.snippetNew;
    const counts = [...state.snippets.values()];
    const again = [...state.snippets.keys()].every(key => state.enabledSnippets.has(key));
    return (materials.some(effect => effect.paints > 0) && counts.length > 0 && again &&
        counts.every(count => count === 1)) ||
        JSON.stringify([materials.map(effect => effect.paints), counts, again]);"
check 'const state = global.testStill;
    const settings = ext._settings;
    for (const key of state.styles.carriedKeys(settings)) {
        if (settings.get_user_value(key))
            settings.reset(key);
    }
    for (const key of ["style-library", "style-assignments"])
        settings.reset(key);
    state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
    state.desktop.set_boolean("cursor-blink", state.blink);
    delete global.testStill;
    return true;'
kill "$editor"
wait "$editor" 2>/dev/null || :

echo "Check that app grid pinned apps redisplays only when the filter changes the grid"
check 'const {Shell} = imports.gi;
    const appDisplay = Main.overview._overview.controls._appDisplay;
    if (!appDisplay._appInfoList)
        appDisplay._redisplay();
    const appInfo = Shell.AppSystem.get_default().get_installed().find(info =>
        info.should_show() &&
        (!appDisplay._parentalControlsManager || appDisplay._parentalControlsManager.shouldShowApp(info))
    );
    if (!appInfo)
        return "No installed visible app";
    const appId = appInfo.get_id();
    const savedFavorites = global.settings.get_strv("favorite-apps");
    const savedMode = ext._settings.get_string("app-grid-pinned-apps-mode");
    const savedFolders = ext._settings.get_strv("taskbar-app-folders");
    const origRedisplay = appDisplay._redisplay.bind(appDisplay);
    const state = global.testPinnedGrid = {
        appId,
        savedFavorites,
        savedMode,
        savedFolders,
        origRedisplay,
        redisplays: 0,
        shownInGrid: id => appDisplay._items.has(id) ||
            (appDisplay._folderIcons ?? []).some(icon => icon.getAppIds().includes(id)),
    };
    appDisplay._redisplay = function (...args) {
        state.redisplays++;
        return origRedisplay(...args);
    };
    ext._settings.set_strv("taskbar-app-folders", []);
    ext._settings.set_string("app-grid-pinned-apps-mode", "folders");
    global.settings.set_strv("favorite-apps", [appId]);
    state.redisplays = 0;
    return !state.shownInGrid(appId) || "Pinned app already shown in empty folders mode";'
for ((i=0; i<3; i++)); do
    toggle DisableExtension 2
    toggle EnableExtension 1
done
check 'const state = global.testPinnedGrid;
    return (state.redisplays === 0 && !state.shownInGrid(state.appId)) ||
        JSON.stringify([state.redisplays, state.shownInGrid(state.appId)]);'
check 'const state = global.testPinnedGrid;
    ext._settings.set_string("app-grid-pinned-apps-mode", "always");
    const afterAlways = [state.redisplays, state.shownInGrid(state.appId)];
    state.beforeRebuild = state.redisplays;
    state.prevController = ext._appGridPinnedApps;
    ext._queueRebuild();
    return (afterAlways[0] === 1 && afterAlways[1]) || JSON.stringify(afterAlways);'
sleep 0.5
check 'const state = global.testPinnedGrid;
    const rebuilt = ext._appGridPinnedApps && ext._appGridPinnedApps !== state.prevController;
    const afterRebuild = [rebuilt, state.redisplays - state.beforeRebuild, state.shownInGrid(state.appId)];
    ext._settings.set_string("app-grid-pinned-apps-mode", "never");
    const afterNever = [state.redisplays - state.beforeRebuild, state.shownInGrid(state.appId)];
    const folder = "simple-taskbar-folder:" + JSON.stringify({id: "f6-test", name: "Test", apps: [state.appId]});
    ext._settings.set_strv("taskbar-app-folders", [folder]);
    ext._settings.set_string("app-grid-pinned-apps-mode", "folders");
    const afterFolderOn = state.shownInGrid(state.appId);
    ext._settings.set_strv("taskbar-app-folders", []);
    const afterFolderOff = state.shownInGrid(state.appId);
    ext._settings.set_string("app-grid-pinned-apps-mode", "always");
    const beforeDisable = state.shownInGrid(state.appId);
    return (afterRebuild[0] && afterRebuild[1] === 0 && afterRebuild[2] &&
        afterNever[0] === 1 && !afterNever[1] && afterFolderOn && !afterFolderOff && beforeDisable) ||
        JSON.stringify({afterRebuild, afterNever, afterFolderOn, afterFolderOff, beforeDisable});'
toggle DisableExtension 2
shell_eval '(() => {
    const state = global.testPinnedGrid;
    return !state.shownInGrid(state.appId);
})()' | grep -Fx "(true, 'true')"
toggle EnableExtension 1
check 'const state = global.testPinnedGrid;
    const restoredOnEnable = state.shownInGrid(state.appId);
    const appDisplay = Main.overview._overview.controls._appDisplay;
    appDisplay._redisplay = state.origRedisplay;
    ext._settings.set_string("app-grid-pinned-apps-mode", state.savedMode);
    ext._settings.set_strv("taskbar-app-folders", state.savedFolders);
    global.settings.set_strv("favorite-apps", state.savedFavorites);
    delete global.testPinnedGrid;
    return restoredOnEnable || "Pinned app not restored on re-enable";'

echo "Check button release, fullscreen reveal and tooltip without polling timers"
check 'const {Clutter, Gio, GLib} = imports.gi;
    const desktop = new Gio.Settings({schema_id: "org.gnome.desktop.interface"});
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const origTimeout = GLib.timeout_add;
    const counts = {button: 0, fullscreen: 0, tooltip: 0};
    GLib.timeout_add = function (...args) {
        const stack = new Error().stack ?? "";
        if (stack.includes("panelButtonStateStyle.js"))
            counts.button++;
        if (stack.includes("panelFullscreenRevealController.js"))
            counts.fullscreen++;
        if (stack.includes("taskbarTooltipController.js"))
            counts.tooltip++;
        return origTimeout.apply(GLib, args);
    };
    const moveTo = (tx, ty) => {
        for (let i = 0; i < 6; i++)
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), tx, ty);
    };
    const button = Main.panel.statusArea.dateMenu;
    global.testPolling = {
        desktop,
        hotCorners: desktop.get_boolean("enable-hot-corners"),
        savedAutohide: ext._settings.get_boolean("panel-autohide-enabled"),
        savedStart: ext._settings.get_boolean("windows-start-menu-enabled"),
        savedHover: ext._settings.get_string("application-hover-action"),
        savedAnim: ext._settings.get_string("animate-appicon-hover-animation-type"),
        savedCombine: ext._settings.get_string("combine-app-buttons-mode"),
        savedFavs: global.settings.get_strv("favorite-apps"),
        pointer,
        origTimeout,
        counts,
        moveTo,
        button,
    };
    desktop.set_boolean("enable-hot-corners", false);
    ext._settings.set_boolean("panel-autohide-enabled", false);
    ext._settings.set_string("combine-app-buttons-mode", "always");
    return true;'
sleep 0.3
check 'const state = global.testPolling;
    const [bx, by] = state.button.get_transformed_position();
    const [bw, bh] = state.button.get_transformed_size();
    state.bx = bx + bw / 2;
    state.by = by + bh / 2;
    state.moveTo(state.bx, state.by);
    return true;'
sleep 0.2
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    return true;'
sleep 0.15
check 'const state = global.testPolling;
    const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
    const pressedAfterDown = tracker.isPressed(state.button);
    const timersWhileHeld = state.counts.button;
    state.moveTo(640, 360);
    return (pressedAfterDown && timersWhileHeld === 0) ||
        JSON.stringify({pressedAfterDown, timersWhileHeld});'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    return true;'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
    const pressedAfterOutsideRelease = tracker.isPressed(state.button);
    state.button.menu?.close?.(false);
    state.moveTo(state.bx, state.by);
    return (!pressedAfterOutsideRelease && state.counts.button === 0) ||
        JSON.stringify({pressedAfterOutsideRelease, buttonTimers: state.counts.button});'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    return true;'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
    const pressedSecondDown = tracker.isPressed(state.button);
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    return pressedSecondDown || "Button not pressed on second down";'
sleep 0.15
check 'const state = global.testPolling;
    const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
    const pressedAfterInsideRelease = tracker.isPressed(state.button);
    state.button.menu?.close?.(false);
    state.moveTo(640, 360);
    return (!pressedAfterInsideRelease && state.counts.button === 0) ||
        JSON.stringify({pressedAfterInsideRelease, buttonTimers: state.counts.button});'
# 2. PanelFullscreenRevealController: no timer while Start menu is open over fullscreen,
#    hides when dismissed by clicking outside or after closing and clicking outside.
check 'global.testPolling.beforeWins = new Set(global.display.get_tab_list(0, null).map(w => w.get_id()));
    return true;'
gnome-text-editor >/dev/null 2>&1 &
f8_editor=$!
for ((attempt=0; attempt<200; attempt++)); do
    [[ $(shell_eval 'global.display.get_tab_list(0, null).some(w => !global.testPolling.beforeWins.has(w.get_id()))') == "(true, 'true')" ]] && break
    sleep 0.1
done
check 'const win = global.display.get_tab_list(0, null).find(w => !global.testPolling.beforeWins.has(w.get_id()));
    if (!win)
        return "No window for fullscreen test";
    ext._settings.set_boolean("windows-start-menu-enabled", true);
    win.make_fullscreen();
    global.testPolling.win = win;
    return true;'
for ((attempt=0; attempt<100; attempt++)); do
    [[ $(shell_eval 'Main.layoutManager.primaryMonitor.inFullscreen') == "(true, 'true')" ]] && break
    sleep 0.1
done
check 'ext._core.startButtonController.toggleStartMenu();
    return true;'
sleep 0.3
check 'const state = global.testPolling;
    const autoHide = ext._primaryPanelController._autoHideController;
    const fs = autoHide._fullscreenRevealController;
    const menuOpen = ext._core.startButtonController.menuIsOpen;
    const held = fs.visibilityHeld;
    const visible = Main.layoutManager.panelBox.visible;
    const timersWhileBlocked = state.counts.fullscreen;
    state.moveTo(100, 200);
    return (menuOpen && held && visible && timersWhileBlocked === 0) ||
        JSON.stringify({menuOpen, held, visible, timersWhileBlocked});'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    return true;'
sleep 0.1
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    return true;'
sleep 0.4
check 'const state = global.testPolling;
    const autoHide = ext._primaryPanelController._autoHideController;
    const fs = autoHide._fullscreenRevealController;
    const afterOutside = {
        menuOpen: ext._core.startButtonController.menuIsOpen,
        held: fs.visibilityHeld,
        visible: Main.layoutManager.panelBox.visible,
        timers: state.counts.fullscreen,
    };
    // Also test closing the menu without clicking outside, then clicking outside.
    ext._core.startButtonController.toggleStartMenu();
    return (!afterOutside.menuOpen && !afterOutside.held && !afterOutside.visible &&
        afterOutside.timers === 0) || JSON.stringify(afterOutside);'
sleep 0.3
check 'const state = global.testPolling;
    const fs = ext._primaryPanelController._autoHideController._fullscreenRevealController;
    const timersWhileMenuOpen = state.counts.fullscreen;
    ext._core.startButtonController.closeMenus();
    const stillHeld = fs.visibilityHeld;
    // Re-opening the menu stops the unblocked watch again.
    ext._core.startButtonController.toggleStartMenu();
    const watchStoppedWhileBlocked = fs._fullscreenWatchId === 0;
    ext._core.startButtonController.closeMenus();
    state.moveTo(100, 200);
    return (timersWhileMenuOpen === 0 && stillHeld && watchStoppedWhileBlocked) ||
        JSON.stringify({timersWhileMenuOpen, stillHeld, watchStoppedWhileBlocked});'
sleep 0.15
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    return true;'
sleep 0.1
check 'const {Clutter, GLib} = imports.gi;
    const state = global.testPolling;
    state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    return true;'
sleep 0.3
check 'const state = global.testPolling;
    const fs = ext._primaryPanelController._autoHideController._fullscreenRevealController;
    const hidden = !fs.visibilityHeld && !Main.layoutManager.panelBox.visible && fs._fullscreenWatchId === 0;
    state.win.unmake_fullscreen();
    return hidden || JSON.stringify([fs.visibilityHeld, Main.layoutManager.panelBox.visible, fs._fullscreenWatchId]);'
kill "$f8_editor"
wait "$f8_editor" 2>/dev/null || :
# 3. TaskbarTooltipController: no repeating timer while pointer rests in Magnify bounds,
#    hides after pointer moves away.
check 'global.settings.set_strv("favorite-apps", ["org.gnome.Calculator.desktop"]);
    ext._settings.set_string("application-hover-action", "show-tooltip");
    ext._settings.set_string("animate-appicon-hover-animation-type", "magnify");
    return true;'
for ((attempt=0; attempt<30; attempt++)); do
    ready=$(shell_eval "(() => {
        const {GLib} = imports.gi;
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        const state = global.testPolling;
        const item = ext._core.taskbarController.getOrderedApplicationItems().find(actor => actor.mapped);
        if (!item)
            return false;
        state.item = item;
        const [ix, iy] = item.get_transformed_position();
        const [iw, ih] = item.get_transformed_size();
        state.pointer.notify_absolute_motion(GLib.get_monotonic_time(), ix + iw / 2 + ($attempt % 4), iy + ih / 2);
        return ext._core.taskbarController.isPointerInMagnifyBounds() &&
            ext._core.windowPreviews._taskbarItemAtPointer() === item;
    })()")
    [[ $ready == "(true, 'true')" ]] && break
    sleep 0.1
done
check 'const state = global.testPolling;
    const tooltips = ext._core.windowPreviews._tooltipController;
    tooltips._setTooltipItem(state.item);
    tooltips._showTooltip(state.item);
    state.counts.tooltip = 0;
    tooltips.scheduleClose();
    const inMagnify = ext._core.taskbarController.isPointerInMagnifyBounds();
    const atPointer = ext._core.windowPreviews._taskbarItemAtPointer() === state.item;
    const timersAtRest = state.counts.tooltip;
    const visibleAtRest = Boolean(tooltips._appTooltip?.visible);
    return (inMagnify && atPointer && visibleAtRest && timersAtRest === 0) ||
        JSON.stringify({inMagnify, atPointer, visibleAtRest, timersAtRest});'
sleep 0.5
check 'const state = global.testPolling;
    const tooltips = ext._core.windowPreviews._tooltipController;
    const stillVisible = Boolean(tooltips._appTooltip?.visible) && tooltips.item === state.item;
    const timersAfterWait = state.counts.tooltip;
    state.moveTo(640, 360);
    return (stillVisible && timersAfterWait === 0) ||
        JSON.stringify({stillVisible, timersAfterWait});'
sleep 0.6
check 'const {GLib} = imports.gi;
    const state = global.testPolling;
    const tooltips = ext._core.windowPreviews._tooltipController;
    const hiddenAfterLeave = !tooltips._appTooltip?.visible && !tooltips.item;
    GLib.timeout_add = state.origTimeout;
    ext._settings.set_boolean("panel-autohide-enabled", state.savedAutohide);
    ext._settings.set_boolean("windows-start-menu-enabled", state.savedStart);
    ext._settings.set_string("application-hover-action", state.savedHover);
    ext._settings.set_string("animate-appicon-hover-animation-type", state.savedAnim);
    ext._settings.set_string("combine-app-buttons-mode", state.savedCombine);
    global.settings.set_strv("favorite-apps", state.savedFavs);
    state.desktop.set_boolean("enable-hot-corners", state.hotCorners);
    state.moveTo(640, 300);
    delete global.testPolling;
    return hiddenAfterLeave || JSON.stringify([tooltips._appTooltip?.visible, Boolean(tooltips.item)]);'

toggle DisableExtension 2
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]

# Moving diagonally from an icon to its open preview crosses the neighbour
# icon. The switch waits while the pointer heads into the box
# (src/taskbar/windowPreviewController.js:scheduleSwitch, upstream 767c2c2e);
# before, the neighbour took over at once or, without windows, closed the
# preview. Resting on the neighbour or moving along the bar still switches or
# closes at once.
echo "Check that window previews stay open while the pointer heads for them"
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

# A Wayland window joins the tab list before it draws, with a 0×0 actor that
# gives no preview. Hovering its icon then opened nothing until the pointer
# entered again; the preview now opens once the window draws
# (src/taskbar/windowPreviewController.js:_waitForFirstDraw).
echo "Check that hovering the icon of a window that has not drawn opens its preview once it draws"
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
echo "Check that an open preview adds a new window of its app once it draws"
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

echo "Check typing, saving and leaving the Set Name entry"
shell_lib=${SHELL_LIBDIR:-/usr/lib64/gnome-shell}
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/setName.js

echo "Check that editing the set in use reaches the desktop"
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/styleGroups.js

echo "Check the animation folds of the folder popup and the taskbar"
LC_ALL=C.UTF-8 GSETTINGS_BACKEND=memory GI_TYPELIB_PATH="$shell_lib/girepository-1.0" \
    LD_LIBRARY_PATH="$shell_lib" gjs -m tests/animationPrefs.js
