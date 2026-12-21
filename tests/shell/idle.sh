# SPDX-License-Identifier: GPL-2.0-or-later
still_stage() {
    # With Dark Acrylic drawing Glass (still_stage_1) a focused app button
    # draws Glass over the blur of the bar. The Glass repair of partial
    # redraws and the blur shapes' repair set each other off, so the stage was
    # redrawn in every frame (135 frames in 3 s) while nothing changed. The
    # repairs are now redrawn together and ignore the frames they cause
    # (src/shared/partialRedrawRepair.js).
    test "Check that Dark Acrylic with Glass leaves the stage still while nothing changes"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    editor=$!
    wait_for_drawn_window
    check "$(js still_stage_1)"
    sleep 1  # settle
    check 'const state = global.testStill;
        global.display.get_tab_list(0, null)[0]?.activate(global.get_current_time());
        return state.applied === true || String(state.error);'
    sleep 2  # frames
    # Counts the frames the stage paints in 3 s.
    still_frames() {
        check 'const state = global.testStill;
            state.frames = 0;
            state.paintId = global.stage.connect("after-paint", () => state.frames++);
            return true;'
        sleep 3  # frames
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
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        global.testStill.clip = await import(extension.dir.get_child("src/panel/nativeBlurClipEffect.js").get_uri());
        return true;'
    check "$(js still_stage_2)"
    for ((attempt=0; attempt<150; attempt++)); do
        [[ $(shell_eval 'global.testStill.sweep.done') == "(true, 'true')" ]] && break
        sleep 0.1
    done
    sleep 0.6  # settle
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
    sleep 2.5  # timers
    check 'const {pointer, item} = global.testStill;
        const [x, y] = global.get_pointer();
        const [left, top] = item.get_transformed_position();
        return (item.hover && x >= left && y >= top) || JSON.stringify([item.hover, x, y, left, top]);'
    still_frames "pointer resting on an app button"
    # Under load the frames come more than 50 ms apart. The blur shapes counted
    # the frame their repair caused as a new change once 50 ms had passed and
    # repaired again, so the stage redrew in every frame for good (38 frames in
    # 3 s in a loaded gate run). Each paint is held up here to slow the frames.
    check 'const state = global.testStill;
        state.slowId = global.stage.connect("after-paint", () => imports.gi.GLib.usleep(70000));
        Main.panel.queue_redraw();
        return true;'
    sleep 1  # frames
    still_frames "frames 70 ms apart, pointer resting on an app button"
    check 'global.stage.disconnect(global.testStill.slowId);
        return true;'
    # The Glass backdrop copy changes size in every frame of a Magnify zoom.
    # Its texture grows in steps and is kept while the copy fits, instead of a
    # new texture and framebuffer in each frame (about 10 per hover before).
    # The blur surface of a highlight is parked when the highlight hides and
    # shown again by its next hover, through the new clone (a new surface with
    # its actors, effects and about 25 signal connections in every hover before).
    # The effects keep a pipeline for each pass instead of copying one in every
    # paint (about 45 copies per hover before).
    check "$(js still_stage_3)"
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
    sleep 1  # settle
    check "$parked_surfaces
        return (parked.length > 0 && parked.every(surface => !surface.actor.get_parent() &&
            !surface._clipEffect && !surface._damageEffect)) ||
            JSON.stringify(parked.map(surface => [Boolean(surface.actor.get_parent()), Boolean(surface._clipEffect)]));"
    still_frames "pointer away, blur surfaces parked"
    sleep 8  # timers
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
    sleep 1  # settle
    check 'global.testStill.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), 640, 300);
        return true;'
    sleep 1  # settle
    check "$parked_surfaces
        global.testStill.parked = parked;
        return parked.length > 0 || parked.length;"
    toggle DisableExtension 2
    check "$(js still_stage_4)"
    toggle EnableExtension 1
    sleep 1  # settle
    check "$hover_first"
    sleep 1  # settle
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

    test "Check that app grid pinned apps redisplays only when the filter changes the grid"
    check "$(js still_stage_5)"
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
    sleep 0.5  # settle
    check "$(js still_stage_6)"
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

    test "Check button release, fullscreen reveal and tooltip without polling timers"
    check "$(js still_stage_7)"
    sleep 0.3  # timers
    check 'const state = global.testPolling;
        const [bx, by] = state.button.get_transformed_position();
        const [bw, bh] = state.button.get_transformed_size();
        state.bx = bx + bw / 2;
        state.by = by + bh / 2;
        state.moveTo(state.bx, state.by);
        return true;'
    sleep 0.2  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return true;'
    sleep 0.15  # timers
    check 'const state = global.testPolling;
        const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
        const pressedAfterDown = tracker.isPressed(state.button);
        const timersWhileHeld = state.counts.button;
        state.moveTo(640, 360);
        return (pressedAfterDown && timersWhileHeld === 0) ||
            JSON.stringify({pressedAfterDown, timersWhileHeld});'
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        return true;'
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
        const pressedAfterOutsideRelease = tracker.isPressed(state.button);
        state.button.menu?.close?.(false);
        state.moveTo(state.bx, state.by);
        return (!pressedAfterOutsideRelease && state.counts.button === 0) ||
            JSON.stringify({pressedAfterOutsideRelease, buttonTimers: state.counts.button});'
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return true;'
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        const tracker = ext._primaryPanelController._buttonPaddingController._highlightLayer._pointerTracker;
        const pressedSecondDown = tracker.isPressed(state.button);
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        return pressedSecondDown || "Button not pressed on second down";'
    sleep 0.15  # timers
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
    sleep 0.3  # timers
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
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return true;'
    sleep 0.1  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        return true;'
    sleep 0.4  # timers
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
    sleep 0.3  # timers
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
    sleep 0.15  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        return true;'
    sleep 0.1  # timers
    check 'const {Clutter, GLib} = imports.gi;
        const state = global.testPolling;
        state.pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        return true;'
    sleep 0.3  # timers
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
    sleep 0.5  # timers
    check 'const state = global.testPolling;
        const tooltips = ext._core.windowPreviews._tooltipController;
        const stillVisible = Boolean(tooltips._appTooltip?.visible) && tooltips.item === state.item;
        const timersAfterWait = state.counts.tooltip;
        state.moveTo(640, 360);
        return (stillVisible && timersAfterWait === 0) ||
            JSON.stringify({stillVisible, timersAfterWait});'
    sleep 0.6  # timers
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
}
