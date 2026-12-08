// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {defineCategory, defineControl, N_} from './api.js';

const DISPLAY_CONFIG_NAME = 'org.gnome.Mutter.DisplayConfig';
const DISPLAY_CONFIG_PATH = '/org/gnome/Mutter/DisplayConfig';
const DISPLAY_CONFIG_IFACE = 'org.gnome.Mutter.DisplayConfig';

const CONFIG_METHOD_TEMPORARY = 1;
const LAYOUT_MODE_LOGICAL = 1;
const COLOR_MODE_DEFAULT = 0;
const COLOR_MODE_BT2100 = 1;
const SCALE_TOLERANCE = 0.02;

function getMonitorManager() {
    return globalThis.global?.backend?.get_monitor_manager?.() ?? null;
}

function logicalSize(mode, scale, transform, layoutMode) {
    const rotated = transform % 2 === 1;
    const width = rotated ? mode.height : mode.width;
    const height = rotated ? mode.width : mode.height;
    if (layoutMode === LAYOUT_MODE_LOGICAL)
        return {width: Math.round(width / scale), height: Math.round(height / scale)};
    return {width, height};
}

function findMatchingScale(scales, target) {
    let best = null;
    let bestDiff = Infinity;
    for (const scale of scales) {
        const diff = Math.abs(scale - target);
        if (diff <= SCALE_TOLERANCE && diff < bestDiff) {
            best = scale;
            bestDiff = diff;
        }
    }
    return best;
}

function commonScalesForMonitors(monitors) {
    const modes = monitors.map(monitor => monitor.currentMode ?? monitor.preferredMode).filter(Boolean);
    if (modes.length === 0)
        return [];

    const first = modes[0].supportedScales ?? [];
    const seen = new Set();
    const common = [];
    for (const scale of first) {
        const percent = Math.round(scale * 100);
        if (seen.has(percent))
            continue;
        if (modes.every(mode => findMatchingScale(mode.supportedScales ?? [], scale) !== null)) {
            seen.add(percent);
            common.push({percent, scale});
        }
    }
    common.sort((a, b) => a.percent - b.percent);
    return common;
}

function formatRefreshRate(ctx, rate) {
    const rounded = Math.round(rate);
    const numberText = Math.abs(rate - rounded) < 0.05 ? `${rounded}` : rate.toFixed(2);
    return ctx.gettext(N_('%s Hz')).replace('%s', numberText);
}

function fetchDisplayState(ctx) {
    return new Promise(resolve => {
        Gio.DBus.session.call(
            DISPLAY_CONFIG_NAME,
            DISPLAY_CONFIG_PATH,
            DISPLAY_CONFIG_IFACE,
            'GetCurrentState',
            null,
            new GLib.VariantType('(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})'),
            Gio.DBusCallFlags.NO_AUTO_START,
            -1,
            ctx.cancellable,
            (source, result) => {
                let unpacked = null;
                try {
                    unpacked = source.call_finish(result).recursiveUnpack();
                } catch {
                    resolve(null);
                    return;
                }
                if (ctx.destroyed || !unpacked) {
                    resolve(null);
                    return;
                }

                const [serial, rawMonitors, rawLogicalMonitors, stateProps] = unpacked;
                const layoutMode = typeof stateProps['layout-mode'] === 'number'
                    ? stateProps['layout-mode']
                    : LAYOUT_MODE_LOGICAL;
                const monitorsByConnector = new Map();
                const monitors = [];
                const forLeaseSpecs = [];

                for (const [spec, rawModes, props] of rawMonitors) {
                    const [connector, , product] = spec;
                    if (props['is-for-lease']) {
                        forLeaseSpecs.push(spec);
                        continue;
                    }

                    const modes = rawModes.map(([id, width, height, refreshRate, preferredScale, supportedScales, modeProps]) => ({
                        id,
                        width,
                        height,
                        refreshRate,
                        preferredScale,
                        supportedScales,
                        isCurrent: Boolean(modeProps['is-current']),
                        isPreferred: Boolean(modeProps['is-preferred']),
                        isInterlaced: Boolean(modeProps['is-interlaced']),
                        refreshRateMode: modeProps['refresh-rate-mode'] ?? null,
                    }));
                    const currentMode = modes.find(mode => mode.isCurrent) ?? null;
                    const preferredMode = modes.find(mode => mode.isPreferred) ?? modes[0] ?? null;
                    const builtinLabel = props['is-builtin'] ? ctx.gettext(N_('Built-in display')) : '';
                    const baseName = props['display-name'] || builtinLabel || product || connector;

                    const monitor = {
                        connector,
                        spec,
                        modes,
                        currentMode,
                        preferredMode,
                        nextMode: null,
                        baseName,
                        label: baseName,
                        isUnderscanning: Boolean(props['is-underscanning']),
                        colorMode: typeof props['color-mode'] === 'number' ? props['color-mode'] : null,
                        nextColorMode: null,
                        supportedColorModes: Array.isArray(props['supported-color-modes'])
                            ? props['supported-color-modes']
                            : null,
                        rgbRange: typeof props['rgb-range'] === 'number' ? props['rgb-range'] : null,
                    };
                    monitors.push(monitor);
                    monitorsByConnector.set(connector, monitor);
                }

                const nameCounts = new Map();
                for (const monitor of monitors)
                    nameCounts.set(monitor.baseName, (nameCounts.get(monitor.baseName) ?? 0) + 1);
                for (const monitor of monitors) {
                    if ((nameCounts.get(monitor.baseName) ?? 0) > 1)
                        monitor.label = `${monitor.baseName} (${monitor.connector})`;
                }

                const logicalMonitors = [];
                for (const [x, y, scale, transform, primary, specs] of rawLogicalMonitors) {
                    const lmMonitors = specs
                        .map(([connector]) => monitorsByConnector.get(connector))
                        .filter(Boolean);
                    if (lmMonitors.length === 0)
                        continue;

                    const mode = lmMonitors[0].currentMode ?? lmMonitors[0].preferredMode;
                    if (!mode)
                        continue;

                    const size = logicalSize(mode, scale, transform, layoutMode);
                    logicalMonitors.push({
                        key: lmMonitors[0].connector,
                        label: lmMonitors.map(monitor => monitor.label).join(' + '),
                        x,
                        y,
                        oldX: x,
                        oldY: y,
                        oldW: size.width,
                        oldH: size.height,
                        scale,
                        transform,
                        primary: Boolean(primary),
                        monitors: lmMonitors,
                    });
                }

                resolve({
                    serial,
                    monitors,
                    logicalMonitors,
                    activeMonitors: logicalMonitors.flatMap(lm => lm.monitors),
                    forLeaseSpecs,
                    layoutMode,
                    supportsChangingLayoutMode: Boolean(stateProps['supports-changing-layout-mode']),
                    globalScaleRequired: Boolean(stateProps['global-scale-required']),
                });
            });
    });
}

function rangesOverlap(startA, lenA, startB, lenB) {
    return Math.max(startA, startB) < Math.min(startA + lenA, startB + lenB);
}

function rectsOverlap(a, b) {
    return rangesOverlap(a.x, a.newW, b.x, b.newW) && rangesOverlap(a.y, a.newH, b.y, b.newH);
}

function repackLogicalMonitors(logicalMonitors, layoutMode) {
    if (logicalMonitors.length === 0)
        return;

    if (!logicalMonitors.some(lm => lm.primary))
        logicalMonitors[0].primary = true;

    for (const lm of logicalMonitors) {
        const mode = lm.monitors[0].nextMode ?? lm.monitors[0].currentMode ?? lm.monitors[0].preferredMode;
        const size = logicalSize(mode, lm.scale, lm.transform, layoutMode);
        lm.newW = size.width;
        lm.newH = size.height;
    }

    const ordered = [...logicalMonitors].sort((a, b) => a.oldX - b.oldX || a.oldY - b.oldY);
    const placed = [];

    for (const lm of ordered) {
        if (placed.length === 0) {
            lm.x = lm.oldX;
            lm.y = lm.oldY;
            placed.push(lm);
            continue;
        }

        let positioned = false;
        for (const anchor of placed) {
            if (anchor.oldX + anchor.oldW === lm.oldX &&
                rangesOverlap(anchor.oldY, anchor.oldH, lm.oldY, lm.oldH)) {
                lm.x = anchor.x + anchor.newW;
                lm.y = lm.oldY === anchor.oldY
                    ? anchor.y
                    : Math.min(Math.max(lm.oldY, anchor.y - lm.newH + 1), anchor.y + anchor.newH - 1);
                positioned = true;
                break;
            }
            if (anchor.oldY + anchor.oldH === lm.oldY &&
                rangesOverlap(anchor.oldX, anchor.oldW, lm.oldX, lm.oldW)) {
                lm.y = anchor.y + anchor.newH;
                lm.x = lm.oldX === anchor.oldX
                    ? anchor.x
                    : Math.min(Math.max(lm.oldX, anchor.x - lm.newW + 1), anchor.x + anchor.newW - 1);
                positioned = true;
                break;
            }
        }

        if (!positioned || placed.some(other => rectsOverlap(lm, other))) {
            const rightmost = placed.reduce((best, item) =>
                item.x + item.newW > best.x + best.newW ? item : best, placed[0]);
            lm.x = rightmost.x + rightmost.newW;
            lm.y = rightmost.y;
        }
        placed.push(lm);
    }

    const minX = Math.min(...placed.map(lm => lm.x));
    const minY = Math.min(...placed.map(lm => lm.y));
    for (const lm of placed) {
        lm.x -= minX;
        lm.y -= minY;
    }
}

function applyDisplayState(ctx, title, state, {repack = false} = {}) {
    if (repack)
        repackLogicalMonitors(state.logicalMonitors, state.layoutMode);
    else if (state.logicalMonitors.length > 0 && !state.logicalMonitors.some(lm => lm.primary))
        state.logicalMonitors[0].primary = true;

    const logicalTuples = state.logicalMonitors.map(lm => {
        const monitorTuples = lm.monitors.map(monitor => {
            const options = {};
            if (monitor.isUnderscanning)
                options.underscanning = new GLib.Variant('b', true);
            const colorMode = monitor.nextColorMode ?? monitor.colorMode;
            if (typeof colorMode === 'number')
                options['color-mode'] = new GLib.Variant('u', colorMode);
            if (typeof monitor.rgbRange === 'number')
                options['rgb-range'] = new GLib.Variant('u', monitor.rgbRange);
            const mode = monitor.nextMode ?? monitor.currentMode ?? monitor.preferredMode;
            return [monitor.connector, mode.id, options];
        });
        return [lm.x, lm.y, lm.scale, lm.transform, lm.primary, monitorTuples];
    });

    const properties = {};
    if (state.supportsChangingLayoutMode)
        properties['layout-mode'] = new GLib.Variant('u', state.layoutMode);
    if (state.forLeaseSpecs.length > 0)
        properties['monitors-for-lease'] = new GLib.Variant('a(ssss)', state.forLeaseSpecs);

    return new Promise(resolve => {
        Gio.DBus.session.call(
            DISPLAY_CONFIG_NAME,
            DISPLAY_CONFIG_PATH,
            DISPLAY_CONFIG_IFACE,
            'ApplyMonitorsConfig',
            new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [
                state.serial,
                CONFIG_METHOD_TEMPORARY,
                logicalTuples,
                properties,
            ]),
            null,
            Gio.DBusCallFlags.NO_AUTO_START,
            -1,
            ctx.cancellable,
            (source, result) => {
                try {
                    source.call_finish(result);
                    resolve(true);
                } catch (error) {
                    if (!ctx.destroyed) {
                        Gio.DBusError.strip_remote_error(error);
                        ctx.notify(ctx.gettext(title), error.message);
                    }
                    resolve(false);
                }
            });
    });
}

async function watchDisplayConfig(ctx, onState) {
    const monitorManager = getMonitorManager();
    if (!monitorManager)
        return null;

    let seq = 0;
    let syncTimer = 0;
    let proxy = null;

    const sync = async () => {
        const currentSeq = ++seq;
        const allowed = Boolean(proxy?.g_name_owner) &&
            ctx.dbusGet(proxy, 'ApplyMonitorsConfigAllowed') !== false;
        if (!allowed) {
            onState(null, false);
            return;
        }

        const state = await fetchDisplayState(ctx);
        if (ctx.destroyed || currentSeq !== seq)
            return;
        onState(state, Boolean(state));
    };

    const scheduleSync = () => {
        if (syncTimer)
            ctx.clearTimeout(syncTimer);
        syncTimer = ctx.timeout(100, () => {
            syncTimer = 0;
            sync();
        });
    };

    proxy = await ctx.dbusProxy({
        bus: 'session',
        name: DISPLAY_CONFIG_NAME,
        path: DISPLAY_CONFIG_PATH,
        iface: DISPLAY_CONFIG_IFACE,
        flags: Gio.DBusProxyFlags.DO_NOT_AUTO_START,
        onChanged: scheduleSync,
    });
    if (!proxy || ctx.destroyed)
        return null;

    ctx.connect(monitorManager, 'monitors-changed', scheduleSync);
    await sync();
    if (ctx.destroyed)
        return null;

    return {sync};
}

const displayMode = defineControl({
    id: 'display-mode',
    type: 'menu',
    title: N_('Display mode'),
    prefsTitle: N_('Display Mode'),
    icon: 'video-joined-displays-symbolic',
    choices: [
        {id: 'mirror', label: N_('Mirror')},
        {id: 'join', label: N_('Join displays')},
        {id: 'external', label: N_('External only')},
        {id: 'builtin', label: N_('Built-in only')},
    ],
    create(ctx) {
        const monitorManager = getMonitorManager();
        const SwitchType = ctx.modules.Meta?.MonitorSwitchConfigType;
        if (!monitorManager || !SwitchType)
            return null;

        const allModes = [
            {id: 'mirror', label: N_('Mirror'), config: SwitchType.ALL_MIRROR, builtinOnly: false},
            {id: 'join', label: N_('Join displays'), config: SwitchType.ALL_LINEAR, builtinOnly: false},
            {id: 'external', label: N_('External only'), config: SwitchType.EXTERNAL, builtinOnly: true},
            {id: 'builtin', label: N_('Built-in only'), config: SwitchType.BUILTIN, builtinOnly: true},
        ];

        const visibleModes = () => allModes.filter(item =>
            !item.builtinOnly || Boolean(monitorManager.has_builtin_panel));

        const sync = () => {
            const available = Boolean(monitorManager.can_switch_config());
            const modes = visibleModes();
            ctx.setChoices(modes.map(({id, label}) => ({id, label: ctx.gettext(label)})));
            const current = monitorManager.get_switch_config();
            ctx.setValue(modes.find(item => item.config === current)?.id ?? null);
            ctx.setAvailable(available);
        };

        let syncTimer = 0;
        const scheduleSync = () => {
            if (syncTimer)
                ctx.clearTimeout(syncTimer);
            syncTimer = ctx.timeout(100, () => {
                syncTimer = 0;
                sync();
            });
        };

        ctx.connect(monitorManager, 'monitors-changed', scheduleSync);
        sync();

        return {
            select: choiceId => {
                const target = visibleModes().find(item => item.id === choiceId);
                if (target && monitorManager.can_switch_config()) {
                    monitorManager.switch_config(target.config);
                    scheduleSync();
                }
            },
            refresh: sync,
        };
    },
});

const scale = defineControl({
    id: 'scale',
    type: 'menu',
    title: N_('Scale'),
    icon: 'zoom-fit-best-symbolic',
    async create(ctx) {
        const watcher = await watchDisplayConfig(ctx, (state, allowed) => {
            if (!allowed || !state || state.logicalMonitors.length === 0) {
                ctx.setAvailable(false);
                return;
            }

            const singleTarget = state.logicalMonitors.length === 1 || state.globalScaleRequired;
            if (singleTarget) {
                const allMonitors = state.logicalMonitors.flatMap(lm => lm.monitors);
                const scales = commonScalesForMonitors(allMonitors);
                const primary = state.logicalMonitors.find(lm => lm.primary) ?? state.logicalMonitors[0];
                const currentPercent = Math.round(primary.scale * 100);
                ctx.setChoices(scales.map(({percent}) => ({id: `${percent}`, label: `${percent}%`})));
                ctx.setValue(scales.some(item => item.percent === currentPercent) ? `${currentPercent}` : null);
                ctx.setSubtitle(null);
                ctx.setAvailable(scales.length > 1);
                return;
            }

            const choices = [];
            for (const lm of state.logicalMonitors) {
                for (const {percent} of commonScalesForMonitors(lm.monitors)) {
                    choices.push({
                        id: `${lm.key}:${percent}`,
                        label: `${lm.label} — ${percent}%`,
                    });
                }
            }
            const primary = state.logicalMonitors.find(lm => lm.primary) ?? state.logicalMonitors[0];
            const primaryPercent = Math.round(primary.scale * 100);
            const primaryId = `${primary.key}:${primaryPercent}`;
            ctx.setChoices(choices);
            ctx.setValue(choices.some(choice => choice.id === primaryId) ? primaryId : null);
            ctx.setSubtitle(`${primaryPercent}%`);
            ctx.setAvailable(choices.length > state.logicalMonitors.length);
        });
        if (!watcher)
            return null;

        return {
            select: async choiceId => {
                const state = await fetchDisplayState(ctx);
                if (!state || ctx.destroyed)
                    return;

                const parts = choiceId.split(':');
                const percent = Number(parts[parts.length - 1]);
                const connector = parts.length > 1 ? parts.slice(0, -1).join(':') : null;
                if (!Number.isFinite(percent))
                    return;

                const targets = connector && !state.globalScaleRequired
                    ? state.logicalMonitors.filter(lm => lm.key === connector)
                    : state.logicalMonitors;
                let changed = false;
                for (const lm of targets) {
                    const match = commonScalesForMonitors(lm.monitors).find(item => item.percent === percent);
                    if (match && Math.abs(lm.scale - match.scale) > 1e-4) {
                        lm.scale = match.scale;
                        changed = true;
                    }
                }
                if (!changed)
                    return;

                const ok = await applyDisplayState(ctx, N_('Scale'), state, {repack: true});
                if (!ok)
                    watcher.sync();
            },
            refresh: () => watcher.sync(),
        };
    },
});

function modesForCurrentResolution(ctx, monitor) {
    const current = monitor.currentMode;
    if (!current)
        return [];

    const matching = monitor.modes.filter(mode =>
        mode.width === current.width &&
        mode.height === current.height &&
        mode.isInterlaced === current.isInterlaced &&
        mode.refreshRateMode === current.refreshRateMode);

    const byLabel = new Map();
    for (const mode of matching) {
        const label = formatRefreshRate(ctx, mode.refreshRate);
        const existing = byLabel.get(label);
        if (!existing || mode.isCurrent || (!existing.isCurrent && mode.isPreferred))
            byLabel.set(label, mode);
    }

    return [...byLabel.entries()]
        .map(([label, mode]) => ({label, mode}))
        .sort((a, b) => b.mode.refreshRate - a.mode.refreshRate);
}

const refreshRate = defineControl({
    id: 'refresh-rate',
    type: 'menu',
    title: N_('Refresh rate'),
    prefsTitle: N_('Refresh Rate'),
    icon: 'view-refresh-symbolic',
    async create(ctx) {
        const watcher = await watchDisplayConfig(ctx, (state, allowed) => {
            if (!allowed || !state || state.activeMonitors.length === 0) {
                ctx.setAvailable(false);
                return;
            }

            if (state.activeMonitors.length === 1) {
                const monitor = state.activeMonitors[0];
                const entries = modesForCurrentResolution(ctx, monitor);
                const current = entries.find(entry => entry.mode.isCurrent) ?? null;
                ctx.setChoices(entries.map(entry => ({id: entry.mode.id, label: entry.label})));
                ctx.setValue(current?.mode.id ?? null);
                ctx.setSubtitle(null);
                ctx.setAvailable(entries.length > 1);
                return;
            }

            const choices = [];
            let changeable = false;
            for (const monitor of state.activeMonitors) {
                const entries = modesForCurrentResolution(ctx, monitor);
                changeable ||= entries.length > 1;
                for (const entry of entries) {
                    choices.push({
                        id: `${monitor.connector}\n${entry.mode.id}`,
                        label: `${monitor.label} — ${entry.label}`,
                    });
                }
            }
            const primaryLm = state.logicalMonitors.find(lm => lm.primary) ?? state.logicalMonitors[0];
            const primaryMonitor = primaryLm.monitors[0];
            const primaryEntries = modesForCurrentResolution(ctx, primaryMonitor);
            const primaryCurrent = primaryEntries.find(entry => entry.mode.isCurrent) ?? null;
            const primaryId = primaryCurrent ? `${primaryMonitor.connector}\n${primaryCurrent.mode.id}` : null;
            ctx.setChoices(choices);
            ctx.setValue(primaryId);
            ctx.setSubtitle(primaryCurrent?.label ?? null);
            ctx.setAvailable(changeable);
        });
        if (!watcher)
            return null;

        return {
            select: async choiceId => {
                const state = await fetchDisplayState(ctx);
                if (!state || ctx.destroyed)
                    return;

                let monitor = null;
                let modeId = choiceId;
                if (choiceId.includes('\n')) {
                    const [connector, rest] = choiceId.split('\n');
                    monitor = state.activeMonitors.find(item => item.connector === connector) ?? null;
                    modeId = rest;
                } else {
                    monitor = state.activeMonitors[0] ?? null;
                }
                if (!monitor || monitor.currentMode?.id === modeId)
                    return;

                const targetMode = monitor.modes.find(mode => mode.id === modeId);
                if (!targetMode)
                    return;

                monitor.nextMode = targetMode;
                const ok = await applyDisplayState(ctx, N_('Refresh rate'), state);
                if (!ok)
                    watcher.sync();
            },
            refresh: () => watcher.sync(),
        };
    },
});

const turnOffMonitor = defineControl({
    id: 'turn-off-monitor',
    type: 'menu',
    title: N_('Turn off a monitor'),
    prefsTitle: N_('Turn Off a Monitor'),
    icon: 'video-single-display-symbolic',
    async create(ctx) {
        const watcher = await watchDisplayConfig(ctx, (state, allowed) => {
            if (!allowed || !state || state.activeMonitors.length < 2) {
                ctx.setChoices([]);
                ctx.setAvailable(false);
                return;
            }

            ctx.setChoices(state.activeMonitors.map(monitor => ({
                id: monitor.connector,
                label: monitor.label,
                action: true,
            })));
            ctx.setAvailable(true);
        });
        if (!watcher)
            return null;

        return {
            activate: async connector => {
                if (!connector)
                    return;

                const state = await fetchDisplayState(ctx);
                if (!state || ctx.destroyed || state.activeMonitors.length < 2)
                    return;

                for (const lm of state.logicalMonitors)
                    lm.monitors = lm.monitors.filter(monitor => monitor.connector !== connector);
                state.logicalMonitors = state.logicalMonitors.filter(lm => lm.monitors.length > 0);
                if (state.logicalMonitors.length === 0)
                    return;

                const ok = await applyDisplayState(ctx, N_('Turn off a monitor'), state, {repack: true});
                if (!ok)
                    watcher.sync();
            },
            refresh: () => watcher.sync(),
        };
    },
});

const hdr = defineControl({
    id: 'hdr',
    type: 'toggle',
    title: N_('HDR'),
    icon: 'preferences-color-symbolic',
    async create(ctx) {
        const hdrCapable = state => (state?.activeMonitors ?? []).filter(monitor =>
            monitor.supportedColorModes?.includes(COLOR_MODE_BT2100));

        const watcher = await watchDisplayConfig(ctx, (state, allowed) => {
            const targets = allowed ? hdrCapable(state) : [];
            ctx.setAvailable(targets.length > 0);
            if (targets.length > 0)
                ctx.setValue(targets.some(monitor => monitor.colorMode === COLOR_MODE_BT2100));
        });
        if (!watcher)
            return null;

        return {
            set: async enable => {
                const state = await fetchDisplayState(ctx);
                const targets = hdrCapable(state);
                if (!state || ctx.destroyed || targets.length === 0)
                    return;

                const desired = enable ? COLOR_MODE_BT2100 : COLOR_MODE_DEFAULT;
                let changed = false;
                for (const monitor of targets) {
                    if (monitor.colorMode !== desired) {
                        monitor.nextColorMode = desired;
                        changed = true;
                    }
                }
                if (!changed)
                    return;

                const ok = await applyDisplayState(ctx, N_('HDR'), state);
                if (!ok)
                    watcher.sync();
            },
            refresh: () => watcher.sync(),
        };
    },
});

export default defineCategory({
    id: 'displays',
    title: N_('Displays'),
    icon: 'video-display-symbolic',
    controls: [
        displayMode,
        scale,
        refreshRate,
        turnOffMonitor,
        hdr,
    ],
});
