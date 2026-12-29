// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {addWindowsXpColorCards} from './panelPreferenceRows.js';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {defaultPanelWindowsEnabled} from '../shared/panelApplicationVisibility.js';
import {watchBarLabels} from './panelLabels.js';
import {SettingsPage} from './settingsSubpage.js';

// A page with a Panel and a Dock tab.
function addBarSettingsPage({
    window, settings, connectSettings, barTitles = null, title = barTitles[0], tooltip, iconName, availableInWindowsXp = false,
    panelAvailable = () => true, panelAvailabilityKeys = [], parentSection = null,
}) {
    const panelLabel = _('Panel');
    const dockLabel = _('Dock');
    const panel = new SettingsPage(title);
    const dock = new SettingsPage(title);
    const stack = new Gtk.Stack({vexpand: true});
    stack.add_child(panel.page);
    stack.add_child(dock.page);
    const windowsXp = () => settings.get_boolean('windows-xp-theme-enabled');

    const panelButton = new Gtk.ToggleButton({label: panelLabel, active: true});
    const dockButton = new Gtk.ToggleButton({label: dockLabel, group: panelButton});
    const buttons = new Gtk.Box({css_classes: ['linked'], halign: Gtk.Align.CENTER});
    buttons.append(panelButton);
    buttons.append(dockButton);
    const clamp = new Adw.Clamp({
        maximum_size: 600,
        tightening_threshold: 400,
        margin_start: 12,
        margin_end: 12,
        margin_top: 12,
        margin_bottom: 12,
        child: buttons,
    });
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    box.append(clamp);
    box.append(stack);
    const page = box;
    const layout = window._preferencesLayout;
    const section = parentSection ?? layout.addSection({title, iconName, page});
    const row = parentSection ? layout.addSubpage(section, {title, tooltip, iconName, page}) : section.header;
    if (!parentSection)
        row.tooltip_text = tooltip;
    if (barTitles)
        watchBarLabels(settings, connectSettings, index => layout.setSectionTitle(section, barTitles[index]));
    const dockAvailable = () => settings.get_boolean('dock-mode');

    for (const [button, root, label, isIncluded] of [
        [panelButton, panel.page, panelLabel, panelAvailable],
        [dockButton, dock.page, dockLabel, dockAvailable],
    ]) {
        button.connect('toggled', () => {
            if (button.active)
                stack.visible_child = root;
        });
        window._settingsSearch.addSubpage({
            page,
            row,
            root,
            isIncluded,
            extraPath: () => clamp.visible ? [label] : [],
            keywords: barTitles ?? [],
            select: () => {
                button.active = true;
            },
        });
    }

    let dockWasAvailable = false;
    const syncMode = () => {
        const panelVisible = panelAvailable();
        const dockVisible = dockAvailable();
        if (!dockVisible)
            panelButton.active = true;
        else if (!panelVisible || !dockWasAvailable)
            dockButton.active = true;
        dockWasAvailable = dockVisible;
        clamp.visible = panelVisible && dockVisible;
        const available = (panelVisible || dockVisible) && (availableInWindowsXp || !windowsXp());
        if (parentSection)
            row.visible = available;
        else
            layout.setSectionVisible(section, available);
    };
    for (const key of ['dock-mode', 'windows-xp-theme-enabled', ...panelAvailabilityKeys])
        connectSettings(settings, `changed::${key}`, syncMode);
    syncMode();
    const selectTab = forDock => {
        const button = dockAvailable() && (forDock || !panelAvailable()) ? dockButton : panelButton;
        button.active = true;
    };
    window._barPageTabs.push(selectTab);
    const show = forDock => {
        selectTab(forDock);
        layout.showPage(page);
    };
    return {panel, dock, show};
}

export function addSizePage(options) {
    return addBarSettingsPage({
        ...options,
        title: _('Shape and Position'),
        tooltip: _('Screen edge, shape, length and floating'),
        iconName: 'preferences-desktop-display-symbolic',
    });
}

// The Appearance page: the list of the style sets. Every appearance setting
// is an option of a style. Set pages open inside the page.
export function addAppearancePage({window, settings, connectSettings}) {
    const title = _('Appearance');
    const navigation = new Adw.NavigationView();
    const page = new Adw.PreferencesPage({title});
    const rootPage = new Adw.NavigationPage({title, child: page});
    navigation.add(rootPage);
    const schemes = addWindowsXpColorCards(page, settings, connectSettings);
    const syncSchemes = () => {
        schemes.visible = settings.get_boolean('windows-xp-theme-enabled');
    };
    connectSettings(settings, 'changed::windows-xp-theme-enabled', syncSchemes);
    syncSchemes();
    const layout = window._preferencesLayout;
    const section = layout.addSection({title, iconName: 'preferences-color-symbolic', page: navigation});
    section.header.tooltip_text = _('Style Sets');
    window._settingsSearch.addSubpage({
        page: navigation,
        row: section.header,
        root: page,
        select: () => navigation.pop_to_page(rootPage),
    });
    return {
        navigation,
        header: section.header,
        setFooter: group => page.add(group),
        show: () => layout.showPage(navigation),
    };
}

export function addItemsPage(options) {
    return addBarSettingsPage({
        ...options,
        barTitles: [_('Taskbar Contents'), _('Panel Contents'), _('Dock & Panel Contents')],
        tooltip: _('Order, visibility, and spacing of items'),
        iconName: 'view-list-symbolic',
        availableInWindowsXp: true,
    });
}

export function addLocationsPage(options) {
    const {settings} = options;
    return addBarSettingsPage({
        ...options,
        title: _('Locations'),
        tooltip: _('Folders, drives, and Trash'),
        iconName: 'folder-symbolic',
        panelAvailable: () => !settings.get_boolean('default-gnome-panel') && !settings.get_boolean('dock-mode'),
        panelAvailabilityKeys: ['default-gnome-panel'],
    });
}

export function addAppsSection(options) {
    const {window, settings} = options;
    const section = window._preferencesLayout.addSection({
        title: _('Apps'),
        iconName: 'preferences-desktop-apps-symbolic',
    });
    const pages = {panel: {}, dock: {}};
    const panelAvailable = () => defaultPanelWindowsEnabled(settings) ||
        (!settings.get_boolean('dock-mode') && !settings.get_boolean('default-gnome-panel'));
    for (const {id, ...row} of [
        {
            id: 'interaction',
            title: _('App Actions'),
            tooltip: _('Clicking, scrolling, hovering, and window previews'),
            iconName: 'input-mouse-symbolic',
        },
        {
            id: 'grouping',
            title: _('Grouping and Overflow'),
            tooltip: _('Pinned apps, window grouping, overflow, and isolation'),
            iconName: 'view-restore-symbolic',
        },
        {
            id: 'folders',
            title: _('Folders'),
            tooltip: _('Group applications into folders'),
            iconName: 'folder-open-symbolic',
        },
        {
            id: 'animations',
            title: _('Animations'),
            tooltip: _('Click, hover and window minimize animations'),
            iconName: 'starred-symbolic',
        },
    ]) {
        const {panel, dock} = addBarSettingsPage({
            ...options,
            availableInWindowsXp: true,
            ...row,
            parentSection: section,
            panelAvailable,
            panelAvailabilityKeys: ['default-gnome-panel', 'default-panel-show-running-windows', 'panel-position'],
        });
        pages.panel[id] = panel;
        pages.dock[id] = dock;
    }
    return pages;
}

export function addAutoHidePage(options) {
    return addBarSettingsPage({
        ...options,
        title: _('Auto-hide and Dodge'),
        tooltip: _('When to hide and how to reveal'),
        iconName: 'view-reveal-symbolic',
        availableInWindowsXp: true,
    });
}

export function addBarBehaviorPage(options) {
    return addBarSettingsPage({
        ...options,
        barTitles: [_('Taskbar Behavior'), _('Panel Behavior'), _('Dock & Panel Behavior')],
        tooltip: _('Scroll actions, menus, notifications, and multiple monitors'),
        iconName: 'preferences-system-symbolic',
        availableInWindowsXp: true,
    });
}
