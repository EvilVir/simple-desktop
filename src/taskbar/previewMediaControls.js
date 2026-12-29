// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {MprisPlayerWatcher} from './mprisPlayerWatcher.js';
import {PreviewVolumeButton} from './previewVolumeButton.js';

const MAX_PLAYERS_PER_APP = 3;

function lastSegment(id) {
    return id.slice(id.lastIndexOf('.') + 1);
}

function desktopEntryMatchesApp(entry, app) {
    const appSystem = Shell.AppSystem.get_default();
    const desktopId = `${entry}.desktop`;
    if (appSystem.lookup_app(desktopId) === app ||
        appSystem.lookup_heuristic_basename(desktopId) === app)
        return true;

    // Flatpak apps such as org.mozilla.firefox may report a short name.
    const entryId = entry.toLowerCase();
    const appId = app.get_id().toLowerCase().replace(/\.desktop$/, '');
    return entryId === appId || entryId === lastSegment(appId) || appId === lastSegment(entryId);
}

function playerMatchesApp(player, app, windows) {
    if (player.desktopEntry && desktopEntryMatchesApp(player.desktopEntry, app))
        return true;
    // Web apps share the process of their browser, which names its desktop entry.
    if (!player.desktopEntry && player.pid && windows.some(window => window.get_pid() === player.pid))
        return true;
    return player.identity !== '' && player.identity.toLowerCase() === app.get_name()?.toLowerCase();
}

// The windows a player can belong to: those of its process, or all without one.
function ownerWindows(player, windows) {
    const owners = windows.filter(window => player.pid && window.get_pid() === player.pid);
    return owners.length > 0 ? owners : windows;
}

function entriesKey(entries) {
    return entries.map(({player, window}) => `${player.busName}:${window?.get_id() ?? ''}`).join();
}

export class PreviewMediaControls {
    constructor(onPlayersChanged, onVolumePopoverChanged) {
        this._onPlayersChanged = onPlayersChanged;
        this._onVolumePopoverChanged = onVolumePopoverChanged;
        this._volumeButton = null;
        this._shownKey = '';
        this._controls = new Map();
        this._watcher = new MprisPlayerWatcher(() => this._playersChanged());
    }

    destroy() {
        this.deactivate();
        this._watcher.destroy();
        this._watcher = null;
        this._controls.clear();
        this._onPlayersChanged = null;
        this._onVolumePopoverChanged = null;
    }

    // The volume popover that is open. It lies outside the preview menu.
    get volumePopover() {
        return this._volumeButton?.popover ?? null;
    }

    contains(actor) {
        return [...this._controls.keys()].some(controls => controls.contains(actor));
    }

    deactivate() {
        for (const {volumeButton} of this._controls.values())
            volumeButton.deactivate();
    }

    // Pairs the players of the app with their window among the shown ones, or
    // with null when several windows of the app could own the player.
    getEntries(app, windows) {
        const entries = this._findEntries(app, windows);
        this._shownKey = entriesKey(entries);
        return entries;
    }

    entriesChanged(app, windows) {
        return entriesKey(this._findEntries(app, windows)) !== this._shownKey;
    }

    _findEntries(app, windows) {
        const appWindows = app.get_windows().filter(window => !window.skip_taskbar);
        return this._watcher.players
            .filter(player => playerMatchesApp(player, app, appWindows))
            .map(player => ({player, owners: ownerWindows(player, appWindows)}))
            .filter(({owners}) => owners.some(window => windows.includes(window)))
            .slice(0, MAX_PLAYERS_PER_APP)
            .map(({player, owners}) => ({player, window: owners.length === 1 ? owners[0] : null}));
    }

    createControls(player, app) {
        const actor = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-media',
            x_align: Clutter.ActorAlign.CENTER,
            reactive: true,
        });
        const buttons = new St.BoxLayout({
            style_class: 'simple-taskbar-preview-media-buttons',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });
        actor.add_child(buttons);
        const createButton = (iconName, accessibleName, getMethod) => {
            const button = new St.Button({
                style_class: 'simple-taskbar-preview-media-button',
                can_focus: true,
                track_hover: true,
                accessible_name: accessibleName,
                child: new St.Icon({icon_name: iconName, icon_size: 16}),
            });
            button.connect('clicked', () => player.call(getMethod()));
            buttons.add_child(button);
            return button;
        };
        const previous = createButton('media-skip-backward-symbolic', _('Previous'), () => 'Previous');
        const play = createButton('media-playback-start-symbolic', _('Play'),
            () => player.playing ? 'Pause' : 'Play');
        const next = createButton('media-skip-forward-symbolic', _('Next'), () => 'Next');
        const volumeButton = new PreviewVolumeButton(player, app, open => {
            if (open) {
                this._volumeButton?.popover.dismiss();
                this._volumeButton = volumeButton;
            } else if (this._volumeButton === volumeButton) {
                this._volumeButton = null;
            } else {
                return;
            }
            this._onVolumePopoverChanged?.(open);
        });
        buttons.add_child(volumeButton);
        const sync = () => {
            for (const [button, sensitive] of [
                [previous, player.canGoPrevious],
                [play, player.canPlayPause],
                [next, player.canGoNext],
            ]) {
                button.reactive = sensitive;
                button.can_focus = sensitive;
                button.opacity = sensitive ? 255 : 80;
            }
            play.child.icon_name = player.playing
                ? 'media-playback-pause-symbolic'
                : 'media-playback-start-symbolic';
            play.accessible_name = player.playing ? _('Pause') : _('Play');
            volumeButton.syncPlayer();
        };
        this._controls.set(actor, {sync, volumeButton});
        actor.connect('destroy', () => this._controls.delete(actor));
        sync();
        return actor;
    }

    _playersChanged() {
        this._onPlayersChanged();
        for (const {sync} of this._controls.values())
            sync();
    }
}
