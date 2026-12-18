// SPDX-License-Identifier: GPL-2.0-or-later
// A playing MPRIS player for the Text Editor, so its window preview shows media controls.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const IFACES = `<node>
<interface name="org.mpris.MediaPlayer2">
  <property name="Identity" type="s" access="read"/>
  <property name="DesktopEntry" type="s" access="read"/>
</interface>
<interface name="org.mpris.MediaPlayer2.Player">
  <method name="PlayPause"/>
  <method name="Next"/>
  <method name="Previous"/>
  <property name="PlaybackStatus" type="s" access="read"/>
  <property name="CanPlay" type="b" access="read"/>
  <property name="CanPause" type="b" access="read"/>
  <property name="CanGoNext" type="b" access="read"/>
  <property name="CanGoPrevious" type="b" access="read"/>
  <property name="Volume" type="d" access="readwrite"/>
</interface>
</node>`;

class Root {
    get Identity() {
        return 'Test Player';
    }

    get DesktopEntry() {
        return 'org.gnome.TextEditor';
    }
}

class Player {
    constructor() {
        this._volume = 0.5;
    }

    PlayPause() {}
    Next() {}
    Previous() {}

    get PlaybackStatus() {
        return 'Playing';
    }

    get CanPlay() {
        return true;
    }

    get CanPause() {
        return true;
    }

    get CanGoNext() {
        return true;
    }

    get CanGoPrevious() {
        return true;
    }

    get Volume() {
        return this._volume;
    }

    set Volume(value) {
        this._volume = value;
        this._exported.emit_property_changed('Volume', new GLib.Variant('d', value));
    }
}

const info = Gio.DBusNodeInfo.new_for_xml(IFACES);
const root = new Root();
const player = new Player();
const exportedRoot = Gio.DBusExportedObject.wrapJSObject(info.interfaces[0], root);
player._exported = Gio.DBusExportedObject.wrapJSObject(info.interfaces[1], player);
exportedRoot.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
player._exported.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
Gio.bus_own_name(Gio.BusType.SESSION, 'org.mpris.MediaPlayer2.SimpleTaskbarTest',
    Gio.BusNameOwnerFlags.NONE, null, null, null);
new GLib.MainLoop(null, false).run();
