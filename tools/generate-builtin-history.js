// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// Generates src/shared/builtinSetHistory.json: a hash of every value the
// built-in sets shipped in each version of src/shared/builtinStyleSets.js
// and src/shared/builtinOriginalSets.js in the git history (up to and
// including the given revision, HEAD by default). Each version is read two
// ways, both brought to this version by normalizeSet: its data as this
// code normalizes it, and the sets as that version's own styles.js gave
// them (what a copy stored then holds). styles.js reads the file to tell
// the user's changes in a full copy of a built-in set stored before the
// library kept only the changes. Run again after any change of the
// built-in sets is merged:
//   GSETTINGS_BACKEND=memory gjs -m tools/generate-builtin-history.js [<revision>]

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import {INHERIT_FIELDS, normalizeSet, styleUnit} from '../src/shared/styles.js';
import {historyKey} from '../src/shared/builtinSetHistory.js';
import {GROUP_STYLES} from '../src/shared/styleGroupData.js';

const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_path();
const OUTPUT = `${REPO_ROOT}/src/shared/builtinSetHistory.json`;
const DATA_FILES = ['src/shared/builtinStyleSets.js', 'src/shared/builtinOriginalSets.js'];
const ABSENT = {absent: true};
// The sets a desktop may hold as a full copy. The library has kept only the
// changes of a built-in set since before the others were added.
const STORED_WHOLE = new Set(['darkAcrylic', 'lightAcrylic', 'originalDark', 'originalLight']);

function run(argv) {
    const [, stdout, stderr, status] = GLib.spawn_sync(REPO_ROOT, argv, null, GLib.SpawnFlags.SEARCH_PATH, null);
    if (status !== 0)
        throw new Error(`${argv.join(' ')}: ${new TextDecoder().decode(stderr)}`);
    return new TextDecoder().decode(stdout);
}

// The commits that changed the built-in sets, oldest first, and the
// revision itself.
function revisions(revision) {
    const commits = run(['git', 'log', '--format=%H', revision, '--', ...DATA_FILES]).trim().split('\n');
    const head = run(['git', 'rev-parse', revision]).trim();
    return [...new Set([...commits.reverse(), head])].filter(Boolean);
}

// The src folder of a commit, unpacked into dir.
function unpack(commit, dir) {
    const archive = `${dir}.tar`;
    run(['git', 'archive', '-o', archive, commit, 'src']);
    GLib.mkdir_with_parents(dir, 0o700);
    run(['tar', '-x', '-f', archive, '-C', dir]);
    GLib.unlink(archive);
}

async function importFrom(dir, path) {
    const file = Gio.File.new_for_path(`${dir}/${path}`);
    return file.query_exists(null) ? import(file.get_uri()) : {};
}

// A set as this code reads it, with the Transparency of its backgrounds
// converted and as stored (styles.js:ownCopyChanges compares the latter).
function readings(id, raw) {
    return [true, false].map(wholeBackgrounds =>
        [id, normalizeSet(JSON.parse(JSON.stringify(raw)), {wholeBackgrounds})]);
}

// The sets of one version, normalized by this code: {id: set}.
async function versionSets(commit, dir) {
    const found = [];
    const [{BUILTIN_SETS: generated = {}}, {ORIGINAL_SETS: original = {}}] = await Promise.all(
        DATA_FILES.map(path => importFrom(dir, path)));
    for (const [id, raw] of Object.entries({...generated, ...original}))
        found.push(...readings(id, raw));
    try {
        // The sets as that version gave them, stored in a copy.
        const old = await importFrom(dir, 'src/shared/styles.js');
        for (const entry of old.listSets?.({sets: {}, builtinSets: {}}) ?? []) {
            if (entry.builtin)
                found.push(...readings(entry.ref.slice(entry.ref.indexOf(':') + 1), entry.set));
        }
    } catch (error) {
        printerr(`${commit.slice(0, 8)}: its own styles.js did not load (${error.message}); its data alone counts`);
    }
    return found;
}

function remove(path) {
    const file = Gio.File.new_for_path(path);
    const info = file.query_info('standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    if (info.get_file_type() === Gio.FileType.DIRECTORY) {
        const children = file.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let child = children.next_file(null); child; child = children.next_file(null))
            remove(`${path}/${child.get_name()}`);
    }
    file.delete(null);
}

async function main(args) {
    const revision = args[0] ?? 'HEAD';
    const commits = revisions(revision);
    const tmp = GLib.dir_make_tmp('simple-taskbar-history-XXXXXX');
    const versions = [];
    try {
        for (const commit of commits) {
            const dir = `${tmp}/${commit}`;
            unpack(commit, dir);
            versions.push(...await versionSets(commit, dir));
        }
    } finally {
        remove(tmp);
    }

    // Every style and option key and setting any version of a set had, so
    // a version without one counts as having it absent.
    const known = new Map();
    for (const [id, set] of versions) {
        const entry = known.get(id) ?? {styles: new Map(GROUP_STYLES.map(style => [style.id, new Set()])), settings: new Set()};
        for (const [styleId, style] of Object.entries(set.styles)) {
            const keys = entry.styles.get(styleId) ?? new Set();
            for (const key of [...Object.keys(style.options), ...style.inherit ?? []])
                keys.add(key);
            entry.styles.set(styleId, keys);
        }
        Object.keys(set.settings).forEach(key => entry.settings.add(key));
        known.set(id, entry);
    }
    const keys = new Set();
    for (const [id, set] of versions.filter(([setId]) => STORED_WHOLE.has(setId))) {
        const {styles, settings} = known.get(id);
        for (const [styleId, optionKeys] of styles) {
            const style = set.styles[styleId];
            if (!style) {
                keys.add(historyKey(id, `style/${styleId}`, ABSENT));
                continue;
            }
            const units = ['name', ...INHERIT_FIELDS, ...[...optionKeys].filter(key => !INHERIT_FIELDS.includes(key))];
            for (const unit of units)
                keys.add(historyKey(id, `style/${styleId}/${unit}`, styleUnit(style, unit)));
        }
        for (const key of settings)
            keys.add(historyKey(id, `setting/${key}`, key in set.settings ? {value: set.settings[key]} : ABSENT));
    }
    const data = {
        about: 'Generated by tools/generate-builtin-history.js: hashes of the values the built-in sets shipped',
        revisions: commits.length,
        keys: [...keys].sort().join(' '),
    };
    GLib.file_set_contents(OUTPUT, `${JSON.stringify(data, null, 1)}\n`);
    print(`Wrote ${OUTPUT}: ${keys.size} values of ${commits.length} versions`);
}

await main(System.programArgs);
