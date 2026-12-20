// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check taskbar bar padding around every button
ext => {
    const settings = ext._settings;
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
    return true;
};
