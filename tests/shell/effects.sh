# SPDX-License-Identifier: GPL-2.0-or-later
glass_hovered() {
    test "Check that the Glass effect draws its material while hovered and None and disable take it away"
    toggle EnableExtension 1
    check 'global.glassRedirect = Main.panel.offscreen_redirect;
        global.surfaceEffect(ext._settings, "liquid-glass");
        ext._core.startButtonController.actor.set_hover(true);
        return true;'
    sleep 0.5  # settle
    # The backdrop is read below the panel, so its caching redirect is held.
    check 'const {ALWAYS, ON_IDLE} = imports.gi.Clutter.OffscreenRedirect;
        const effect = ext._core.startButtonController._hover.get_effect("simple-taskbar-glass-material");
        return (effect?.strength === 1 && !(Main.panel.offscreen_redirect & (ALWAYS | ON_IDLE))) ||
            JSON.stringify([effect?.strength, Main.panel.offscreen_redirect]);'
    # Glass draws through the base every Hover and Focus Effect shares: the
    # layer's effect is the base's, drawing the Glass module of the registry.
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const [paint, effects] = await Promise.all(["src/shared/highlightEffectPaint.js",
            "src/shared/highlightEffects/index.js"].map(path => import(extension.dir.get_child(path).get_uri())));
        const layer = ext._core.startButtonController._hover;
        const effect = paint.highlightEffectOn(layer);
        return (effect?.definition === effects.highlightEffect("liquid-glass") &&
            effect === layer.get_effect("simple-taskbar-glass-material")) || String(effect?.definition?.id);'
    check 'ext._core.startButtonController.actor.set_hover(false);
        return true;'
    sleep 0.5  # settle
    # The Normal state has no effect: the material fades out and is taken away.
    check 'return !ext._core.startButtonController._hover.get_effect("simple-taskbar-glass-material") &&
        Main.panel.offscreen_redirect === global.glassRedirect;'
    check 'global.surfaceEffect(ext._settings, null);
        return true;'
    sleep 0.5  # settle
    check "$glass_materials
        return materials.length === 0 || materials.length;"
    check 'global.surfaceEffect(ext._settings, "liquid-glass");
        ext._core.startButtonController.actor.set_hover(true);
        return true;'
    sleep 0.5  # settle
    toggle DisableExtension 2
    check "$glass_materials
        return (materials.length === 0 && Main.panel.offscreen_redirect === global.glassRedirect) || materials.length;"
    toggle EnableExtension 1
    check 'for (const key of ["style-library", "style-assignments"])
            ext._settings.reset(key);
        return true;'
    toggle DisableExtension 2
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}

highlight_restyle() {
    # St disposes every theme node when the theme changes. A highlight layer that
    # kept its node warned on each later restyle, which run.sh fails on.
    test "Check that highlight layers restyle after a theme change"
    check_async "$(js highlight_restyle_1)"
}

surface_effects() {
    # Glass is the material of the states of the elements that choose it: the
    # other panel buttons, window previews and Alt-Tab cards show it while
    # hovered, the tray items and Start menu items draw no effect, None takes
    # it away, and so does disable. In dock mode the elements keep their own.
    test "Check that Glass draws its material under the highlights of the bar in use"
    check "$(js surface_effects_1)"
    sleep 1  # settle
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
    sleep 0.6  # settle
    check "$glass_targets
        const result = Object.fromEntries(names.map(name => [name, strength(name)]));
        const below = names.filter(rimBelowContent);
        const drawn = stray();
        hover(false);
        return (names.every(name => result[name] === 1) && below.length === names.length && !drawn.length) ||
            JSON.stringify([result, below, drawn]);"
    sleep 0.6  # settle
    check "$glass_targets
        const result = Object.fromEntries(names.map(name => [name, strength(name)]));
        global.surfaceEffect(ext._settings, null);
        // Unhovered, the Normal state has no effect: faded out and taken away.
        return names.every(name => result[name] === null) || JSON.stringify(result);"
    sleep 0.4  # settle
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
    sleep 0.4  # settle
    check "$glass_targets
        const result = Object.fromEntries(names.map(name => [name, strength(name)]));
        global.surfaceEffect(ext._settings, \"liquid-glass\");
        return names.every(name => result[name] === null) || JSON.stringify(result);"
    sleep 0.6  # settle
    }
    glass_phases
    # The editor button draws the material of its Hover state too.
    check 'global.testGlassAll.editor.set_hover(true);
        return true;'
    sleep 0.4  # settle
    # The refraction width sets the band of every material of the bar: 28 by
    # default on a large surface and a quarter of the smaller side of a small
    # one. Wider values keep widening the band of small shapes, always below
    # half the side, so a clear middle remains.
    check "$glass_targets
        const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
            .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
        const bands = effects.map(effect => [effect.options.refractionWidth, effect._metrics(1000).band,
            effect._metrics(40).band, effect._metrics(8).band].map(value => Math.round(value * 10) / 10));
        global.surfaceEffect(ext._settings, \"liquid-glass\", undefined, {refractionWidth: 6});
        return (effects.length === names.length + 1 &&
            bands.every(band => band.join() === [28, 28, 10, 2].join())) || JSON.stringify(bands);"
    sleep 0.4  # settle
    check "$glass_targets
        const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
            .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
        const bands = effects.map(effect => [effect.options.refractionWidth, effect._metrics(1000).band,
            effect._metrics(2).band].map(value => Math.round(value * 10) / 10));
        global.surfaceEffect(ext._settings, \"liquid-glass\");
        const effect = effects[0];
        const saved = effect.options;
        const button = [4, 20, 28, 35, 48, 64, 96].map(width => {
            effect.options = {...saved, refractionWidth: width};
            return Math.round(effect._metrics(48).band * 10) / 10;
        });
        effect.options = saved;
        const rising = button.every((band, i) => i === 0 || band > button[i - 1]);
        return (effects.length === names.length + 1 && rising && button[2] === 12 &&
            button[6] < 22 && bands.every(band => band.join() === [6, 6, 0.5].join())) ||
            JSON.stringify({bands, button});"
    sleep 0.4  # settle
    # The chromatic aberration reaches every material of the bar: 50 % by
    # default.
    check "$glass_targets
        const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
            .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
        const values = effects.map(effect => effect.options.chromaticAberration);
        global.surfaceEffect(ext._settings, \"liquid-glass\", undefined, {chromaticAberration: 0});
        return (effects.length === names.length + 1 && values.every(value => value === 50)) || JSON.stringify(values);"
    sleep 0.4  # settle
    check "$glass_targets
        const effects = [state.editor._taskbarHighlight, ...names.flatMap(name => targets[name][1])]
            .map(actor => actor?.get_effect(\"simple-taskbar-glass-material\")).filter(Boolean);
        const values = effects.map(effect => [effect.options.chromaticAberration, effect._metrics(48).dispersion]);
        global.surfaceEffect(ext._settings, \"liquid-glass\");
        state.editor.set_hover(false);
        return (effects.length === names.length + 1 && values.every(value => value.join() === [0, 0].join())) ||
            JSON.stringify(values);"
    sleep 0.4  # settle
    # A copy that draws a layer in its place (the hover zoom of an app button)
    # takes the new width of the layer at once, not at its next move.
    check_async "$(js surface_effects_2)"
    # A window preview menu closes the Start menu, so it is checked on its own.
    check 'const state = global.testGlassAll;
        state.menu.close(false);
        state.names = ["preview"];
        state.without = [];
        return true;'
    sleep 0.5  # settle
    check 'const state = global.testGlassAll;
        Main.overview.hide();
        ext._core.windowPreviews.show(state.editor);
        return true;'
    sleep 1  # settle
    glass_phases
    # The rim leaves every pixel of the close button, which overlaps the edge of
    # the hovered card, as the card draws it without the rim. (The material
    # under the card shows through the translucent button, as glass does.)
    check "$glass_targets
        hover(true);
        return true;"
    sleep 0.8  # settle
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
    sleep 0.5  # settle
    check "$glass_targets
        return targets.preview[1][0].get_effect(\"simple-taskbar-glass-material\").rimOwner === null;"
    screenshot glass-close-no-rim >/dev/null
    python3 -I tests/shell/screenshots.py glass-close-rim "$OUT_DIR/glass-close-rim.png" "$OUT_DIR/glass-close-no-rim.png" $close_box || exit 1
    # None and Glass again give the card its rim back.
    check "$glass_targets
        hover(false);
        global.surfaceEffect(ext._settings, null);
        return true;"
    sleep 0.4  # settle
    check "$glass_targets
        global.surfaceEffect(ext._settings, \"liquid-glass\");
        return true;"
    sleep 0.4  # settle
    check 'const state = global.testGlassAll;
        ext._core.windowPreviews.hide();
        state.menu.open();
        state.names = ["panel", "altTab"];
        state.without = ["tray", "start"];
        return true;'
    sleep 1  # settle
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
    sleep 0.6  # settle
    check "$glass_targets
        $glass_count
        const result = Object.fromEntries(names.map(name => [name, strength(name)]));
        return (names.every(name => result[name] === 1) && materials.length >= names.length) ||
            JSON.stringify([result, materials.length]);"
    # The disable closes the open Alt-Tab popup and takes every material
    # away, also from the Start menu kept open over it.
    toggle DisableExtension 2
    check "$glass_count
        return (materials.length === 0 && global.testGlassAll.popup === null) ||
            JSON.stringify([materials.length, Boolean(global.testGlassAll.popup)]);"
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
    sleep 0.5  # settle
    # In dock mode the elements keep the effect of their own styles: an Alt-Tab
    # card draws the Glass of its Hover style, and None takes it away.
    check 'global.surfaceEffect(ext._settings, "liquid-glass", ["altTab-cards-hover"]);
        ext._settings.set_boolean("dock-mode", true);
        return true;'
    sleep 2  # settle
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
    sleep 0.6  # settle
    check 'const state = global.testGlassDock;
        const card = state.popup?._switcherList.cards[0];
        const dock = card?.get_effect("simple-taskbar-glass-material")?.strength;
        global.surfaceEffect(ext._settings, null);
        return dock === 1 || JSON.stringify([state.error, dock]);'
    sleep 0.6  # settle
    check 'const state = global.testGlassDock;
        const card = state.popup._switcherList.cards[0];
        const none = card.get_effect("simple-taskbar-glass-material");
        state.popup.destroy();
        delete global.testGlassDock;
        for (const key of ["dock-mode", "style-library", "style-assignments"])
            ext._settings.reset(key);
        return none === null || none.strength;'
    sleep 2  # settle

    # Chromatic aberration splits the colours of what is behind at the edge:
    # at the default the red and blue of a pattern part there, at 0 they stay
    # together. Over an even backdrop there is nothing to split, so no
    # coloured line shows at either.
    test "Check that Glass chromatic aberration splits only the colours of a pattern behind it"
    check "$(js surface_effects_3)"
    sleep 0.5  # settle
    check 'const state = global.testGlassChroma;
        const effect = state.layer.get_effect("simple-taskbar-glass-material");
        return (!state.error && effect?.strength === 1 && effect.options.chromaticAberration === 50) ||
            JSON.stringify([state.error, effect?.options.chromaticAberration]);'
    screenshot glass-chroma-default >/dev/null
    check 'const state = global.testGlassChroma;
        state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {chromaticAberration: 0}},
            {active: true});
        return true;'
    sleep 0.4  # frames
    screenshot glass-chroma-none >/dev/null
    check 'const state = global.testGlassChroma;
        state.module.syncHighlightEffect(state.layer, null);
        state.backdrop.destroy();
        delete global.testGlassChroma;
        return true;'
    python3 -I tests/shell/screenshots.py glass-chroma "$OUT_DIR/glass-chroma-default.png" "$OUT_DIR/glass-chroma-none.png" || exit 1

    # A wide refraction band bends what is behind across the band, not only at
    # its outer edge: on a surface as large as a folder popup, Refraction width
    # 96 shifts the stripes behind it 60 px inside its edge by several pixels.
    # The bend stopped at 18 framebuffer px whatever the width, so the backdrop
    # 48 px in moved about 2 px and showed straight through.
    # Beside it a surface at the default options: a red and a blue stripe that
    # lie side by side along its edge, inside the band, show a second time in
    # the reverse order right at the edge, and the middle stays as it is.
    test "Check that a wide Glass refraction band bends what is behind across the band"
    check "$(js surface_effects_15)"
    sleep 0.5  # settle
    check 'const state = global.testGlassBand;
        const effect = state.layer.get_effect("simple-taskbar-glass-material");
        return (!state.error && effect?.strength === 1 && effect.options.refractionWidth === 96) ||
            JSON.stringify([state.error, effect?.strength, effect?.options]);'
    screenshot glass-band-bent >/dev/null
    check 'const state = global.testGlassBand;
        state.module.syncHighlightEffect(state.layer, null);
        state.module.syncHighlightEffect(state.mirror, null);
        return true;'
    sleep 0.4  # frames
    screenshot glass-band-plain >/dev/null
    check 'global.testGlassBand.backdrop.destroy();
        delete global.testGlassBand;
        return true;'
    python3 -I tests/shell/screenshots.py glass-band "$OUT_DIR/glass-band-bent.png" "$OUT_DIR/glass-band-plain.png" || exit 1
    test "Check that Glass mirrors what is behind it at its edge and leaves the middle clear"
    python3 -I tests/shell/screenshots.py glass-mirror "$OUT_DIR/glass-band-bent.png" "$OUT_DIR/glass-band-plain.png" || exit 1

    # With Follow the pointer the glass gives way under the pointer: what is
    # behind is drawn toward it, on both sides, and past the reach of the dent
    # nothing changes. It draws like Glass without the option while the pointer
    # is elsewhere, and redraws only as the pointer moves on it.
    test "Check that Glass gives way under the pointer and draws the same without it"
    check "$(js glass_press_1)"
    sleep 0.5  # settle
    check 'const state = global.testGlassPress;
        state.count?.(state.effect);
        state.move(300, 210);
        return (!state.error && state.effect.strength === 1 && !state.sources.pointerFollowed()) || String(state.error);'
    sleep 0.4  # settle
    check 'const state = global.testGlassPress;
        const paints = state.effect.asked;
        state.move(700, 360);
        return paints === 0 || String(paints);'
    sleep 0.4  # frames
    screenshot glass-press-off >/dev/null
    check 'const state = global.testGlassPress;
        state.show({followPointer: true});
        state.move(300, 210);
        return state.sources.pointerFollowed();'
    sleep 0.6  # frames
    screenshot glass-press-on >/dev/null
    check 'const state = global.testGlassPress;
        state.paints = state.effect.paints;
        return state.effect.touch === 1 || String(state.effect.touch);'
    sleep 1  # settle
    check 'const state = global.testGlassPress;
        const paints = state.effect.paints - state.paints;
        state.cover();
        return paints === 0 || String(paints);'
    sleep 0.5  # frames
    check 'const state = global.testGlassPress;
        state.effect.asked = 0;
        state.move(305, 215);
        return state.effect.touch === 0 || String(state.effect.touch);'
    sleep 0.3  # frames
    check 'const state = global.testGlassPress;
        const {asked} = state.effect;
        state.covering.destroy();
        return asked === 0 || String(asked);'
    sleep 0.5  # frames
    check 'const state = global.testGlassPress;
        const {touch} = state.effect;
        state.move(700, 360);
        return touch === 1 || String(touch);'
    sleep 0.6  # frames
    screenshot glass-press-left >/dev/null
    check 'const state = global.testGlassPress;
        state.paints = state.effect.paints;
        state.move(650, 330);
        return state.effect.touch === 0 || String(state.effect.touch);'
    sleep 0.4  # settle
    check 'const state = global.testGlassPress;
        const paints = state.effect.paints - state.paints;
        state.show(null);
        state.backdrop.destroy();
        new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", state.hotCorners);
        const followed = state.sources.pointerFollowed();
        delete global.testGlassPress;
        return (paints === 0 && !followed) || JSON.stringify([paints, followed]);'
    python3 -I tests/shell/screenshots.py glass-press "$OUT_DIR"/glass-press-{off,on,left}.png || exit 1

    # A flat, opaque surface makes the inner bevel and its reversal measurable.
    test "Check that Emboss reverses its inner lighting for the pressed look"
    check "$(js surface_effects_4)"
    sleep 0.4  # settle
    check 'return Boolean(global.testEmboss.show) || global.testEmboss.error;'
    screenshot emboss-raised >/dev/null
    check 'global.testEmboss.show(true); return true;'
    screenshot emboss-inset >/dev/null
    # A bevel wider than the radius met in a hard line along the diagonal.
    check 'global.testEmboss.show(false, {depth: 100, softness: 20}, "0px"); return true;'
    screenshot emboss-corner >/dev/null
    check 'global.testEmboss.layer.destroy(); delete global.testEmboss; return true;'
    python3 -I tests/shell/screenshots.py emboss "$OUT_DIR"/emboss-{raised,inset,corner}.png || exit 1

    # A redraw of a part of the area the Glass backdrop copies (here a small
    # actor behind the layer) leaves the rest of the framebuffer
    # from the frame before, so it is followed by one redraw of all of it, and
    # then the stage stays still: the frame of that repair is not repaired again.
    # The effect starts on a drawn layer, as a hover starts one on a button.
    test "Check that a partial redraw over the Glass backdrop is repaired once"
    check "$(js surface_effects_5)"
    sleep 1  # settle
    # The counted frames end in about 3 s, more under load.
    clock_still 10
    check 'const state = global.testGlassRepair;
        const effect = state.layer.get_effect("simple-taskbar-glass-material");
        if (state.error || effect?.strength !== 1)
            return JSON.stringify([state.error, effect?.strength, effect?._metrics(48)]);
        state.effect = effect;
        state.repairs = effect.repairs;
        state.paints = effect.paints;
        state.frames = 0;
        state.paintId = global.stage.connect("after-paint", () => state.frames++);
        state.spot.set_style("background-color: #707070;");
        return true;'
    sleep 1  # settle
    check 'const state = global.testGlassRepair;
        const result = [state.effect.repairs - state.repairs, state.effect.paints - state.paints, state.frames];
        state.frames = 0;
        return (result[0] === 1 && result[1] >= 2 && result[2] <= 4) || JSON.stringify(result);'
    sleep 1  # settle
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
    # the same, and at Grain 0 it is even. A Luminosity of 40 % draws the
    # colour of a dark blue backdrop toward grey and keeps its brightness.
    test "Check that Acrylic grain shows over an even backdrop and stays the same between frames"
    check "$(js surface_effects_6)"
    sleep 0.5  # settle
    check 'const state = global.testAcrylicGrain;
        const effect = state.layer.get_effect("simple-taskbar-acrylic-material");
        return (!state.error && effect?.strength === 1 && effect.options.grain === 30) ||
            JSON.stringify([state.error, effect?.options.grain]);'
    screenshot acrylic-grain-first >/dev/null
    check 'const state = global.testAcrylicGrain;
        state.paints = state.layer.get_effect("simple-taskbar-acrylic-material").paints;
        state.layer.queue_redraw();
        return true;'
    sleep 0.4  # settle
    check 'const state = global.testAcrylicGrain;
        const paints = state.layer.get_effect("simple-taskbar-acrylic-material").paints;
        return paints > state.paints || `No repaint: ${paints}`;'
    screenshot acrylic-grain-second >/dev/null
    check 'const state = global.testAcrylicGrain;
        state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {saturation: 40, grain: 0}},
            {active: true});
        return true;'
    sleep 0.4  # frames
    screenshot acrylic-grain-none >/dev/null
    check 'const state = global.testAcrylicGrain;
        state.module.syncHighlightEffect(state.layer, null);
        state.backdrop.destroy();
        delete global.testAcrylicGrain;
        return true;'
    python3 -I tests/shell/screenshots.py acrylic-grain "$OUT_DIR"/acrylic-grain-{first,second,none}.png || exit 1

    # The base gives an effect that asks for them the pointer, a clock and the
    # desktop background (a synthetic effect here, as no registered effect asks
    # for them yet): the pointer in layer pixels, redrawn on each move and
    # followed near the layer at rest within its reach; a clock that runs only
    # while the effect shows; and the wallpaper, not what covers it, below the
    # layer.
    test "Check the pointer, clock and wallpaper a Hover and Focus Effect can ask for"
    check "$(js surface_effects_7)"
    sleep 0.5  # settle
    check 'const state = global.testEffectSources;
        state.move(240, 190);
        return (!state.error && state.effect?.clockRunning && state.sources.pointerFollowed() &&
            state.sources.wallpaperCount() === 1) || JSON.stringify([state.error, state.effect?.clockRunning]);'
    sleep 0.5  # frames
    screenshot effect-sources-left >/dev/null
    check 'const state = global.testEffectSources;
        state.move(320, 190);
        state.paints = state.effect.paints;
        return true;'
    sleep 0.5  # frames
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
    sleep 0.3  # settle
    # At rest it paints only while the pointer is within its reach.
    check 'const state = global.testEffectSources;
        const far = [state.effect.near, state.effect.clockRunning];
        state.paints = state.effect.paints;
        state.move(180, 190);
        return JSON.stringify(far) === "[false,false]" || JSON.stringify(far);'
    sleep 0.3  # settle
    check 'const state = global.testEffectSources;
        const near = [state.effect.near, state.effect.paints > state.paints];
        state.move(600, 360);
        return JSON.stringify(near) === "[true,true]" || JSON.stringify(near);'
    sleep 0.3  # settle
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
    python3 -I tests/shell/screenshots.py effect-sources "$OUT_DIR/effect-sources-left.png" "$OUT_DIR/effect-sources-right.png" || exit 1

    # Reveal light follows the pointer: the brightest point of a shown
    # highlight is next to the pointer wherever it moves, a highlight at rest
    # within reach lights its edge while one out of reach draws nothing, and
    # nothing redraws while the pointer stands still.
    test "Check that Reveal light follows the pointer and lights neighbours within reach"
    check "$(js surface_effects_8)"
    sleep 0.5  # settle
    check 'const state = global.testReveal;
        state.move(120, 130);
        return (!state.error && state.effects[0].strength === 1) || JSON.stringify([state.error]);'
    sleep 0.5  # frames
    screenshot reveal-left >/dev/null
    check 'const state = global.testReveal;
        state.move(280, 130);
        return true;'
    sleep 0.5  # frames
    screenshot reveal-right >/dev/null
    # The pointer stands still: nothing redraws (a screenshot paints the stage).
    check 'const state = global.testReveal;
        state.paints = state.effects.map(effect => effect.paints);
        const near = state.effects.map(effect => effect.near);
        return JSON.stringify(near) === "[true,true,false]" || JSON.stringify(near);'
    sleep 1  # settle
    check 'const state = global.testReveal;
        const paints = state.effects.map((effect, index) => effect.paints - state.paints[index]);
        state.show({followPointer: false});
        return JSON.stringify(paints) === "[0,0,0]" || JSON.stringify(paints);'
    # Without following the pointer nothing asks for it and a move redraws
    # nothing: an even light on the shown layer only.
    sleep 0.5  # frames
    screenshot reveal-calm >/dev/null
    # Strength is the opacity of the light inside and along the edge together.
    for strength in 100 50; do
        check "global.testReveal.show({followPointer: false, lightStrength: 100, borderGlow: 100, strength: $strength});
            return true;"
        sleep 0.3  # frames
        screenshot reveal-strength-$strength >/dev/null
    done
    check 'const state = global.testReveal;
        state.effects.forEach(state.count);
        state.move(290, 130);
        return !state.sources.pointerFollowed();'
    sleep 0.3  # settle
    check 'const state = global.testReveal;
        const paints = state.effects.map(effect => effect.asked);
        state.show({});
        return JSON.stringify(paints) === "[0,0,0]" || JSON.stringify(paints);'
    # Following the pointer again finds it where it rests.
    sleep 0.3  # frames
    check 'const state = global.testReveal;
        const near = state.effects.map(effect => effect.near);
        state.layers.forEach(layer => state.paint.syncHighlightEffect(layer, null));
        state.cover.destroy();
        state.move(700, 360);
        new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.interface"})
            .set_boolean("enable-hot-corners", state.hotCorners);
        delete global.testReveal;
        return JSON.stringify(near) === "[true,true,false]" || JSON.stringify(near);'
    # The shown layer is at 100,100, 200 by 60; at rest one 10 px to its right
    # (within reach of the pointer at 280,130) and one at 600 (out of reach),
    # on rgb(40,40,40). The cursor sprite below and right of the pointer is
    # left out.
    python3 -I tests/shell/screenshots.py reveal "$OUT_DIR"/reveal-{left,right,calm,strength-100,strength-50}.png || exit 1

    # The other panel buttons hide their highlight at rest, so a neighbour of
    # the pointer could not light its edge. An effect with a pointer reach
    # (Reveal light) keeps it shown at rest: the edge of the Quick Settings
    # button lights up with the pointer beside it, while None and Glass still
    # hide the button at rest.
    test "Check that Reveal light lights the edge of a panel button beside the pointer"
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
        sleep 0.6  # settle
        # The base sees the pointer near only once it moves.
        check 'const state = global.testRevealPanel;
            state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), state.point[0], state.point[1] + 1);
            state.pointer.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), ...state.point);
            return true;'
        sleep 0.6  # settle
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
    python3 -I tests/shell/screenshots.py reveal-panel "$OUT_DIR"/reveal-panel-{none,reveal}.png $panel_rect || exit 1

    # Iridescent lays a rainbow over the highlight whose hues follow the
    # pointer: the shown highlight holds several distinct hues, the hue of a
    # fixed pixel changes when the pointer moves across it, and nothing
    # redraws while the pointer stands still.
    test "Check that Iridescent shifts its rainbow hues with the pointer"
    check "$(js surface_effects_9)"
    sleep 0.5  # settle
    check 'const state = global.testIridescent;
        state.move(120, 130);
        return (!state.error && state.effect.strength === 1 && state.effect.options.strength === 100) ||
            JSON.stringify([state.error, state.effect?.strength]);'
    sleep 0.5  # frames
    screenshot iridescent-left >/dev/null
    check 'const state = global.testIridescent;
        state.move(320, 130);
        return true;'
    sleep 0.5  # frames
    screenshot iridescent-right >/dev/null
    # The pointer stands still: nothing redraws (a screenshot paints the stage).
    check 'const state = global.testIridescent;
        state.paints = state.effect.paints;
        return true;'
    sleep 1  # settle
    check 'const state = global.testIridescent;
        const paints = state.effect.paints - state.paints;
        state.move(220, 130);
        return paints === 0 || String(paints);'
    # Without following the pointer the sheen is the one of a pointer in the
    # middle; nothing asks for the pointer and a move redraws nothing.
    sleep 0.5  # frames
    screenshot iridescent-middle >/dev/null
    check 'const state = global.testIridescent;
        state.show({followPointer: false});
        state.move(320, 130);
        return !state.sources.pointerFollowed();'
    sleep 0.5  # frames
    screenshot iridescent-still >/dev/null
    check 'const state = global.testIridescent;
        state.count(state.effect);
        state.move(300, 130);
        return true;'
    sleep 0.3  # settle
    check 'const state = global.testIridescent;
        const paints = state.effect.asked;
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
    python3 -I tests/shell/screenshots.py iridescent "$OUT_DIR"/iridescent-{left,right,middle,still}.png || exit 1

    # Every registered surface effect (highlightEffects/index.js; a new one
    # needs no change here): it can be chosen, it paints under the highlight of
    # each element that draws one while hovered (and not under the tray and
    # Start menu items) (with its rim, if any, before
    # the content), it fades and stops its clock when it leaves, and choosing
    # None again takes it away and draws the hovered app button as before.
    check_async 'const extension = Main.extensionManager.lookup("'"$UUID"'");
        const [paint, effects, altTab] = await Promise.all(["src/shared/highlightEffectPaint.js",
            "src/shared/highlightEffects/index.js", "src/windowSwitching/gridAltTabPopup.js"].map(path =>
            import(extension.dir.get_child(path).get_uri())));
        global.testEffects = {paint, effects, altTab};
        return true;'
    effect_ids=$(shell_eval 'global.testEffects.effects.HIGHLIGHT_EFFECTS.map(effect => effect.id).join(" ")')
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
    sleep 0.6  # settle
    none_rect=$(shell_eval 'global.testEffects.rect')
    [[ $none_rect =~ ([0-9]+\ [0-9]+\ [0-9]+\ [0-9]+) ]] || { echo "No app button: $none_rect" >&2; exit 1; }
    none_rect=${BASH_REMATCH[1]}
    screenshot effect-none-before >/dev/null
    check "$(js surface_effects_10)"
    sleep 1  # settle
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
        sleep 0.6  # settle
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
        sleep 0.6  # settle
        check "$effect_targets
            const left = names.filter(name => effectsOf(name).some(effect => effect.strength !== 0 || effect.clockRunning));
            global.surfaceEffect(ext._settings, null);
            return left.length === 0 || JSON.stringify(left);"
        sleep 0.4  # settle
        check "$effect_targets
            const left = names.filter(name => effectsOf(name).length > 0);
            return left.length === 0 || JSON.stringify(left);"
    }
    for effect in $effect_ids; do
        test "Check the Hover and Focus Effect $effect on every place kind"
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
        sleep 0.6  # settle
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
        sleep 0.6  # settle
        check 'const {St} = imports.gi;
            const state = global.testEffects;
            const effect = state.paint.highlightEffectOn(state.layer);
            const result = [effect.strength, effect.busy, effect.clockRunning];
            state.paint.syncHighlightEffect(state.layer, {definition: state.definition}, {active: true});
            result.push(effect.strength);
            // A state without the effect takes it away, also with the
            // pointer near.
            effect.near = true;
            state.paint.syncStateEffect(state.layer, null, {fade: true});
            result.push(Boolean(effect._timeline));
            return JSON.stringify(result) === "[0,false,false,1,true]" || JSON.stringify(result);'
        sleep 0.6  # settle
        check 'const {St} = imports.gi;
            const state = global.testEffects;
            const left = state.paint.highlightEffectOn(state.layer);
            state.paint.syncHighlightEffect(state.layer, null);
            state.layer.destroy();
            St.Settings.get().inhibit_animations();
            return !left || JSON.stringify([left.strength, left.near, left.target]);'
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
    sleep 1  # settle
    for effect in $effect_ids; do
        test "Check the Hover and Focus Effect $effect on window previews"
        effect_phases "$effect"
    done
    check 'const state = global.testEffects;
        ext._core.windowPreviews.hide();
        state.indicator.destroy();
        for (const key of ["tray-overflow-enabled", "style-library", "style-assignments"])
            ext._settings.reset(key);
        state.editor.set_hover(true);
        return true;'
    sleep 0.6  # frames
    screenshot effect-none-after >/dev/null
    check 'global.testEffects.editor.set_hover(false);
        delete global.testEffects;
        return true;'
    python3 -I tests/shell/screenshots.py effect-none "$OUT_DIR/effect-none-before.png" "$OUT_DIR/effect-none-after.png" $none_rect || exit 1

    # Each state of an element draws the effect of its own style: Glass on the
    # Hover state alone paints while the focused app button is hovered and not
    # while it is only focused, and Glass on the Focused state alone the other
    # way round.
    test "Check that each state of an app button draws its own surface effect"
    check_async "$(js surface_effects_11)"

    # The surfaces draw the effect of their style under their whole background,
    # each only its own: Glass on one of the bar, the Start menu, Alt-Tab, the
    # folder popup and the tray menu shows on that surface alone, and on the
    # shown bar and Start menu it paints.
    test "Check that each surface draws its own surface effect"
    # An auto-hidden bar is off the screen and paints nothing, so the bar stays
    # shown here.
    check 'const {St} = imports.gi;
        const state = global.testSurfaces = {};
        state.autohide = ext._settings.get_boolean("panel-autohide-enabled");
        ext._settings.set_boolean("panel-autohide-enabled", false);
        const tray = ext._trayOverflowController;
        state.indicator = global.testStatusIcon(tray._button.constructor, "Surface tray indicator", true);
        state.indicator.add_child(new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"}));
        Main.panel.addToStatusArea("appindicator-surface-test", state.indicator);
        ext._settings.set_boolean("tray-overflow-enabled", true);
        state.favorites = global.settings.get_strv("favorite-apps");
        const apps = ["org.gnome.TextEditor.desktop", "org.gnome.Calculator.desktop"];
        global.settings.set_strv("favorite-apps", apps);
        state.folder = ext._core.taskbarController.getAppFolderModel().createFolder(apps[0], apps[1]);
        return true;'
    sleep 0.8  # settle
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
    sleep 0.5  # settle

    # Frosted ripples a straight high-contrast edge behind the highlight using a
    # stable procedural normal map: wavy at the default Distortion, straight at 0,
    # and pixel-identical between frames.
    test "Check that Frosted ripples a straight edge stably and flattens at Distortion 0"
    check "$(js surface_effects_12)"
    sleep 0.5  # settle
    check 'const state = global.testFrostedEdge;
        const effect = state.layer.get_effect("simple-taskbar-frosted-material");
        return (!state.error && effect?.strength === 1 && effect.options.distortion === 50) ||
            JSON.stringify([state.error, effect?.options]);'
    screenshot frosted-edge-default-1 >/dev/null
    check 'global.testFrostedEdge.layer.queue_redraw(); return true;'
    sleep 0.3  # frames
    screenshot frosted-edge-default-2 >/dev/null
    check 'const state = global.testFrostedEdge;
        state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {distortion: 0}},
            {active: true});
        return true;'
    sleep 0.4  # frames
    screenshot frosted-edge-flat >/dev/null
    check 'const state = global.testFrostedEdge;
        state.module.syncHighlightEffect(state.layer, null);
        state.backdrop.destroy();
        delete global.testFrostedEdge;
        return true;'
    python3 -I tests/shell/screenshots.py frosted-edge "$OUT_DIR/frosted-edge-default-1.png" "$OUT_DIR/frosted-edge-default-2.png" "$OUT_DIR/frosted-edge-flat.png" || exit 1

    # Mica picks up the desktop wallpaper under the highlight even when a window
    # covers it, and moves further toward the wallpaper colour as Tint strength
    # rises.
    test "Check that Mica tints the highlight from the desktop wallpaper over a covering window"
    check "$(js surface_effects_13)"
    sleep 0.5  # settle
    check 'const state = global.testMica;
        const effect = state.layer.get_effect("simple-taskbar-mica-material");
        return (!state.error && effect?.strength === 1 && effect.options.tintStrength === 50 &&
            effect.options.wallpaperBlur === 24) || JSON.stringify([state.error, effect?.options]);'
    screenshot mica-wallpaper-default >/dev/null
    check 'const state = global.testMica;
        state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {tintStrength: 100}},
            {active: true});
        return true;'
    sleep 0.4  # frames
    screenshot mica-wallpaper-strong >/dev/null
    check 'const state = global.testMica;
        state.module.syncHighlightEffect(state.layer, null);
        return true;'
    sleep 0.4  # frames
    screenshot mica-wallpaper-none >/dev/null
    check 'const state = global.testMica;
        state.cover.destroy();
        for (const [key, value] of state.background)
            state.backgroundSettings.set_value(key, value);
        delete global.testMica;
        return true;'
    python3 -I tests/shell/screenshots.py mica-wallpaper "$OUT_DIR/mica-wallpaper-none.png" "$OUT_DIR/mica-wallpaper-default.png" "$OUT_DIR/mica-wallpaper-strong.png" || exit 1

    # Mica shows the wallpaper behind it, stripes here, and not a flat colour:
    # sharp at Wallpaper blur 0, smooth at 24 and even at its maximum of 200, and still
    # there under the tint at the default options. The blurred wallpaper is
    # drawn once, not in every paint.
    test "Check that Mica shows the wallpaper behind it, blurred by its Wallpaper blur"
    check "$(js surface_effects_16)"
    wait_until 'const manager = Main.layoutManager._bgManagers[0];
        const file = manager.backgroundActor.content.background._file;
        return Boolean(global.testMicaBlur.show) && !manager._newBackgroundActor &&
            file?.get_path() === global.testMicaBlur.path;'
    for blur in 0 24 200; do
        check "global.testMicaBlur.show({tintStrength: 100, wallpaperBlur: $blur}); return true;"
        sleep 0.4  # frames
        screenshot mica-blur-$blur >/dev/null
    done
    # Strength mixes the whole effect with what is behind it.
    check 'global.testMicaBlur.show({tintStrength: 100, wallpaperBlur: 0, strength: 50}); return true;'
    sleep 0.4  # frames
    screenshot mica-blur-half >/dev/null
    # Each Blend mode of a Background over the stripes: a gradient from the
    # left to the right.
    for mode in multiply screen overlay soft-light color-dodge color-burn luminosity color; do
        check "global.testMicaBlur.show({tintStrength: 100, wallpaperBlur: 0}, {mode: '$mode', angle: 90, midpoint: 50,
            start: {color: [200, 60, 30, 0.8]}, end: {color: [40, 120, 220, 0.4]}}); return true;"
        sleep 0.4  # frames
        screenshot "mica-blend-$mode" >/dev/null
    done
    # From one state to the next the tint goes on, with nothing behind the
    # layer flashing through: another tint fades from the one before, on a
    # copy of the layer too, another material takes it over whole, and a light
    # comes over the material, which fades out below it.
    check 'const state = global.testMicaBlur;
        const animations = imports.gi.St.Settings.get();
        state.inhibited = !animations.enable_animations;
        if (state.inhibited)
            animations.uninhibit_animations();
        const [red, blue] = [[200, 60, 30, 1], [40, 120, 220, 1]].map(state.tint);
        state.show({}, red);
        const copy = new imports.gi.St.Widget({x: 60, y: 160, width: 240, height: 40});
        state.cover.add_child(copy);
        state.module.mirrorHighlightEffect(state.layer, copy);
        const drawn = effect => effect._tint.start.map(value => Math.round(value * 255)).join();
        const faded = [state.turn("mica", blue), state.module.highlightEffectOn(copy)].map(drawn);
        copy.destroy();
        const frosted = state.turn("frosted", blue);
        const taken = [frosted.strength, drawn(frosted)];
        state.turn("reveal");
        const left = state.layer.get_effect("simple-taskbar-frosted-material")?.strength;
        const got = JSON.stringify([faded, taken, left]);
        return got === JSON.stringify([["200,60,30,255", "200,60,30,255"], [1, "200,60,30,255"], 1]) || got;'
    sleep 0.6  # frames
    check 'const state = global.testMicaBlur;
        if (state.inhibited)
            imports.gi.St.Settings.get().inhibit_animations();
        const left = state.layer.get_effect("simple-taskbar-frosted-material");
        return (!left && state.module.highlightEffectOn(state.layer).strength === 1) || String(left?.strength);'
    # The textures of radii no effect asks for any more go, but the last few.
    for blur in 1 2 3; do
        check "global.testMicaBlur.show({wallpaperBlur: $blur}); return true;"
        sleep 0.4  # frames
    done
    check 'const count = global.testMicaBlur.sources.wallpaperTextureCount();
        return count <= 3 || `${count} wallpaper textures are kept`;'
    check 'global.testMicaBlur.show({}); return true;'
    sleep 0.4  # frames
    screenshot mica-blur-default >/dev/null
    check 'global.testMicaBlur.show(null); return true;'
    sleep 0.4  # frames
    screenshot mica-blur-none >/dev/null
    python3 -I tests/shell/screenshots.py mica-blur "$OUT_DIR"/mica-blur-{0,24,200,default,none,half}.png || exit 1
    python3 -I tests/shell/screenshots.py mica-blend "$OUT_DIR"/mica-blur-{0,none}.png \
        "$OUT_DIR"/mica-blend-{multiply,screen,overlay,soft-light,color-dodge,color-burn,luminosity,color}.png || exit 1
    check 'const state = global.testMicaBlur;
        state.show({});
        state.draws = state.sources.wallpaperDrawCount();
        return true;'
    sleep 0.4  # frames
    check 'const state = global.testMicaBlur;
        state.paints = state.layer.get_effect("simple-taskbar-mica-material").paints;
        state.layer.queue_redraw();
        return true;'
    sleep 0.4  # frames
    check 'const state = global.testMicaBlur;
        const draws = state.sources.wallpaperDrawCount() - state.draws;
        const paints = state.layer.get_effect("simple-taskbar-mica-material").paints - state.paints;
        state.show(null);
        state.cover.destroy();
        for (const [key, value] of state.background)
            state.backgroundSettings.set_value(key, value);
        imports.gi.Gio.File.new_for_path(state.path).delete(null);
        delete global.testMicaBlur;
        return (draws === 1 && paints > 0) || JSON.stringify([draws, paints]);'

    # Aurora rotates a conic colour gradient around the border using the base
    # clock, adds a soft inner glow controlled by Glow, and stops scheduling
    # frames once no Aurora layer is visible.
    test "Check that Aurora rotates its border colors over time and stops its clock when hidden"
    check "$(js surface_effects_14)"
    sleep 0.5  # settle
    check 'const state = global.testAurora;
        const effect = state.layer.get_effect("simple-taskbar-aurora-material");
        return (!state.error && effect?.strength === 1 && effect.clockRunning &&
            effect.options.speed === 30 && effect.options.borderWidth === 2 && effect.options.glow === 50) ||
            JSON.stringify([state.error, effect?.strength, effect?.clockRunning, effect?.options]);'
    screenshot aurora-t1 >/dev/null
    sleep 1.0  # timers
    screenshot aurora-t2 >/dev/null
    check 'const state = global.testAurora;
        const effect = state.layer.get_effect("simple-taskbar-aurora-material");
        state.layer.hide();
        state.paintsAfterHide = effect.paints;
        return !effect.clockRunning;'
    sleep 0.4  # settle
    check 'const state = global.testAurora;
        const effect = state.layer.get_effect("simple-taskbar-aurora-material");
        const stopped = !effect.clockRunning && effect.paints === state.paintsAfterHide;
        state.layer.show();
        state.module.syncHighlightEffect(state.layer, {definition: state.definition, options: {glow: 0}},
            {active: true});
        return (stopped && effect.clockRunning) ||
            JSON.stringify([stopped, effect.clockRunning, effect.paints, state.paintsAfterHide]);'
    sleep 0.4  # frames
    screenshot aurora-glow0 >/dev/null
    check 'const state = global.testAurora;
        state.module.syncHighlightEffect(state.layer, null);
        const gone = state.module.highlightEffectOn(state.layer) === null;
        state.backdrop.destroy();
        delete global.testAurora;
        return gone;'
    python3 -I tests/shell/screenshots.py aurora "$OUT_DIR/aurora-t1.png" "$OUT_DIR/aurora-t2.png" "$OUT_DIR/aurora-glow0.png" || exit 1
}

background_off_surfaces() {
    # A style that switches Background off draws no background, neither its
    # own nor the theme one, and no blur: every bar and popup shows the
    # striped backdrop through, with only its text, icons and borders on it.
    test "Check that every surface whose style switches Background off draws no background"
    toggle EnableExtension 1
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    wait_until 'return ext._core.taskbarController.getOrderedApplicationItems()
        .some(item => item.mapped && item._taskbarApp?.get_n_windows() > 0);' 20
    check_async "$(js background_off_surfaces_1)"
    local surface entries errors
    for surface in bar startMenu spotlight folderPopup tray overflow preview tooltip altTab dock; do
        check_async "return await global.testBgOff.surfaces.$surface.show();"
        sleep 0.3  # frames
        screenshot "background-off-$surface" >/dev/null
        check "global.testBgOff.surfaces.$surface.hide(); return true;"
        sleep 0.4  # settle
    done
    entries=$(shell_eval 'Object.entries(global.testBgOff.boxes).map(([name, boxes]) => `${name}:${boxes}`).join(" ")')
    entries=${entries#"(true, '\""}
    entries=${entries%"\"')"}
    echo "Surface boxes: $entries"
    # The bar and the application buttons drew an effect under the gradient of
    # their style, the popups and the tooltips over it, so with the same style
    # the Glass rim of a tooltip was far brighter than that of the button below
    # it, and its Acrylic greyer than that of the bar. A folder popup drew no
    # specular rim: it went into the buffer of its title, which is as large as
    # the title. With a shadow on its items the clip of their scroll view cut
    # the rim of every effect off in a rectangle inside the border.
    test "Check that Glass draws the same rim on every element over an even backdrop"
    check_async "$(js glass_even_1)"
    sleep 1  # settle
    # A full-width bar has no rim. Keep the comparison with the other
    # elements on a floating bar, whose edges are free.
    screenshot glass-even-full >/dev/null
    local rims
    rims=$(shell_eval "global.testGlassEven('full')" | tr -d "(),'\"" | sed 's/^true //')
    check 'ext._settings.set_boolean("taskbar-floating", true); return true;'
    for surface in bar folderPopup tray tooltip; do
        check_async "return await global.testBgOff.surfaces.$surface.show();"
        sleep 0.5  # frames
        screenshot "glass-even-$surface" >/dev/null
        [[ $surface == bar ]] || check "return global.testGlassEven.redrawn('$surface');"
        rims+=" $(shell_eval "global.testGlassEven('$surface')" | tr -d "(),'\"" | sed 's/^true //')"
        check "global.testBgOff.surfaces.$surface.hide(); return true;"
        sleep 0.4  # settle
    done
    check 'ext._settings.reset("taskbar-floating"); return global.testGlassEven.acrylic();'
    sleep 1  # settle
    local middles=
    for surface in bar tooltip; do
        check_async "return await global.testBgOff.surfaces.$surface.show();"
        sleep 0.5  # frames
        screenshot "acrylic-even-$surface" >/dev/null
        middles+=" $(shell_eval "global.testGlassEven('$surface')" | tr -d "(),'\"" | sed 's/^true //')"
        check "global.testBgOff.surfaces.$surface.hide(); return true;"
        sleep 0.4  # settle
    done
    check 'delete global.testGlassEven; return global.testBgOff.cleanUp();'
    # shellcheck disable=SC2086
    python3 -I tests/shell/screenshots.py glass-even "$OUT_DIR" $rims || exit 1
    # shellcheck disable=SC2086
    python3 -I tests/shell/screenshots.py acrylic-even "$OUT_DIR" $middles || exit 1
    kill "$calculator"
    wait "$calculator" 2>/dev/null || :
    toggle DisableExtension 2
    errors=$(extension_call "$UUID" GetExtensionErrors)
    [[ $errors == '(@as [],)' ]] || { echo "Extension errors: $errors" >&2; exit 1; }
    # shellcheck disable=SC2086
    python3 -I tests/shell/screenshots.py background-off "$OUT_DIR" $entries || exit 1
}

acrylic_set_surfaces() {
    # User report 2026-12-24: the bars and popups of the Acrylic sets drew the
    # dynamic blur, and the editor said None. Each now draws Acrylic, as the
    # editor shows, on the actor that draws it, and no blur shows anywhere:
    # the taskbar, the dock, the tray, overflow, folder, window preview and
    # Alt-Tab popups and the tooltips. The surfaces open as in
    # background_off_surfaces.
    test "Check that the Acrylic sets draw Acrylic and no blur on every bar and popup"
    toggle EnableExtension 1
    gnome-calculator >/dev/null 2>&1 &
    calculator=$!
    wait_until 'return ext._core.taskbarController.getOrderedApplicationItems()
        .some(item => item.mapped && item._taskbarApp?.get_n_windows() > 0);' 20
    check_async "$(js background_off_surfaces_1)"
    check_async "$(js acrylic_set_surfaces_1)"
    local surface set left
    # The folder popup opens before the overflow takes the buttons and the
    # dock goes last, as in background_off_surfaces.
    for surface in bar folderPopup tray overflow preview tooltip altTab dock; do
        for set in darkAcrylic lightAcrylic; do
            check "return global.testAcrylicSurfaces.apply(\"$set\");"
            sleep 0.5  # settle
            check_async "return await global.testAcrylicSurfaces.check(\"$surface\");"
        done
    done
    test "Check that removing a highlight keeps the Acrylic bar on the stage"
    check_async "$(js acrylic_set_surfaces_2)"
    # A tooltip follows a magnified icon by translation in each frame; its
    # material copies what is behind it where it is drawn now.
    test "Check that the Acrylic of a tooltip shows what is behind it where it moves"
    check "return global.testAcrylicSurfaces.apply(\"darkAcrylic\");"
    sleep 0.5  # settle
    check_async 'return await global.testAcrylicSurfaces.showTooltip();'
    sleep 0.3  # frames
    screenshot acrylic-tooltip-black >/dev/null
    check_async 'return await global.testAcrylicSurfaces.moveTooltip();'
    screenshot acrylic-tooltip-white >/dev/null
    local box offset
    # Shell Eval answers a string as JSON: (true, '"x,y,w,h"').
    box=$(shell_eval 'global.testAcrylicSurfaces.tooltipBox.join(",")')
    box=${box#"(true, '\""}
    box=${box%"\"')"}
    offset=$(shell_eval 'String(global.testAcrylicSurfaces.tooltipShift)')
    offset=${offset#"(true, '\""}
    offset=${offset%"\"')"}
    check 'return global.testAcrylicSurfaces.hideTooltip();'
    python3 -I tests/shell/screenshots.py acrylic-tooltip "$OUT_DIR/acrylic-tooltip-black.png" \
        "$OUT_DIR/acrylic-tooltip-white.png" "$box" "$offset" || exit 1
    check 'return global.testBgOff.cleanUp();'
    # Reported 2026-12-24: an Acrylic bar darkened over the last 16 px
    # toward the edges of the screen. Its backdrop copy reaches past the bar
    # by the blur, but past the screen there is nothing to copy, and the
    # blur read that empty part. Over an even backdrop the bar is even right
    # up to the screen edges, at the bottom and at the top. This and the
    # next check measure the glass, so the border, glow, gradient and shadow
    # that the sets draw on it are off (applyGlass). The calculator closes
    # first, because the shadow of its focused tile reaches the edge of the
    # bar, and its white tile passes for the light bar.
    test "Check that an Acrylic bar stays even up to the edges of the screen"
    local position
    kill "$calculator"
    wait "$calculator" 2>/dev/null || :
    wait_until 'return !ext._core.taskbarController.getOrderedApplicationItems()
        .some(item => item._taskbarApp?.get_n_windows() > 0);' 20
    for set in darkAcrylic lightAcrylic; do
        check "return global.testAcrylicSurfaces.applyGlass(\"$set\");"
        for position in bottom top; do
            check_async "global.testAcrylicSurfaces.box = await global.testAcrylicSurfaces.barOver(\"even\", \"$position\");
                return true;"
            box=$(shell_eval 'global.testAcrylicSurfaces.box')
            box=${box#"(true, '\""}
            box=${box%"\"')"}
            screenshot "acrylic-edges-$set-$position" >/dev/null
            python3 -I tests/shell/screenshots.py acrylic-even-edges "$OUT_DIR/acrylic-edges-$set-$position.png" \
                "$box" "left,right,$position" || exit 1
        done
    done
    # Reported 2026-12-24: sharp detail behind an Acrylic surface (the keys
    # of a calculator) showed through its blur as dots and rings, 32 samples
    # of single pixels spread over the wide blur. The blur reads a smaller
    # copy whose texels each hold the mean of their block, so a fine grid
    # behind the bar blurs into an even grey.
    test "Check that the Acrylic of a bar blurs sharp detail behind it smoothly"
    for set in darkAcrylic lightAcrylic; do
        check "return global.testAcrylicSurfaces.applyGlass(\"$set\");"
        check_async "global.testAcrylicSurfaces.box = await global.testAcrylicSurfaces.barOver(\"grid\", \"bottom\");
            return true;"
        box=$(shell_eval 'global.testAcrylicSurfaces.box')
        box=${box#"(true, '\""}
        box=${box%"\"')"}
        screenshot "acrylic-grid-$set" >/dev/null
        python3 -I tests/shell/screenshots.py acrylic-smooth "$OUT_DIR/acrylic-grid-$set.png" "$box" || exit 1
        check "return global.testAcrylicSurfaces.restore(\"$set\");"
    done
    check 'return global.testAcrylicSurfaces.cleanUp();'
    sleep 1.5  # the bars are built again at the default position
    test "Check that disabling the extension takes the Acrylic of the Acrylic sets away"
    toggle DisableExtension 2
    left=$(shell_eval '(() => {
        const found = [];
        const walk = actor => {
            for (const effect of actor.get_effects()) {
                if (effect.get_name()?.startsWith("simple-taskbar-"))
                    found.push(`${actor.constructor.name}:${effect.get_name()}`);
            }
            actor.get_children().forEach(walk);
        };
        walk(global.stage);
        return found.join(" ");
    })()')
    [[ $left == "(true, '\"\"')" ]] || { echo "Effects left after disable: $left" >&2; exit 1; }
    [[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
}
