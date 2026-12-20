// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {
    STYLE_APP_BUTTON_SAMPLE_KEY,
    STYLE_ASSIGNMENTS_KEY,
    isSetInUse,
    librarySet,
} from '../shared/styles.js';
import {
    STYLE_PREVIEW_KEY,
    endPreview,
    inUseAssignments,
    readPreview,
    startPreview,
} from '../shared/styleSetState.js';
import {readLibrary} from './styleNames.js';
import {syncAppButtonSample} from './styleGroupPage.js';
import {createSetsGroup} from './stylesSetList.js';

// The desktop shows the styles of the set whose pages are open, while that
// set is not in use, and goes back to the set in use when they close.
function syncPreview(navigation, settings) {
    if (navigation._styleClosing)
        return;
    const ref = navigation.visible_page?._styleSetRef ?? null;
    const library = readLibrary(settings);
    const set = ref ? librarySet(library, ref) : null;
    if (!set || isSetInUse(ref, set, inUseAssignments(settings, library))) {
        endPreview(settings);
        return;
    }
    if (readPreview(settings)?.ref !== ref)
        startPreview(settings, ref, set);
}

// The style sets, at the end of the Appearance page. Set pages open inside
// that page.
export function addStyleSets({window, settings, connectSettings, appearance}) {
    const navigation = appearance.navigation;
    window._stylesNavigation = navigation;
    // A preview left behind by preferences that were killed.
    endPreview(settings);
    const sync = () => syncPreview(navigation, settings);
    navigation.connect('notify::visible-page', sync);
    const syncSample = () => syncAppButtonSample(navigation, settings);
    navigation.connect('notify::visible-page', syncSample);
    navigation.connect('map', syncSample);
    navigation.connect('unmap', syncSample);
    settings.reset(STYLE_APP_BUTTON_SAMPLE_KEY);
    connectSettings(settings, `changed::${STYLE_PREVIEW_KEY}`, sync);
    connectSettings(settings, `changed::${STYLE_ASSIGNMENTS_KEY}`, sync);
    window.connect('close-request', () => {
        window._stylesNavigation = null;
        navigation._styleClosing = true;
        syncSample();
        endPreview(settings);
    });
    const group = createSetsGroup(window, settings, connectSettings);
    appearance.setFooter(group);
    return group;
}
