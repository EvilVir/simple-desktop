// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// The schema key has no choices list: a stored value outside the list would
// read back as the default, which would turn the removed 'highlight' choice
// into 'zoom' instead of the 'none' it behaved like.
export function appFolderPopupHoverAnimation(settings) {
    const value = settings.get_string('app-folder-popup-hover-animation');
    return value === 'zoom' || value === 'lift' ? value : 'none';
}
