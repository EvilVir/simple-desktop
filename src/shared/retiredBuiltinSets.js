// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import {readShippedJson} from './builtinSetHistory.js';
import {STYLE_ASSIGNMENTS_KEY, STYLE_LIBRARY_KEY, STYLE_PREVIEW_KEY, addSet, batched, builtinSetRef, parseLibrary,
    serializeLibrary, setWithChanges, splitStyleRef, styleRef, writeAssignments} from './styles.js';
import {readPreview} from './styleSetState.js';

// The built-in sets removed on 2026-12-28 without a set that replaces them.
// A desktop that uses one, or holds changes to one, keeps it as a set of the
// user with the same name, look and settings. retiredBuiltinSets.json holds
// the sets as they last shipped and is read only for such a desktop. Their
// ids are not used again.
export const RETIRED_BUILTIN_SETS = Object.freeze(['airDark', 'airLight', 'signalDark', 'signalLight', 'outlineDark',
    'outlineLight', 'horizonDark', 'horizonLight']);

const SETS_FILE = 'retiredBuiltinSets.json';

function storedChanges(text) {
    try {
        const changes = JSON.parse(text || '{}')?.builtinSets;
        return changes && typeof changes === 'object' ? changes : {};
    } catch {
        return {};
    }
}

// Runs before anything reads the library, which drops the changes of a set
// that no longer ships. The library, the preview and the assignments go in
// one write: a stop in between would leave the desktop on the removed set,
// and the next start would keep it a second time, without the changes. A set
// that was only previewed is not kept: the preview left behind ends at the
// next start.
export function keepRetiredBuiltinSets(settings) {
    const text = settings.get_string(STYLE_LIBRARY_KEY);
    const changes = storedChanges(text);
    const assignments = settings.get_value(STYLE_ASSIGNMENTS_KEY).deepUnpack();
    const preview = readPreview(settings);
    const inUse = new Set(Object.values(preview?.restore ?? assignments).map(ref => splitStyleRef(ref)?.setRef));
    const kept = RETIRED_BUILTIN_SETS.filter(id => id in changes || inUse.has(builtinSetRef(id)));
    if (!kept.length)
        return;

    let shipped;
    try {
        shipped = readShippedJson(SETS_FILE);
    } catch (error) {
        // Nothing is written, so a later start can still keep the sets.
        logError(error, 'Simple Taskbar: reading the removed built-in sets');
        return;
    }
    let library = parseLibrary(text);
    const refs = new Map();
    for (const id of kept) {
        const set = shipped.sets[id];
        const added = addSet(library, setWithChanges({...set, settings: {...shipped.settings, ...set.settings}}, changes[id]));
        library = added.library;
        refs.set(builtinSetRef(id), added.ref);
    }
    const moved = named => Object.fromEntries(Object.entries(named).map(([placeId, ref]) => {
        const {setRef, styleId} = splitStyleRef(ref) ?? {};
        return [placeId, refs.has(setRef) ? styleRef(refs.get(setRef), styleId) : ref];
    }));
    batched(settings, target => {
        target.set_string(STYLE_LIBRARY_KEY, serializeLibrary(library));
        if (preview) {
            target.set_string(STYLE_PREVIEW_KEY, JSON.stringify(
                {...preview, ref: refs.get(preview.ref) ?? preview.ref, restore: moved(preview.restore)}));
        }
        writeAssignments(target, moved(assignments));
    });
}
