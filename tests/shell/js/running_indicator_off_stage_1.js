async ext => {
    const {GLib} = imports.gi;
    const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    }));
    const path = Main.extensionManager.lookup("simple-taskbar@sultech").path;
    const {RunningIndicator} = await import("file://" + path + "/src/taskbar/runningIndicator.js");
    const indicator = new RunningIndicator("simple-taskbar-running-indicator");
    const source = indicator._colorSource;
    let asked = 0;
    const getThemeNode = source.get_theme_node.bind(source);
    source.get_theme_node = () => {
        asked++;
        return getThemeNode();
    };
    try {
        const offStage = indicator.resolveColor(null).join(",");
        if (asked !== 0 || offStage !== "141,141,141")
            return "off the stage the indicator asked the theme " + asked + " times and gave " + offStage;
        Main.uiGroup.add_child(indicator);
        await sleep(100);
        indicator.resolveColor(null);
        if (asked !== 1)
            return "on the stage the indicator asked the theme " + asked + " times";
        return true;
    } finally {
        indicator.destroy();
    }
}
