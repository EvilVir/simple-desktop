// SPDX-License-Identifier: GPL-2.0-or-later
// Closed style pages are freed: a set page and a group page with every part
// and state shown, opened and closed again and again, leave nothing behind
// that holds them, nor the groups of rows each state replaced. The
// handlers of their rows go with the rows (GroupPage._rowSignals,
// SetPage._rowSignals) and the widgets of a closed page are disposed
// (styleGroupPage.js:disposeTree); before, handlers that held the widgets
// around them kept every page, and a window that opened about 460 group
// pages aborted ("Too many GWeakRef registered").
import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import System from 'system';
import {find, findAll, openPreferences, wait} from './prefsWindow.js';

const window = openPreferences();
const navigation = window._stylesNavigation;
window._preferencesLayout.showPage(navigation);
await wait(200);
const {GROUP_STYLES} = await import('../src/shared/styleGroups.js');
const activate = title => find(navigation.visible_page, widget => widget instanceof Adw.ActionRow &&
    !(widget instanceof Adw.ExpanderRow) && widget.get_mapped() && widget.title === title).emit('activated');
// Picks a part or a state of the group page shown.
const pick = name => {
    const switcher = findAll(navigation.visible_page, widget => widget._names?.includes(name) ||
        (widget instanceof Adw.ToggleGroup && widget.get_toggle_by_name(name)))[0];
    switcher.active_name = name;
};
const states = GROUP_STYLES.filter(({group}) => group.id === 'appButtons');
const group = states[0].group;
// A page held by a JS property: GJS keeps the wrapper of such a page while
// anything holds the page, so the weak reference goes only with the page.
const track = widget => {
    widget._freedProbe = true;
    pages.push(new WeakRef(widget));
};
const pages = [];
const groups = [];
const trackGroups = () => {
    for (const widget of findAll(navigation.visible_page, child => child instanceof Adw.PreferencesGroup)) {
        if (!widget._freedProbe) {
            widget._freedProbe = true;
            groups.push(new WeakRef(widget));
        }
    }
};
// ROUNDS=600 opens more pages than the window could before.
const rounds = Number(GLib.getenv('ROUNDS') ?? 3);
for (let round = 0; round < rounds; round++) {
    activate('Dark Acrylic');
    await wait(rounds > 3 ? 20 : 100);
    track(navigation.visible_page);
    activate(group.title);
    await wait(rounds > 3 ? 20 : 100);
    track(navigation.visible_page);
    for (const {part, state} of rounds > 3 ? states.slice(0, 2) : states) {
        pick(part.id);
        pick(state);
        await wait(rounds > 3 ? 5 : 30);
        if (rounds <= 3)
            trackGroups();
    }
    navigation.pop();
    await wait(rounds > 3 ? 10 : 50);
    navigation.pop();
    await wait(rounds > 3 ? 10 : 50);
}
// Each pass frees one more level of the widgets of a closed page. A
// widget a weak reference gave keeps alive until the next job, so the
// count is taken in a job of its own.
const living = list => list.filter(widget => widget.deref()).length;
let alive = 0;
let aliveGroups = 0;
for (let pass = 0; pass < 40; pass++) {
    System.gc();
    await wait(50);
    alive = living(pages);
    aliveGroups = living(groups);
    if (!alive && !aliveGroups)
        break;
    await wait(10);
}
window.close();
if (alive || aliveGroups) {
    throw new Error(`${alive} of the ${pages.length} closed style pages and ${aliveGroups} of their ` +
        `${groups.length} groups are still alive`);
}
print(`All ${pages.length} closed style pages and their ${groups.length} groups were freed`);
