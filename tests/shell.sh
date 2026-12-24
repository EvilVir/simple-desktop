#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# The Shell tests, run by tests/run.sh inside the headless session. The area
# files under tests/shell/ define the groups of titled tests; this list runs
# them in units, each from the settings of a fresh install. FILTER=<regex>
# runs the units with a matching test title (tests/shell/lib.sh:run_unit).
set -eEuo pipefail
source tests/shell/lib.sh
for area in lifecycle panel edge tray integration startMenu taskbar folders previews alttab effects originalSets idle prefs icons; do
    source "tests/shell/$area.sh"
done
# Let the freshly started Shell settle before the first measurement.
sleep 2
run_unit allocation_owners
run_unit settings_disposal
run_unit style_subscriptions bar_padding popup_dismissal
run_unit tray_teardown
run_unit tray_hit_areas
run_unit tray_item_sizes
run_unit clock_alignment
run_unit window_scans
run_unit volume_actions
run_unit command_deadlines
run_unit alt_tab_shortcuts
run_unit alt_tab_title_inherit
run_unit start_menu_footer
run_unit start_menu_footer_widened
run_unit style_shadows_disable
run_unit other_buttons
run_unit other_button_icon_sizes
run_unit touched_surface_effect
load_helpers
run_unit glass_hovered
run_unit folder_popup_animations
run_unit attention_animations
run_unit attention_timing
run_unit attention_style
run_unit attention_look
run_unit state_off_look
run_unit unstyled_parent_look
run_unit attention_spark_dominant
run_unit folder_item_attention
run_unit folder_member_neighbour
run_unit hover_animation_menu
run_unit folder_popup_magnify
run_unit tooltip_follow
run_unit grid_folder_spin
run_unit folder_popup_names
run_unit folder_icon_position
run_unit folder_icon_color
run_unit show_desktop_border
run_unit show_desktop_styled
run_unit show_desktop_padding
run_unit show_desktop_floating
run_unit show_desktop_corner
run_unit highlight_restyle
run_unit original_sets
run_unit light_sets
run_unit original_light_text
run_unit preferences_icon_overlays
run_unit progress_geometry
run_unit normalize_icons
run_unit normalize_tray_icons
run_unit tooltip_and_start_menu_styles
run_unit popup_styler_policies
run_unit background_off_surfaces
run_unit window_preview_styles surface_effects alt_tab_close
run_unit app_grid_empty_click
run_unit app_grid_scroll
run_unit app_grid_layout_redisplay
run_unit item_state
run_unit edge_hover
run_unit edge_reach
run_unit badge_and_icon_shadows preview_volume
run_unit still_stage
run_unit preview_heading
run_unit undrawn_windows
run_unit style_set_sizes
run_unit style_set_round_trip
run_unit preferences
run_unit text_crop
# Last, and outside a unit: it leaves the extension enabled for the Shell
# shutdown that ends the session.
if selected shutdown_enabled; then
    shutdown_enabled
fi
