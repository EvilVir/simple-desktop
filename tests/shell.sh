#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# The Shell tests, run by tests/run.sh inside the headless session. The area
# files under tests/shell/ define the groups of titled tests; this list runs
# them in units, each from the settings of a fresh install. FILTER=<regex>
# runs the units with a matching test title (tests/shell/lib.sh:run_unit).
#
# tests/run.sh runs SHARDS sessions side by side; SHARD=<k>/<n> runs the
# units of shard k here, the whole list without it. Each entry is a unit
# with the seconds it takes (measured in a three-session run). The units of
# SPREAD go first, longest first, each to the shard with the fewest of them
# (then the least time); every other unit goes, longest first, to the shard
# with the least time so far, so the shards end together. Each shard runs
# its units in the order of the list.
# "@ load_helpers" loads the style helpers in each shard before its first
# unit after it. shutdown_enabled stays the last thing of its shard: it
# leaves the extension enabled for the Shell shutdown that ends the session.
# The units a shard ran go to UNITS_RAN (seconds and unit per line), and
# tests/run.sh fails unless the shards together ran the list once.
set -eEuo pipefail
UNITS=(
    "2 allocation_owners"
    "3 settings_disposal"
    "5 mode_change_parts"
    "8 style_subscriptions bar_padding popup_dismissal"
    "1 tray_teardown"
    "2 tray_hit_areas"
    "3 tray_windows_xp"
    "31 tray_item_sizes"
    "3 tray_item_border"
    "3 tray_drag"
    "4 tray_menu_animation"
    "4 tray_hover_animation"
    "3 clock_alignment"
    "9 clock_button_font"
    "6 clock_text_transparency"
    "8 button_style_positions"
    "8 button_padding_sides"
    "35 panel_button_states"
    "14 vertical_padding_sides"
    "60 surface_effect_alone"
    "190 bar_theme_text_dark_acrylic"
    "190 bar_theme_text_light_acrylic"
    "190 bar_theme_text_original_dark"
    "250 bar_theme_text_original_light"
    "115 mode_return_look"
    "2 window_scans"
    "1 volume_actions"
    "1 command_deadlines"
    "1 alt_tab_shortcuts"
    "30 alt_tab_title_inherit"
    "5 alt_tab_card_shadow"
    "8 alt_tab_card_fade"
    "3 start_menu_footer"
    "1 start_menu_footer_widened"
    "8 start_menu_border_sizes"
    "3 start_menu_button_align"
    "30 start_menu_app_rows"
    "3 start_menu_windows_xp"
    "2 style_shadows_disable"
    "2 other_buttons"
    "1 other_button_icon_sizes"
    "2 touched_surface_effect"
    "32 bar_border_color"
    "@ load_helpers"
    "3 glass_hovered"
    "5 folder_popup_animations"
    "5 attention_animations"
    "7 attention_timing"
    "46 attention_box_move"
    "1 attention_style"
    "14 attention_look"
    "20 app_button_states"
    "25 state_off_look"
    "59 unstyled_parent_look"
    "3 attention_spark_dominant"
    "3 folder_item_attention"
    "7 folder_item_halo"
    "32 folder_item_attention_orders"
    "45 folder_item_fonts"
    "4 folder_member_neighbour"
    "4 hover_animation_menu"
    "13 folder_popup_magnify"
    "135 tooltip_follow"
    "5 grid_folder_spin"
    "18 folder_popup_names"
    "2 folder_icon_position"
    "9 folder_icon_color"
    "45 folder_popup_look"
    "1 show_desktop_border"
    "3 show_desktop_own_part"
    "2 show_desktop_styled"
    "6 show_desktop_switch_positions"
    "3 show_desktop_padding"
    "2 show_desktop_floating"
    "16 show_desktop_effects"
    "16 show_desktop_corner"
    "1 highlight_restyle"
    "45 original_sets"
    "58 light_sets"
    "12 original_light_text"
    "70 set_order_text"
    "2 preferences_icon_overlays"
    "7 progress_geometry"
    "28 normalize_icons"
    "14 normalize_tray_icons"
    "4 tooltip_and_start_menu_styles"
    "3 popup_styler_policies"
    "22 background_off_surfaces"
    "69 acrylic_set_surfaces"
    "131 window_preview_styles surface_effects alt_tab_close"
    "114 window_card_look"
    "30 miniature_border"
    "195 padding_rows"
    "5 app_grid_empty_click"
    "9 app_grid_scroll"
    "9 app_grid_layout_redisplay"
    "53 item_state"
    "25 edge_hover"
    "45 edge_reach"
    "40 badge_and_icon_shadows preview_volume"
    "6 badge_font_weight"
    "2 running_indicator_off_stage"
    "12 painted_gradient_shadow"
    "9 text_align_labels"
    "15 icon_dominant_sources"
    "16 indicator_sources"
    "79 still_stage"
    "31 preview_heading"
    "5 undrawn_windows"
    "13 style_set_sizes"
    "30 style_set_round_trip"
    "480 preferences"
    "114 text_crop"
    "3 startup_overview"
    "2 shutdown_enabled"
)
# The longest units, and those that compare screenshots of whole sets, in
# different shards as far as there are shards: the preferences (with
# builtinApply), text_crop, item_state (with the folder popup Magnify),
# original_sets and light_sets.
SPREAD="preferences text_crop item_state original_sets light_sets"
# --units: the whole list, one unit per line.
if [[ ${1:-} == --units ]]; then
    printf '%s\n' "${UNITS[@]}" | grep -v '^@' | cut -d' ' -f2-
    exit 0
fi
source tests/shell/lib.sh
for area in lifecycle panel edge tray integration startMenu taskbar folders previews alttab effects originalSets idle prefs icons; do
    source "tests/shell/$area.sh"
done
# The names below start with shard_: the test functions set globals of
# their own (show_desktop_corner loops over "position").
shard_spec=${SHARD:-1/1}
# The positions in the list of this shard's units.
shard_units=" $(printf '%s\n' "${UNITS[@]}" | awk -v shard="${shard_spec%/*}" -v shards="${shard_spec#*/}" -v spread="$SPREAD" '
    BEGIN { split(spread, names, " "); for (i in names) spreads[names[i]] = 1 }
    $1 != "@" {
        count++; at[count] = NR; seconds[count] = $1
        name = $0; sub(/^[0-9]+ /, "", name); first[count] = name in spreads
    }
    END {
        for (i = 1; i <= shards; i++) load[i] = spread_count[i] = 0
        # The units of SPREAD in the first round, then the rest.
        for (round = 1; round >= 0; round--) {
            while (1) {
                best = 0
                for (j = 1; j <= count; j++)
                    if (!(j in taken) && first[j] == round && (!best || seconds[j] > seconds[best])) best = j
                if (!best) break
                taken[best] = 1
                least = 1
                for (i = 2; i <= shards; i++) {
                    if (round && spread_count[i] != spread_count[least]) {
                        if (spread_count[i] < spread_count[least]) least = i
                    } else if (load[i] < load[least]) least = i
                }
                load[least] += seconds[best]
                spread_count[least] += round
                if (least == shard) print at[best]
            }
        }
    }' | sort -n | tr '\n' ' ') "
# Let the freshly started Shell settle before the first measurement.
sleep 2
# AppIndicator supplies a ready StatusNotifier item, not just a role prefix.
shell_eval '(() => {
    global.testStatusIcon = (Button, id, dummyMenu = false) => {
        global.testStatusIconClass ??= imports.gi.GObject.registerClass(
            {GTypeName: "SimpleTaskbarTestIndicatorStatusIcon"},
            class IndicatorStatusIcon extends Button {});
        const button = new global.testStatusIconClass(0.5, id, dummyMenu);
        button._indicator = {id, title: "Test indicator"};
        button.icon = {_indicator: button._indicator};
        return button;
    };
    return true;
})()' >/dev/null
shard_helpers=0 shard_at=0
for shard_entry in "${UNITS[@]}"; do
    shard_at=$((shard_at + 1))
    if [[ $shard_entry == "@ load_helpers" ]]; then
        shard_helpers=1
        continue
    fi
    [[ $shard_units == *" $shard_at "* ]] || continue
    if ((shard_helpers)); then
        load_helpers
        shard_helpers=0
    fi
    shard_names=${shard_entry#* }
    shard_start=${EPOCHREALTIME/./}
    if [[ $shard_names == shutdown_enabled ]]; then
        if selected shutdown_enabled; then
            shutdown_enabled
        fi
    else
        # shellcheck disable=SC2086
        run_unit $shard_names
    fi
    [[ -z ${UNITS_RAN:-} ]] ||
        echo "$(( (${EPOCHREALTIME/./} - shard_start) / 1000000 )) $shard_names" >>"$UNITS_RAN"
done
