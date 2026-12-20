# SPDX-License-Identifier: GPL-2.0-or-later
allocation_owners() {
    test "Check allocation owners after disable"
    shell_stats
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
            wait_until 'return !!ext._primaryPanelController &&
                ext._primaryPanelController !== global.testOwners[0].deref();'
        fi
        toggle DisableExtension 2
    done
    sleep 0.5  # settle
    for pass in 1 2 3; do
        shell_eval '(imports.system.gc(), true)'
    done
    check 'const retained = global.testOwners.filter(ref => ref.deref()).length;
        delete global.testOwners;
        return retained === 0 || "Retained owners: " + retained;'
    shell_stats
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

style_subscriptions() {
    test "Check style subscriptions and disconnection"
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
    test "Check that a highlight losing its blur while it waits for a width leaves no stage handler"
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const module = await import(extension.dir.get_child("src/panel/highlightBlur.js").get_uri());
        const target = new imports.gi.St.Widget({width: 40, height: 40,
            style: "background-color: rgba(255, 0, 0, 0.5);"});
        Main.uiGroup.add_child(target);
        const blur = new module.HighlightBlur({settings: ext._settings, targets: [target]});
        blur.setTargetOverride(target, {enabled: false, radius: 8, mode: "dynamic"});
        blur.enable();
        global.testWaiting = {target, blur};
        return true;'
    # The target is laid out (and the sync blur.enable queued has run) before it
    # is laid out anew.
    wait_until 'return global.testWaiting.target.has_allocation();'
    check 'const {target, blur} = global.testWaiting;
        target.width = 0;
        blur.setTargetOverride(target, {enabled: true, radius: 8, mode: "dynamic"});
        blur._sync();
        const waited = blur._waiting.has(target) && blur._afterUpdateId !== 0;
        blur.setTargetOverride(target, {enabled: false, radius: 8, mode: "dynamic"});
        blur._sync();
        global.testWaiting.waited = waited;
        return waited || "the highlight did not wait";'
    # Stage updates pass: a handler left behind would still be connected.
    sleep 0.3  # settle
    check 'const {target, blur, waited} = global.testWaiting;
        const result = [waited, blur._waiting.size, blur._afterUpdateId, target.width];
        blur.destroy();
        target.destroy();
        delete global.testWaiting;
        return (waited && result[1] === 0 && result[2] === 0) || JSON.stringify(result);'
}

style_shadows_disable() {
    test "Check that disabling takes back style shadows from shell actors"
    toggle EnableExtension 1
    check "$(js style_shadows_disable_1)"
    sleep 1  # settle
    check 'Main.panel.statusArea.dateMenu.set_hover(true);
        Main.panel.statusArea.quickSettings.menu.open(false);
        return true;'
    sleep 1  # settle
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
}

settings_disposal() {
    # A Gio.Settings the extension dropped was finalized by the garbage
    # collector, often on a GJS helper thread, whose dispose took the settings
    # backend lock under the GJS toggle queue lock; the dconf worker takes them
    # in the other order, and Shell hung for good. Disabling the extension now
    # disposes every settings object it made, on the main thread, so none is
    # left to the collector with its watch on the backend.
    test "Check that disabling the extension disposes every settings object it made"
    check "$(js settings_disposal_1)"
    toggle EnableExtension 1
    check_async "$(js settings_disposal_2)"
    toggle DisableExtension 2
    check "$(js settings_disposal_3)"
}

shutdown_enabled() {
    # Shell shutdown (a logout) destroys the panel and the chrome while the
    # extension stays enabled, then runs a last main loop, which still ran
    # the extension's queued idles, laters and Magnify frames: they reached
    # the disposed panel, tooltip and taskbar and logged Gjs-CRITICAL, and a
    # window preview closed by its destroyed button destroyed its anchor
    # again. This runs last and leaves the extension enabled with Midnight
    # Glass, a tooltip and a window preview shown, so the shutdown that ends
    # the session goes through that teardown; tests/run.sh fails on any
    # CRITICAL it logs. The editor goes with the session.
    test "Check that Shell shutting down with the extension enabled leaves it nothing queued on destroyed actors"
    toggle EnableExtension 1
    gnome-text-editor >/dev/null 2>&1 &
    wait_for_drawn_window
    check_async "$(js shutdown_enabled_1)"
}
