// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check that the Attention animation repeats back to back with no interval and stops on focus
async () => {
    const {GLib, St} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const now = () => GLib.get_monotonic_time() / 1000;
    const ext = Main.extensionManager.lookup("simple-taskbar@sultech").stateObj;
    const settings = ext._settings;
    const keys = ["window-attention-action", "window-attention-repeat-count", "window-attention-repeat-interval",
        "app-attention-animation", "alt-tab-attention-animation"];
    St.Settings.get().uninhibit_animations();
    const apps = ["org.gnome.Calculator.desktop", "org.gnome.Settings.desktop", "org.gnome.Weather.desktop"];
    global.settings.set_strv("favorite-apps", apps);
    settings.set_string(keys[0], "mark");
    settings.set_int(keys[1], 50);
    const fifty = settings.get_int(keys[1]);
    settings.set_int(keys[1], 0);
    settings.set_int(keys[2], 0);
    settings.set_string(keys[3], "hop");
    await sleep(500);
    const taskbar = ext._core.taskbarController;
    const control = taskbar._attentionController;
    const model = control._attentionModel;
    const getWindows = control._windowsForItem;
    let marked = true;
    // The item has one marked window, of an application not in front, until
    // it is focused and its mark goes.
    control._attentionModel = {
        hasMarks: () => marked, markedWindows: windows => marked ? windows : [], isPreview: () => false,
        applicationOf: window => window.marked ? "marked" : null, sampleWindow: () => null,
        previewFinished: () => {},
    };
    control._windowsForItem = () => [{marked: true}];
    // Counts the plays that start, and those that start while one plays.
    let starts = 0;
    let stacked = 0;
    const startTimes = [];
    control._play = (item, state) => {
        starts++;
        startTimes.push(now());
        if (state.playing)
            stacked++;
        return Object.getPrototypeOf(control)._play.call(control, item, state);
    };
    const item = taskbar.getOrderedApplicationItems().find(entry => entry._taskbarApp?.get_id() === apps[2]);
    control.syncItem(item);
    // Watches whether a timer waits while one plays.
    let timerWhilePlaying = false;
    const end = now() + 2500;
    while (now() < end) {
        const state = control._states.get(item);
        if (state?.playing && state.timeoutId)
            timerWhilePlaying = true;
        await sleep(5);
    }
    const plays = control._states.get(item)?.plays ?? 0;
    // A Hop plays for about 560 ms at the normal speed, so a play starts about
    // that long after the one before, not a second later.
    const spacing = startTimes.slice(1).map((time, index) => Math.round(time - startTimes[index]));
    const backToBack = plays >= 3 && spacing.length >= 3 && spacing.every(gap => gap > 400 && gap < 800);

    // Focusing the window takes its mark and stops the plays.
    marked = false;
    control.syncItem(item);
    const startsAtFocus = starts;
    await sleep(400);
    const actor = item._taskbarIconClickTarget;
    const stopped = !control._states.has(item) && starts === startsAtFocus &&
        Math.abs(actor.translation_x) < 0.5 && Math.abs(actor.translation_y) < 0.5 &&
        Math.abs(actor.scale_x - 1) < 0.01 && Math.abs(actor.scale_y - 1) < 0.01;

    // With no animation a play takes no time: it ends the plays instead of
    // starting the next one at once, again and again.
    settings.set_string(keys[3], "none");
    await sleep(100);
    const startsBefore = starts;
    marked = true;
    control.syncItem(item);
    await sleep(300);
    const noneStarts = starts - startsBefore;
    marked = false;
    control.syncItem(item);

    // Window cards and Start menu applications repeat through their player.
    const {AttentionActorAnimation} = await import(
        `file://${Main.extensionManager.lookup("simple-taskbar@sultech").path}/src/taskbar/attentionAnimation.js`);
    const card = new St.Widget({width: 80, height: 60});
    Main.uiGroup.add_child(card);
    settings.set_string(keys[4], "hop");
    const player = new AttentionActorAnimation(settings, card, keys[4]);
    let cardStarts = 0;
    let cardTimerWhileMoving = false;
    player._play = () => {
        cardStarts++;
        return Object.getPrototypeOf(player)._play.call(player);
    };
    player.sync(true);
    const cardEnd = now() + 2500;
    while (now() < cardEnd) {
        if (player._timeoutId && card.get_transition("translation-y"))
            cardTimerWhileMoving = true;
        await sleep(5);
    }
    const cardPlays = player._plays;
    player.sync(false);
    settings.set_string(keys[4], "none");
    const stillCard = new AttentionActorAnimation(settings, card, keys[4]);
    let noneCardStarts = 0;
    stillCard._play = () => {
        noneCardStarts++;
        return Object.getPrototypeOf(stillCard)._play.call(stillCard);
    };
    stillCard.sync(true);
    await sleep(300);
    stillCard.sync(false);
    card.destroy();

    delete control._play;
    control._attentionModel = model;
    control._windowsForItem = getWindows;
    control.sync();
    keys.forEach(key => settings.reset(key));
    await sleep(300);
    St.Settings.get().inhibit_animations();
    const result = JSON.stringify({fifty, backToBack, stacked, timerWhilePlaying, stopped, noneStarts,
        card: cardPlays >= 3 && cardStarts >= 3, cardTimerWhileMoving, noneCardStarts});
    const expected = JSON.stringify({fifty: 50, backToBack: true, stacked: 0, timerWhilePlaying: false,
        stopped: true, noneStarts: 1, card: true, cardTimerWhileMoving: false, noneCardStarts: 1});
    return result === expected || `${result} plays ${plays} spacing ${spacing} card plays ${cardPlays}`;
};
