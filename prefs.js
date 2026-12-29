// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {
    ExtensionPreferences,
    gettext as _,
} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {addApplicationFoldersPage} from './src/prefs/applicationFoldersDialog.js';
import {addApplicationIconsGroup} from './src/prefs/applicationIconsGroup.js';
import {addEmptyBarScrollCard} from './src/prefs/applicationInteractionGroup.js';
import {addDockAppearanceGroup} from './src/prefs/dockAppearanceGroup.js';
import {addDockBehaviorGroup} from './src/prefs/dockBehaviorGroup.js';
import {addTaskbarBehaviorGroup} from './src/prefs/taskbarBehaviorGroup.js';
import {createBarPreviewTheme} from './src/prefs/barAppearancePreview.js';
import {createBlurMyShellState} from './src/prefs/blurMyShellState.js';
import {addBarLayoutRows, addShapeSizeRows} from './src/prefs/panelShapeRows.js';
import {addPanelItemsPage} from './src/prefs/panelItemsPage.js';
import {addDockItemsPage} from './src/prefs/dockItemsPage.js';
import {addLocationsGroup} from './src/prefs/locationsGroup.js';
import {addStartMenuPage} from './src/prefs/startMenuPage.js';
import {SettingsSignalTracker} from './src/prefs/settingsSignalTracker.js';
import {SettingsSearchController} from './src/prefs/settingsSearchController.js';
import {addFeaturesSection, addProfilesPage} from './src/prefs/featuresSection.js';
import {addModesPage} from './src/prefs/panelModeGroup.js';
import {addAppearancePage, addAppsSection, addAutoHidePage, addBarBehaviorPage, addItemsPage, addLocationsPage, addSizePage} from './src/prefs/panelSubpages.js';
import {PreferencesLayout} from './src/prefs/preferencesLayout.js';
import {addAboutPage} from './src/prefs/aboutPage.js';
import {addStyleSets} from './src/prefs/stylesPage.js';
import {ThemedSettings} from './src/prefs/themedSettings.js';
import {wrapCutLabels} from './src/prefs/wrappingLabels.js';
import {DefaultPanelWindowSettings} from './src/shared/defaultPanelWindowSettings.js';
import {createRoutedSettings} from './src/shared/routedSettings.js';
import {adoptSettings} from './src/shared/settingsRegistry.js';
import {RESOURCE_PATH} from './src/shared/startIcons.js';
import {setPanelPosition} from './src/shared/panelModeProfiles.js';
import {writeChanges} from './src/shared/settingsUtils.js';

// The Panel tab of the Shape and Position page. The look of the taskbar is
// in the options of its style.
function addPanelAppearancePage({
    sizePage,
    settings,
    connectSettings,
    createSettings,
    previewTheme,
}) {
    const barLayout = addBarLayoutRows(sizePage, settings, connectSettings, {
        dock: false,
        previewTheme,
        setPosition: position => {
            writeChanges(createSettings(), positionSettings => setPanelPosition(positionSettings, position));
        },
    });
    addShapeSizeRows(sizePage, barLayout.size, settings, connectSettings, {dock: false});
}

// The signal tracker and the themed settings of the window's pages, all
// released when the window closes.
function trackWindowSettings(window, settings) {
    const settingsSignalTracker = new SettingsSignalTracker();
    // The taskbar pages edit the values of the taskbar theme, and the
    // Dock pages those of the Dock theme.
    const themedSettings = new ThemedSettings(settings);
    const defaultPanelThemedSettings =
        new ThemedSettings(new DefaultPanelWindowSettings(settings));
    const dockThemedSettings = new ThemedSettings(settings, {keyPrefix: 'dock-'});
    window.connect('close-request', () => {
        window._settingsSearch.destroy();
        window._settingsSearch = null;
        window._barPageTabs = null;
        window._modesPage = null;
        window._preferencesLayout.destroy();
        window._preferencesLayout = null;
        settingsSignalTracker.destroy();
        for (const pageSettings of [
            themedSettings,
            defaultPanelThemedSettings,
            dockThemedSettings,
        ])
            pageSettings.destroy();
        settings.destroy();
    });
    const connectSettings = (object, signal, callback) =>
        settingsSignalTracker.connect(object, signal, callback);
    return {connectSettings, themedSettings, defaultPanelThemedSettings, dockThemedSettings};
}

// The bar previews of the taskbar and the Dock, which follow the blur of
// Blur my Shell.
function createPreviewThemes(settings, connectSettings) {
    const blurMyShell = createBlurMyShellState(settings, connectSettings);
    const blurMyShellPanelBlurEnabled =
        blurMyShell.blurMyShellPanelBlurEnabled;
    const previewThemes = {
        panel: createBarPreviewTheme(settings, connectSettings, {dock: false, blurActive: blurMyShellPanelBlurEnabled}),
        dock: createBarPreviewTheme(settings, connectSettings, {dock: true, blurActive: blurMyShell.dockBlurActive}),
    };
    return {blurMyShell, previewThemes};
}

function addStartMenuSection(window, {themeOptions, settings, panelPositions, connectSettings}) {
    const startMenuSection = window._preferencesLayout.addSection({
        title: _('Start Menu'),
        iconName: 'view-app-grid-symbolic',
    });
    const startMenuPage = new Adw.PreferencesPage({title: _('General')});
    const startMenuRow = window._preferencesLayout.addSubpage(startMenuSection, {
        title: startMenuPage.title,
        tooltip: _('Choose the menus and set up the Start button'),
        iconName: 'simple-taskbar-start-button-symbolic',
        page: startMenuPage,
    });
    window._settingsSearch.addSubpage({page: startMenuPage, row: startMenuRow});
    const startMenu = addStartMenuPage({
        ...themeOptions,
        page: startMenuPage,
        section: startMenuSection,
        settings,
        panelPositions,
        connectSettings,
    });
    return {startMenuPage, startMenu};
}

// The Panel and Dock tabs of the Shape and Position page.
function addBarAppearance({size, settings, connectSettings, createSettings, blurMyShell, previewThemes}) {
    addPanelAppearancePage({
        sizePage: size.panel,
        settings,
        connectSettings,
        createSettings,
        previewTheme: previewThemes.panel,
    });
    blurMyShell.setPanelSync(() => previewThemes.panel.refresh());

    addDockAppearanceGroup({
        sizePage: size.dock,
        settings,
        connectSettings,
        createSettings,
        previewTheme: previewThemes.dock,
    });
    blurMyShell.setDockPanelSync(() => previewThemes.dock.refresh());
}

// The Auto-hide and Dodge and the Behavior pages of the taskbar and the Dock.
function addBarBehavior({themeOptions, autoHide, barBehavior, settings, connectSettings, icons, previewThemes}) {
    addEmptyBarScrollCard(barBehavior.panel, settings, connectSettings, {dock: false});
    addTaskbarBehaviorGroup({
        ...themeOptions,
        visibilityPage: autoHide.panel,
        behaviorPage: barBehavior.panel,
        settings,
        connectSettings,
        isolateMonitorsSwitch: icons.isolateMonitorsSwitch,
        previewTheme: previewThemes.panel,
    });
    addEmptyBarScrollCard(barBehavior.dock, settings, connectSettings, {dock: true});
    addDockBehaviorGroup({
        ...themeOptions,
        visibilityPage: autoHide.dock,
        behaviorPage: barBehavior.dock,
        settings,
        connectSettings,
        previewTheme: previewThemes.dock,
    });
}

// The Contents pages of the taskbar and the Dock.
function addBarItems({themeOptions, items, settings, connectSettings, panelPositions, startMenu, previewThemes}) {
    addPanelItemsPage({
        ...themeOptions,
        settings,
        connectSettings,
        page: items.panel,
        panelPositions,
        followAppAlignmentSwitch: startMenu.followAppAlignmentSwitch,
        previewTheme: previewThemes.panel,
    });
    addDockItemsPage({
        ...themeOptions,
        page: items.dock,
        settings,
        connectSettings,
        panelPositions,
        previewTheme: previewThemes.dock,
    });
}

// The Folders pages of the taskbar and the Dock.
function addFolderPages(window, {appPages, settings, connectSettings, previewThemes}) {
    for (const dock of [false, true]) {
        const pages = dock ? appPages.dock : appPages.panel;
        addApplicationFoldersPage({
            window,
            page: pages.folders,
            animationsPage: pages.animations,
            settings,
            connectSettings,
            dock,
            previewTheme: dock ? previewThemes.dock : previewThemes.panel,
        });
    }
}

// Opens the page the extension asks for (target-prefs-page), now and
// whenever it asks again.
function connectRequestedPage(window, {settings, connectSettings, startMenuPage, size}) {
    const showRequestedPage = () => {
        const target = settings.get_string('target-prefs-page');
        if (target === 'start-menu')
            window._preferencesLayout.showPage(startMenuPage);
        if (target === 'taskbar' || target === 'dock') {
            for (const selectTab of window._barPageTabs)
                selectTab(target === 'dock');
            size.show(target === 'dock');
        }

        if (target)
            settings.set_string('target-prefs-page', '');
    };
    connectSettings(settings, 'changed::target-prefs-page', showRequestedPage);
    showRequestedPage();
}

export default class SimpleTaskbarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        Gio.resources_register(Gio.Resource.load(`${this.path}/simple-taskbar.gresource`));
        Gtk.IconTheme.get_for_display(window.get_display()).add_resource_path(`${RESOURCE_PATH}/icons`);
        window.set_default_size(960, 760);
        window.set_search_enabled(false);
        window._preferencesLayout = new PreferencesLayout(window);
        window._settingsSearch = new SettingsSearchController(window);
        window._barPageTabs = [];
        window._preferencesLayout.addHeaderButton(window._settingsSearch.createButton());
        const createSettings = () => createRoutedSettings(adoptSettings(this.getSettings()),
            adoptSettings(this.getSettings(`${this.metadata['settings-schema']}.legacy`)));
        window._settings = createSettings();
        const settings = window._settings;
        const {connectSettings, ...themed} = trackWindowSettings(window, settings);
        const {blurMyShell, previewThemes} = createPreviewThemes(settings, connectSettings);
        // Every builder of the bar pages gets the themed settings of each
        // bar and the window.
        const themeOptions = {...themed, window};
        const panelPositions = [
            {value: 'left', label: _('Left')},
            {value: 'center', label: _('Center')},
            {value: 'right', label: _('Right')},
        ];

        const modesPage = addModesPage({window, settings, createSettings, connectSettings});
        window._modesPage = modesPage;

        const size = addSizePage({window, settings, connectSettings});
        const appearance = addAppearancePage({window, settings, connectSettings});
        const appPages = addAppsSection({...themeOptions, settings, connectSettings});
        const locations = addLocationsPage({window, settings, connectSettings});
        const autoHide = addAutoHidePage({window, settings, connectSettings});
        const items = addItemsPage({window, settings, connectSettings});
        const barBehavior = addBarBehaviorPage({window, settings, connectSettings});
        const {startMenuPage, startMenu} = addStartMenuSection(window,
            {themeOptions, settings, panelPositions, connectSettings});

        addFeaturesSection({window, settings, connectSettings});
        const profilesPage = addProfilesPage({window, settings, createSettings, connectSettings});

        addBarAppearance({size, settings, connectSettings, createSettings, blurMyShell, previewThemes});
        const icons = addApplicationIconsGroup({
            appPages,
            previewThemes,
            settings,
            connectSettings,
        });
        addStyleSets({window, settings, connectSettings, appearance});
        addBarBehavior({themeOptions, autoHide, barBehavior, settings, connectSettings, icons, previewThemes});
        addBarItems({themeOptions, items, settings, connectSettings, panelPositions, startMenu, previewThemes});
        addFolderPages(window, {appPages, settings, connectSettings, previewThemes});

        addLocationsGroup({
            page: locations.panel,
            dockPage: locations.dock,
            previewThemes,
            settings,
            connectSettings,
        });

        addAboutPage(window);
        window._settingsSearch.setPages([
            modesPage,
            profilesPage,
        ]);
        window._preferencesLayout.attach();
        // No text of the preferences is cut: what libadwaita would cut
        // wraps (tests/textCrop.js), and the window is never narrower than
        // the wrapped texts need.
        wrapCutLabels(window);
        window._preferencesLayout.fitNarrowestWidth();
        connectRequestedPage(window, {settings, connectSettings, startMenuPage, size});
    }
}
