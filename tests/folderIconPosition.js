// SPDX-License-Identifier: GPL-2.0-or-later
// The icon position of the single-icon folder arrangements: which member it
// picks, the folder field that overrides it and the style option.

import {
    FOLDER_ICON_STYLE_CHOICES,
    folderIconMembers,
    folderIconPositionIndex,
    isSingleIconStyle,
} from '../src/shared/folderIconStyles.js';
import {
    decodePinnedFolder,
    encodePinnedFolder,
    knownFolderIconPosition,
    pinnedFolderIsValid,
} from '../src/shared/pinnedItemFormat.js';
import {PAGES} from '../src/shared/styleOptionPages/appButtons.js';
import {normalizeOptions, optionStyleId, validOptionValue} from '../src/shared/styleOptions.js';

function check(condition, message) {
    if (!condition)
        throw new Error(message);
}

// 1 is the first and -1 the last; 0 counts as 1; past either end the
// nearest member; no members, no index.
const cases = [
    [1, 4, 0], [2, 4, 1], [4, 4, 3], [-1, 4, 3], [-2, 4, 2], [-4, 4, 0],
    [9, 4, 3], [-9, 4, 0], [0, 4, 0], [1, 1, 0], [-1, 1, 0], [9, 1, 0], [-9, 1, 0], [0, 1, 0],
    [1, 0, -1], [-1, 0, -1], [0, 0, -1], [Number.NaN, 4, 0], [1.5, 4, 0], [undefined, 4, 0],
];
for (const [position, count, index] of cases) {
    const found = folderIconPositionIndex(position, count);
    check(found === index, `Position ${position} of ${count} picks ${found}, expected ${index}`);
}

// Only First and Lead pick one member; the others draw them all.
const members = ['a', 'b', 'c', 'd'];
for (const style of ['first', 'lead'])
    check(isSingleIconStyle(style), `${style} shows a single icon`);
for (const [style] of FOLDER_ICON_STYLE_CHOICES.filter(([id]) => !['first', 'lead'].includes(id))) {
    check(!isSingleIconStyle(style) && folderIconMembers(style, -1, members) === members,
        `${style} draws all members whatever the position`);
}
const picked = (position, hidden) => folderIconMembers('first', position, members, hidden).join();
check(picked(1) === 'a' && picked(2) === 'b' && picked(-1) === 'd' && picked(-2) === 'c' &&
    picked(9) === 'd' && picked(-9) === 'a' && picked(0) === 'a', 'First picks the member of its position');
check(folderIconMembers('lead', 1, []).length === 0, 'A folder without members draws none');
// Hidden members do not count; with every member hidden all count.
const hidden = new Set(['a', 'c']);
check(picked(1, hidden) === 'b' && picked(2, hidden) === 'd' && picked(-1, hidden) === 'd' &&
    picked(-2, hidden) === 'b' && picked(9, hidden) === 'd', `Hide counts only shown members: ${picked(1, hidden)}`);
check(picked(-1, new Set(members)) === 'd' && picked(1, new Set()) === 'a',
    'With every member hidden, or none, all members count');

// The arrangements keep their ids under their new names.
const labels = Object.fromEntries(FOLDER_ICON_STYLE_CHOICES);
check(labels.first === 'Single icon' && labels.lead === 'Single icon with counter',
    `The single-icon arrangements are named ${labels.first} and ${labels.lead}`);

// The folder field: optional, an integer within the setting's range, and a
// bad value neither invalidates the folder nor overrides the style.
const plain = encodePinnedFolder('f', 'F', ['x.desktop', 'y.desktop']);
check(pinnedFolderIsValid(plain) && knownFolderIconPosition(decodePinnedFolder(plain).iconPosition) === null,
    'A folder without the field follows the style');
for (const position of [1, -1, 2, -2, 99, -99, 0]) {
    const value = encodePinnedFolder('f', 'F', ['x.desktop', 'y.desktop'], {iconPosition: position});
    check(pinnedFolderIsValid(value) && knownFolderIconPosition(decodePinnedFolder(value).iconPosition) === position,
        `The folder keeps position ${position}`);
}
for (const bad of ['2', 1.5, 100, -100, null, true, [1], {}]) {
    const value = encodePinnedFolder('f', 'F', ['x.desktop', 'y.desktop'], {style: 'first', iconPosition: bad});
    check(pinnedFolderIsValid(value) && knownFolderIconPosition(decodePinnedFolder(value).iconPosition) === null &&
        decodePinnedFolder(value).style === 'first', `A folder with position ${JSON.stringify(bad)} stays valid`);
}

// The style option sits right under Arrangement, shows for the single-icon
// arrangements only and belongs to the folder icon style.
const options = PAGES['appButtons-folderIcons'][0].groups[0].options;
const index = options.findIndex(option => option.key === 'app-folder-icon-position');
check(index === options.findIndex(option => option.key === 'app-folder-icon-style') + 1,
    'Icon position follows Arrangement');
const option = options[index];
check(option.title === 'Icon position' && option.subtitle && option.kind === 'folder-icon-position',
    'The option is an icon position row with a subtitle');
for (const [style] of FOLDER_ICON_STYLE_CHOICES) {
    const shown = option.visible(key => key === 'app-folder-icon-style' ? style : null);
    check(shown === ['first', 'lead'].includes(style), `Icon position shows for ${style}: ${shown}`);
}
check(optionStyleId('app-folder-icon-position') === optionStyleId('app-folder-icon-style'),
    'The position is an option of the folder icon style');
for (const value of [1, -1, 0, 99, -99])
    check(validOptionValue('app-folder-icon-position', value), `${value} is a valid position`);
for (const value of [100, -100, 1.5, '1', null])
    check(!validOptionValue('app-folder-icon-position', value), `${value} is not a valid position`);
check(normalizeOptions({'app-folder-icon-position': -2})['app-folder-icon-position'] === -2 &&
    !('app-folder-icon-position' in normalizeOptions({'app-folder-icon-position': 200})),
'A style keeps a valid position and drops an invalid one');
