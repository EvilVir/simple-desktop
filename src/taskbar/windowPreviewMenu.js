// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 sultech

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

// The hover preview popup of a taskbar item, with the state the window
// preview controller keeps for it while it is open or closing.
export class WindowPreviewMenu extends PopupMenu.PopupMenu {
    constructor(sourceActor, arrowAlignment, arrowSide) {
        super(sourceActor, arrowAlignment, arrowSide);
        // The item whose windows the popup shows.
        this.previewItem = undefined;
        // The box of the window cards, inside previewScroll.
        this.previewBox = undefined;
        this.previewScroll = undefined;
        // The style the scroll view and the box had before their own sizes
        // and the popup style were appended.
        this.previewScrollBaseStyle = undefined;
        this.previewBoxStyle = undefined;
        this.previewStyled = undefined;
        this.previewLight = undefined;
        // The surface the volume bubble's track takes from a popup style.
        this.previewTrackSurface = undefined;
        this.previewBlur = undefined;
        // The custom distance from the item: an anchor the box points at.
        this.previewOffset = undefined;
        this.previewAnchor = undefined;
        this.previewAnchorRect = undefined;
        // The copy of the hovered icon drawn above the popup.
        this.previewTop = undefined;
        this.iconNeighbours = undefined;
        this.previewTopLaterId = undefined;
        // The enhanced close buttons, in a layer above the cards, and what
        // places them again when the cards move.
        this.previewCloseLayer = undefined;
        this.previewCloseSyncs = undefined;
        this.previewQueueCloseSync = undefined;
        // Whether the box animates out with an animation of its own, whose
        // end destroys the menu.
        this.previewLeaving = false;
    }

    // GNOME closes the menu again when its button leaves the screen. Its
    // close stops the animation of the box and then eases the box, which the
    // end of the animation has destroyed by then: here the end is all.
    close(params) {
        if (!this.previewLeaving)
            return super.close(params);

        this.actor.remove_all_transitions();
        return true;
    }
}
