// SPDX-License-Identifier: GPL-2.0-or-later
/* global Main */
// Check per-state icon sizes of status, AppIndicator and legacy tray icons
async ext => {
    const {GObject, St} = imports.gi;
    const settings = ext._settings;
    settings.set_boolean("tray-overflow-enabled", false);
    const Button = ext._trayOverflowController._button.constructor;
    const icon = () => new St.Icon({icon_name: "starred-symbolic", style_class: "system-status-icon"});
    // A status icon in a plain button.
    const plain = new St.Button({style_class: "panel-button", reactive: true, track_hover: true});
    const plainIcon = icon();
    plain.child = plainIcon;
    Main.panel._rightBox.insert_child_at_index(plain, 0);
    // An AppIndicator stand-in: its icon loads its image at its own size
    // (appindicator's IconActor), which no stylesheet reaches.
    const app = global.testStatusIcon(Button, "Test AppIndicator", false);
    const appIcon = icon();
    appIcon._iconSize = 16;
    appIcon.invalidations = 0;
    appIcon._invalidateIcon = () => appIcon.invalidations++;
    appIcon.height = 16;
    appIcon.set_icon_size(16);
    app.add_child(appIcon);
    Main.panel.addToStatusArea("appindicator-icon-size-test", app);
    // A legacy tray icon stand-in: an embedded window the indicator sizes.
    global.testTrayIconClass ??= GObject.registerClass({GTypeName: "SimpleTaskbarTestIndicatorTrayIcon"},
        class IndicatorTrayIcon extends Button {
            isReady() { return Boolean(this._icon); }
            _updateIconSize() {
                this.updates = (this.updates ?? 0) + 1;
                this._icon.set({width: 16, height: 16});
            }
        });
    const legacy = new global.testTrayIconClass(0.5, "Test tray icon", false);
    legacy._icon = new St.Widget({width: 16, height: 16, style: "background-color: red;"});
    legacy.add_child(legacy._icon);
    Main.panel.addToStatusArea("legacy-icon-size-test", legacy);
    const url = path => ext.dir.get_child(path).get_uri();
    const [styles, iconSize, fade] = await Promise.all(["src/shared/styles.js", "src/shared/styleIconSize.js",
        "src/shared/highlightFadeDuration.js"].map(path => import(url(path))));
    const controller = ext._primaryPanelController._buttonPaddingController._iconSizes;
    global.testIconSizes = {plain, plainIcon, app, appIcon, legacy, styles, fade, controller,
        icons: [plainIcon, appIcon, legacy._icon]};
    // Normal defaults to the size GNOME gives a panel status icon, and at
    // that size nothing is touched.
    const themeSize = Math.round(plainIcon.get_theme_node().get_length("icon-size"));
    const result = {themeSize, fieldDefault: styles.newStyle().iconSize, constant: iconSize.DEFAULT_ICON_SIZE,
        tracked: controller._buttons.size, scales: global.testIconSizes.icons.map(actor => actor.scale_x),
        appSize: appIcon.icon_size};
    return (themeSize === 16 && result.fieldDefault === 16 && result.constant === 16 && result.tracked === 0 &&
        result.scales.every(scale => scale === 1) && result.appSize === 16) || JSON.stringify(result);
};
