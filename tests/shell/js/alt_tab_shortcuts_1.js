// SPDX-License-Identifier: GPL-2.0-or-later
// Check system and custom Grid Alt-Tab shortcuts
ext => {
    const grid = ext._gridAltTabController;
    const none = imports.gi.Meta.KeyBindingAction.NONE;
    const wm = new imports.gi.Gio.Settings({schema_id: "org.gnome.desktop.wm.keybindings"});
    const settings = ext._settings;
    const registered = () => [grid._forwardAction !== none, grid._backwardAction !== none];
    const system = registered();
    settings.set_strv("grid-alt-tab-hotkey", ["<Alt>Tab", "<Control><Alt>F9"]);
    const mixed = registered();
    const saved = settings.get_strv("grid-alt-tab-hotkey");
    if (saved.length !== 2 || saved[0] !== "<Alt>Tab")
        return "Filtering changed the saved shortcuts";
    settings.reset("grid-alt-tab-hotkey");
    wm.set_strv("switch-applications-backward", []);
    const fallback = registered();
    wm.reset("switch-applications-backward");
    const restored = registered();
    const actual = [system, mixed, fallback, restored];
    return (JSON.stringify(actual) === "[[false,false],[true,false],[false,true],[false,false]]") || actual;
};
