// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import Clutter from 'gi://Clutter';

import {panelIsVertical} from '../shared/panelPositionUtils.js';

const PANEL_ITEM_GAP = 8;
const barCrossPadding = new WeakMap();
const clippedContent = new WeakSet();

export function setBarCrossPadding(box, start, end, clipOversize = false) {
    const previous = barCrossPadding.get(box);
    if ((previous?.start ?? 0) === start && (previous?.end ?? 0) === end)
        return;
    if (start || end)
        barCrossPadding.set(box, {start, end, clipOversize});
    else {
        barCrossPadding.delete(box);
        if (clippedContent.delete(box))
            box.remove_clip();
    }
    box.queue_relayout();
}

export function hasBarCrossPadding(box) {
    return barCrossPadding.has(box);
}

export function allocateBarContent(actor, box, vertical) {
    const padding = barCrossPadding.get(actor);
    if (!padding) {
        actor.allocate(box);
        return;
    }

    const crossSize = vertical ? box.get_width() : box.get_height();
    const length = vertical ? box.get_height() : box.get_width();
    const start = Math.min(padding.start, crossSize);
    const available = Math.max(0, crossSize - start - padding.end);
    // The dock still sizes its content independently of bar padding.
    const [minimum] = padding.clipOversize
        ? vertical ? actor.get_preferred_width(length) : actor.get_preferred_height(length)
        : [0];
    const extent = Math.max(available, minimum);
    const childBox = new Clutter.ActorBox({x1: box.x1, x2: box.x2, y1: box.y1, y2: box.y2});
    if (vertical) {
        childBox.x1 += start;
        childBox.x2 = childBox.x1 + extent;
    } else {
        childBox.y1 += start;
        childBox.y2 = childBox.y1 + extent;
    }
    if (extent > available) {
        actor.set_clip(0, 0, vertical ? available : length, vertical ? length : available);
        clippedContent.add(actor);
    } else if (clippedContent.delete(actor)) {
        actor.remove_clip();
    }
    actor.allocate(childBox);
}

function panelGroupGap(box) {
    return box._simpleTaskbarGroupSpacing ?? PANEL_ITEM_GAP;
}

export function panelContentLength(boxes, crossSize, vertical) {
    const contentLength = boxes.reduce((length, box) => {
        box.queue_relayout();
        return length + (vertical
            ? box.get_preferred_height(crossSize)[1]
            : box.get_preferred_width(crossSize)[1]);
    }, 0);
    return contentLength + panelGroupGap(boxes[1]) * 2;
}

function naturalLength(actor, crossSize, vertical) {
    if (!actor.visible)
        return 0;

    return vertical
        ? actor.get_preferred_height(crossSize)[1]
        : actor.get_preferred_width(crossSize)[1];
}

function boxEdgePadding(box, vertical) {
    const themeNode = box.get_theme_node();
    return vertical
        ? themeNode.get_vertical_padding()
        : themeNode.get_horizontal_padding();
}

function childrenNaturalLength(box, excludedActor, crossSize, vertical) {
    return box.get_children().reduce((length, actor) => actor === excludedActor
        ? length
        : length + naturalLength(actor, crossSize, vertical),
    box._simpleTaskbarChildGaps?.get(excludedActor) ?? 0);
}

function allocatePanelBoxes(
    panel,
    box,
    leftBox,
    centerBox,
    rightBox,
    resolveCenter,
    vertical,
    contentStart = 0,
    contentLength = null
) {
    panel.set_allocation(box);

    const width = box.x2 - box.x1;
    const height = box.y2 - box.y1;
    const crossSize = vertical ? width : height;
    const length = contentLength ?? (vertical ? height : width);
    const leftNatural = naturalLength(leftBox, crossSize, vertical);
    const centerNatural = naturalLength(centerBox, crossSize, vertical);
    const rightNatural = naturalLength(rightBox, crossSize, vertical);
    const rtl = !vertical &&
        panel.get_text_direction() === Clutter.TextDirection.RTL;
    const allocateChild = (actor, start, extent) => {
        const childBox = new Clutter.ActorBox();
        if (vertical) {
            childBox.x1 = 0;
            childBox.x2 = width;
            childBox.y1 = contentStart + start;
            childBox.y2 = childBox.y1 + extent;
        } else {
            childBox.y1 = 0;
            childBox.y2 = height;
            childBox.x1 = contentStart + start;
            childBox.x2 = childBox.x1 + extent;
        }
        allocateBarContent(actor, childBox, vertical);
    };
    allocateChild(leftBox, rtl ? Math.max(length - leftNatural, 0) : 0,
        Math.min(leftNatural, length));
    allocateChild(centerBox,
        resolveCenter(length, centerNatural, leftNatural, rightNatural, rtl),
        centerNatural);
    allocateChild(rightBox, rtl ? 0 : Math.max(length - rightNatural, 0),
        Math.min(rightNatural, length));
}

export function allocateDynamicPanel(panel, box, leftBox, centerBox, rightBox,
    contentStart, contentLength, vertical) {
    allocateAdaptivePanel(panel, box, leftBox, centerBox, rightBox,
        0, vertical, false, contentStart, contentLength);
}

export function allocateAdaptivePanel(
    panel,
    box,
    leftBox,
    centerBox,
    rightBox,
    centerOffset = 0,
    vertical = false,
    preserveStart = false,
    contentStart = 0,
    contentLength = null
) {
    allocatePanelBoxes(
        panel,
        box,
        leftBox,
        centerBox,
        rightBox,
        (
            length,
            centerNatural,
            leftNatural,
            rightNatural,
            rtl
        ) => {
            const physicalStart = rtl ? rightNatural : leftNatural;
            const physicalEnd = rtl ? leftNatural : rightNatural;
            const gap = panelGroupGap(centerBox);
            const customGap = centerBox._simpleTaskbarGroupSpacing != null;
            const startGap = customGap && physicalStart === 0 ? 0 : gap;
            const endGap = customGap && physicalEnd === 0 ? 0 : gap;
            if (preserveStart)
                return physicalStart + startGap;

            const centered = (length - centerNatural + centerOffset) / 2;
            const minimum = physicalStart + startGap;
            const maximum = length - physicalEnd - endGap -
                centerNatural;
            return Math.round(Math.clamp(
                centered,
                minimum,
                Math.max(minimum, maximum)
            ));
        },
        vertical,
        contentStart,
        contentLength
    );
}

export function allocateExpandedSidePanel(
    panel,
    box,
    leftBox,
    centerBox,
    rightBox,
    centerOffset = 0,
    vertical = false
) {
    allocatePanelBoxes(
        panel,
        box,
        leftBox,
        centerBox,
        rightBox,
        (length, centerNatural) => Math.ceil(
            (length - centerNatural + centerOffset) / 2
        ),
        vertical
    );
}

export function constrainTaskbarSize({
    taskbarBin,
    leftBox,
    centerBox,
    rightBox,
    panelLength,
    panelThickness,
    centered,
    vertical,
}) {
    if (!taskbarBin.visible || !leftBox || !centerBox ||
        !rightBox || panelLength <= 0) {
        return;
    }

    panelLength -= boxEdgePadding(leftBox, vertical) + boxEdgePadding(rightBox, vertical);
    let availableLength;
    if (centered) {
        const leftLength = childrenNaturalLength(
            leftBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        const rightLength = childrenNaturalLength(
            rightBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        const rtl = !vertical &&
            leftBox.get_text_direction() === Clutter.TextDirection.RTL;
        const physicalStart = rtl ? rightLength : leftLength;
        const physicalEnd = rtl ? leftLength : rightLength;
        const centerOtherLength = childrenNaturalLength(
            centerBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        availableLength = panelLength - centerOtherLength -
            physicalStart - physicalEnd - 2 * panelGroupGap(centerBox);
    } else {
        const leftOtherLength = childrenNaturalLength(
            leftBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        const centerLength = childrenNaturalLength(
            centerBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        const rightLength = childrenNaturalLength(
            rightBox,
            taskbarBin,
            panelThickness,
            vertical
        );
        let protectedStart = panelLength - rightLength - panelGroupGap(centerBox);

        if (centerLength > 0) {
            protectedStart = Math.min(
                protectedStart,
                (panelLength - centerLength) / 2 - panelGroupGap(centerBox)
            );
        }
        availableLength = protectedStart - leftOtherLength;
    }

    const viewportLength = Math.max(1, Math.floor(availableLength));
    taskbarBin.setMaximumSize(viewportLength, vertical);
    return viewportLength;
}

export function fitTaskbarToAvailableLength(iconSizer, availableLength, {onIconSizeChanged, updateLength}) {
    if (availableLength !== undefined && iconSizer.fit(availableLength)) {
        onIconSizeChanged();
        return;
    }
    updateLength();
}

export function fitPanelTaskbar(settings, core, {boxes, monitor, geometryController, layoutUpdater, panelThickness, centered}) {
    const vertical = panelIsVertical(settings);
    const [leftBox, centerBox, rightBox] = boxes;
    const availableLength = constrainTaskbarSize({
        taskbarBin: core.taskbarBin,
        leftBox,
        centerBox,
        rightBox,
        panelLength: geometryController
            ? geometryController.getMaximumLength()
            : vertical ? monitor.height : monitor.width,
        panelThickness,
        centered,
        vertical,
    });
    fitTaskbarToAvailableLength(core.iconSizer, availableLength,
        panelTaskbarFitReactions(geometryController, layoutUpdater));
}

function panelTaskbarFitReactions(geometryController, layoutUpdater) {
    return {
        onIconSizeChanged: () => {
            if (geometryController)
                geometryController.queueContentUpdate();
            else
                layoutUpdater.queue();
        },
        updateLength: () => {
            if (geometryController)
                geometryController.updateLength();
        },
    };
}
