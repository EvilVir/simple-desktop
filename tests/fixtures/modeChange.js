// SPDX-License-Identifier: GPL-2.0-or-later
// A change of the bar written as the preferences write it
// (settingsUtils.js:writeChanges), from a process of its own through the
// dconf of the session, run in the directory of the extension:
//   gjs -m tests/fixtures/modeChange.js card <mode>
//   gjs -m tests/fixtures/modeChange.js position <edge> <keys per part>
// A position change also turns Fit to Contents over, so two keys the Shell
// rebuilds its bars for change together (tests/shell/lifecycle.sh:mode_change_parts).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const [what, value, partSize = '255'] = System.programArgs;
const dir = GLib.get_current_dir();
const [, metadata] = GLib.file_get_contents(`${dir}/metadata.json`);
const schemaId = JSON.parse(new TextDecoder().decode(metadata))['settings-schema'];
const source = Gio.SettingsSchemaSource.new_from_directory(`${dir}/schemas`,
    Gio.SettingsSchemaSource.get_default(), false);
const schema = source.lookup(schemaId, true);
Gio.resources_register(Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {createRoutedSettings} = await import('../../src/shared/routedSettings.js');
const {writeChanges} = await import('../../src/shared/settingsUtils.js');
const {setPanelPosition} = await import('../../src/shared/panelModeProfiles.js');
const {applyMode} = await import('../../src/prefs/panelModeGroup.js');

const noLegacy = {settings_schema: {list_keys: () => []}};
const settings = createRoutedSettings(new Gio.Settings({settings_schema: schema}), noLegacy);
const write = what === 'card'
    ? target => applyMode(target, value)
    : target => {
        setPanelPosition(target, value);
        target.set_boolean('taskbar-dynamic', !target.get_boolean('taskbar-dynamic'));
    };
writeChanges(settings, write, {partSize: Number(partSize)});
Gio.Settings.sync();
settings.destroy();
