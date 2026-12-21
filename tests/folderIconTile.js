// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The folder icon of a built-in set as the Shell draws it: the style the set
// assigns to the folder icon and the app-folder-icon-* keys it gives
// (styleKeyBackend.js:_resolve). tests/builtinSets.js and
// tests/originalSets.js check that no built-in set draws a tile behind the
// member icons (user decision 2026-12-21).

import {
    builtinSetRef,
    librarySet,
    parseLibrary,
    serializeLibrary,
    setAssignments,
} from '../src/shared/styles.js';
import {libraryEffectiveStyle} from '../src/shared/styleInheritance.js';
import {drawnPlaceStyle, stylePlace, styleFieldValue} from '../src/shared/stylePlaces.js';

const FOLDER_ICON_STYLE = 'appButtons-folderIcons-normal';

// Returns {style, keys} of the folder icon of the built-in set id, or throws
// when the set leaves the folder icon unstyled (the stock tile).
export function drawnFolderIcon(setId) {
    const library = parseLibrary(serializeLibrary({sets: {}, builtinSets: {}}));
    const ref = builtinSetRef(setId);
    const set = librarySet(library, ref);
    const assigned = setAssignments(ref, set).folderIcon;
    if (assigned !== `${ref}/${FOLDER_ICON_STYLE}`)
        throw new Error(`${setId} assigns ${assigned} to the folder icon`);
    const place = stylePlace('folderIcon');
    const style = drawnPlaceStyle(place.id, libraryEffectiveStyle(library, assigned));
    const keys = Object.fromEntries(place.entries.map(([key, field]) =>
        [key, styleFieldValue(style, field, 'default')]));
    return {style, keys};
}

// Throws unless the folder icon of the built-in set has Background and
// Border switched off and draws a fully transparent tile without a border.
export function assertNoFolderTile(setId) {
    const {style, keys} = drawnFolderIcon(setId);
    if (style.background.source !== 'theme' || style.border.source !== 'theme')
        throw new Error(`${setId} folder icon has background ${style.background.source} and border ` +
            `${style.border.source}, expected both off`);
    const tile = [keys['app-folder-icon-background-transparency'], keys['app-folder-icon-border-width']];
    if (tile[0] !== 100 || tile[1] !== 0)
        throw new Error(`${setId} folder icon draws transparency ${tile[0]} and border width ${tile[1]}`);
}
