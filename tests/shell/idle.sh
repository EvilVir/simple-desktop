# SPDX-License-Identifier: GPL-2.0-or-later
still_stage() {
    # With Midnight Glass a focused app button draws Glass over the blur of the
    # bar. The Glass repair of partial redraws and the blur shapes' repair set
    # each other off, so the stage was redrawn in every frame (135 frames in 3 s)
    # while nothing changed. The repairs are now redrawn together and ignore the
    # frames they cause (src/shared/partialRedrawRepair.js).
    test "Check that Midnight Glass leaves the stage still while nothing changes"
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
    check 'const {GLib} = imports.gi;
        const state = global.testStill;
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
    sleep 0.5  # settle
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

    test "Check button release, fullscreen reveal and tooltip without polling timers"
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
