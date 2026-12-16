// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

// How the applications of a folder popup react to the pointer: the hover
// animations of the taskbar, spread over the grid in both directions.

import {APP_ICON_HOVER_ANIMATION} from './applicationAnimations.js';

const SHIFT_STEPS = 24;
const REST = Object.freeze({level: 0, scale: 1, translationX: 0, translationY: 0, pushX: 0, pushY: 0, rotation: 0});

// Reach counts in applications, from centre to centre (pitch), as Extent
// counts icons along the taskbar.
function rippleLevel(profile, pitch, distance) {
    const reach = profile.extent / 2 * pitch;
    return distance <= reach ? Math.pow((reach - distance) / reach, profile.convexity) : 0;
}

function magnifyLevel(profile, pitch, distance) {
    const radius = pitch * profile.extent / 2;
    return distance < radius
        ? Math.pow((Math.cos(distance * Math.PI / radius) + 1) / 2, profile.convexity)
        : 0;
}

// How far magnify pushes an application at the distance away from the
// pointer: the growth of everything between them, as on the Dock.
function magnifyShift(profile, size, pitch, distance) {
    const step = distance / SHIFT_STEPS;
    let shift = 0;
    for (let index = 0; index < SHIFT_STEPS; index++)
        shift += magnifyLevel(profile, pitch, (index + 0.5) * step) * step;
    return shift * (profile.zoom - 1) * size / pitch;
}

function centerPitch(members) {
    let pitch = Infinity;
    for (const member of members) {
        for (const other of members) {
            const distance = Math.hypot(other.x - member.x, other.y - member.y);
            if (distance > 0.5)
                pitch = Math.min(pitch, distance);
        }
    }
    return Number.isFinite(pitch) ? pitch : members[0]?.size ?? 1;
}

// Left and right panels tilt everything one way, others tilt each side of
// the popup outward, as the taskbar does along its length.
function rotationDirection(member, members, position) {
    if (position === 'left')
        return -1;
    if (position === 'right')
        return 1;
    const xs = members.map(other => other.x);
    const half = (Math.max(...xs) - Math.min(...xs)) / 2;
    return half > 0.5 ? (member.x - (Math.max(...xs) + Math.min(...xs)) / 2) / half : 0;
}

const clamp = (value, lower, upper) => Math.min(Math.max(value, lower), upper);

// members: [{item, x, y, size, room}] with the centres of their slots and
// how far each name can move in the popup without being cut ({left, right,
// top, bottom}, unlimited without it); pointer:
// {x, y} or null once it left the popup; hovered: the item under it. Returns
// the look of every item: its level, scale, translation and rotation, and
// how far its name follows the push of magnify (push), within its room.
export function folderHoverTargets(type, profile, members, {pointer, hovered, position}) {
    const targets = new Map(members.map(member => [member.item, REST]));
    if (!type || type === APP_ICON_HOVER_ANIMATION.NONE)
        return targets;

    const magnify = type === APP_ICON_HOVER_ANIMATION.MAGNIFY;
    const pitch = centerPitch(members);
    // The pointer away from the popup, in the preview of the hovered
    // application, keeps that one as if the pointer were on it.
    const hoveredMember = members.find(member => member.item === hovered);
    const at = pointer ?? (hoveredMember ? {x: hoveredMember.x, y: hoveredMember.y} : null);
    if (!at)
        return targets;

    const vertical = position === 'left' || position === 'right';
    const away = position === 'bottom' || position === 'right' ? -1 : 1;
    for (const member of members) {
        const dx = member.x - at.x;
        const dy = member.y - at.y;
        const distance = Math.hypot(dx, dy);
        let level;
        if (type === APP_ICON_HOVER_ANIMATION.SIMPLE)
            level = member.item === hovered ? 1 : 0;
        else if (magnify)
            level = magnifyLevel(profile, pitch, distance);
        else
            level = rippleLevel(profile, pitch, distance);
        const shift = magnify && distance > 0.5
            ? magnifyShift(profile, member.size, pitch, distance) / distance
            : 0;
        if (level <= 0 && shift === 0)
            continue;

        const travel = away * member.size * profile.travel * level;
        const room = member.room ?? {left: Infinity, right: Infinity, top: Infinity, bottom: Infinity};
        targets.set(member.item, {
            level,
            scale: 1 + (profile.zoom - 1) * level,
            translationX: dx * shift + (vertical ? travel : 0),
            translationY: dy * shift + (vertical ? 0 : travel),
            pushX: clamp(dx * shift, -room.left, room.right),
            pushY: clamp(dy * shift, -room.top, room.bottom),
            rotation: rotationDirection(member, members, position) * profile.rotation * level,
        });
    }
    return targets;
}
