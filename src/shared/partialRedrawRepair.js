// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import GLib from 'gi://GLib';

// The effects that read the framebuffer around themselves: the dynamic blur
// shapes (panel/nativeBlurClipEffect.js) and the backdrop copies of the
// surface effects (highlightEffectPaint.js). Outside the redraw clip the
// framebuffer still holds the last frame, so a member drawn in part would
// read it back, and is redrawn in full instead. A repair redraws all members
// together, because a repair redraw of one is a partial redraw of every
// other it overlaps. The frame a repair causes is the repairs' own: its
// damage is the repair itself, no reason for another one, or two members
// would repair each other in every frame.

const members = new Set();
const beforeUpdateHooks = new Set();
const stageOwner = {};
let frame = 0;
let inUpdate = false;
let ownRedrawFrame = -1;
let ownRedrawTime = 0;

function syncStage() {
    const wanted = members.size > 0 || beforeUpdateHooks.size > 0;
    const connected = stageOwner.connected ?? false;
    if (wanted === connected)
        return;
    stageOwner.connected = wanted;
    if (!wanted) {
        global.stage.disconnectObject(stageOwner);
        inUpdate = false;
        return;
    }
    global.stage.connectObject(
        'before-update', () => {
            inUpdate = true;
            for (const hook of beforeUpdateHooks)
                hook();
        },
        'after-update', () => {
            inUpdate = false;
            frame++;
        },
        stageOwner);
}

// member is a Clutter.Effect: a repair redraws its actor.
export function joinRepairs(member) {
    members.add(member);
    syncStage();
}

export function leaveRepairs(member) {
    if (!members.delete(member))
        return;
    syncStage();
}

export function isRepairMember(member) {
    return members.has(member);
}

// Runs before each stage update while it is registered.
export function addBeforeUpdateHook(hook) {
    beforeUpdateHooks.add(hook);
    syncStage();
}

export function removeBeforeUpdateHook(hook) {
    beforeUpdateHooks.delete(hook);
    syncStage();
}

// Redraws every member in full. Queued between two updates (from an idle),
// the redraw is in the coming frame, which is the repair's own. Queued
// during an update, the redraw is in this frame or the next, and the next
// is the repair's own either way: a redraw queued while a frame is
// dispatched schedules another one.
export function repairAll() {
    ownRedrawFrame = inUpdate ? frame + 1 : frame;
    ownRedrawTime = GLib.get_monotonic_time();
    for (const member of members)
        member.get_actor()?.queue_redraw();
}

// Whether the frame being painted is one a repair caused.
export function isOwnFrame() {
    return frame <= ownRedrawFrame;
}

// When the last repair was asked for, in monotonic microseconds.
export function lastRepairTime() {
    return ownRedrawTime;
}
