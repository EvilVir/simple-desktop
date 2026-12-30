# Looks of the built-in style sets

Source: `tools/builtin-sets.js` (one function for the shapes of both Acrylic sets, one look each for the colours). How sets are stored and generated: [settings.md](settings.md). Original Dark and Original Light are the stock look, measured, and not part of this.

## Decisions
- 2026-12-30 (user): the border of an app button asking for attention in Dark Acrylic is stronger, Color transparency 40 % (was 83 %, too faint), still 1 px in the colour of its icon; folder items, cards and Light Acrylic stayed. A stored copy with the old border follows (`styles.js:REPLACED_VALUES`, `ATTENTION_BORDER_REVISION`).
- 2026-12-30 (user): the bar padding of both Acrylic sets is start 16, end 0, across 4, and turns with a bar at the left or right (`src/shared/barShape.js:turnedPadding`).
- 2026-12-30 (user): Luminosity is 100 %, the full colour of what is behind, on every Acrylic part of both Acrylic sets, the focused app included, and by default. `tests/builtinSets.js` checks it. The user's stored copy still grayed the focused app: `styles.js:REPLACED_VALUES` (`FULL_COLOR_REVISION`) lets it follow the set once.
- 2026-12-30 (user): Dark Acrylic holds the user's own values of that day, one by one: the bar is 20 % transparent; the Acrylic of the bar and of the hovered, focused and attention app button blurs with 100 % (`tools/builtin-sets.js:APP_GLASS`, 60 % elsewhere); an app button asking for attention has a background (Color transparency 83 %) and a 1 px border in the colour of its icon; the icons of the tray menu are 18 px (20 in Light). Their switches for the locations and the trash are personal and not part of the set.
- 2026-12-30 (user: the effects "created fake borders at the edges"): on a taskbar or dock that fills its screen edge no surface effect draws a rim, bevel, glow or mirrored Glass band along any side; the only line is the Border of the style. A floating bar that snaps to its edge counts as one while it is snapped. On any other taskbar only the sides on the edge of the screen go without, up to a round corner. Free sides, shorter docks and everything on the bar keep their edges. `src/panel/panelGeometry.js:panelFlatSides` picks the sides, `src/shared/highlightEffectGlsl.js:effect_edge` and `effect_inside` give them the depth of the middle, so a new effect must take its edge light from those two. `tests/shell/screenshots.py:glass_even` checks it.
- 2026-12-28 (user): four built-in sets only. Air, Signal, Outline and Horizon were removed ("they suck"): no invented style families.
- 2026-12-28 (user): Dark Acrylic is the user's own look, value by value (`tools/builtin-sets.js:darkAcrylic`). Change a value only when the user does, also where it breaks a rule below.
- 2026-12-29 (user): both Acrylic sets hold the user's own edited values of that day, one by one. New in Dark: Show desktop is a strip of 1 px that draws nothing in any state. New in Light: the folder popup is 25 % transparent.
- 2026-12-29 (user): every shadow that is on, in both sets and on surfaces, icons and text (`tools/builtin-sets.js:SHADOW`), is black at 75 % transparency, size 0, spread 4, offset 0, 180°. This wins over the user's stored values and over the navy shadows Light Acrylic had. Glows, and which states inherit a shadow, stayed. `tests/builtinSets.js` checks it; `styles.js:REPLACED_VALUES` lets a stored copy follow.
- 2026-12-29 (user: "decouple background from the effect, it should go back to be overlay"): the Background never fades the surface effect or the blur under it. Materials (Acrylic, Frosted, Glass, Mica) lie under it and it tints them; lights (Emboss, Reveal light, Iridescent, Aurora) lie over it and show on an opaque one too. This replaces the rule of the same day that a Background fades as a whole with its effect. Every effect has a Strength, which is its transparency (100 % unless chosen; Iridescent keeps its 40 %). A Background over a material has a Blend mode (Normal unless chosen), shown only while the state has such an effect.
- 2026-12-29 (user: "make the follow mouse feature optional", and for Glass "would bend light towards the mouse like someone would press the unbreakable glass sheet"): Reveal light, Iridescent and Glass have the switch Follow the pointer. On for the first two, as before; off for Glass, whose approved look must not change. Off, Reveal light is a calm light from the middle and along the whole edge, and Iridescent the sheen of a pointer in the middle. The dent of Glass draws the picture in toward the pointer (smaller at the pointer, never a magnifier), with a faint light and shade from the direction of the rim light. Its size follows the smaller side of the element.
- 2026-12-29 (user): tray menu sizes in both Acrylic sets: the popup padded by 8 with 12 px between items, an item padded by 6 (was 2 and 12). `tests/builtinSets.js` checks them.
- 2026-12-28 (user): Light Acrylic is that set made for a light ground: same shapes, sizes, corners, spacing, effects and options, own colours. Not a negative: the mirrored Light Acrylic was rejected as ugly on 2026-12-26.

## Dark Acrylic
- Smoked glass: black, a white hairline at 20 %, one short soft shadow, no accent rim. The focused app is tinted with the colour of its icon, running dots take that colour, running apps have no tile.
- 2026-12-29 (user): the two texts that were below 4.5:1 with a white icon over a bright wallpaper are fixed by less of the icon's tint, as the text is already white: the focused app button is 83 % transparent (was 75 %; 3.81:1 on the taskbar, now 4.58:1), the selected tray item 90 % (was 75 %; 3.35:1, now 4.59:1). Approved by the user the same day.
- 2026-12-29, approved by the user: Glass bends what is behind it like Apple's Liquid Glass, the same on every element, with Distortion 50 % as the default (0 % subtle, 100 % clearly further); every effect lies under the gradient of its style on every element (`src/shared/styleEffectPaint.js`), which made the Dark Acrylic tooltip slightly darker towards its top edge.
- Below 4.5:1 over a bright wallpaper, kept as the user's: the tooltip (a quarter opaque) and a pressed row of the Start menu (`tests/builtinSets.js:USER_CHOICES`).
- 2026-12-28 (user): every border that is drawn is white at 80 % transparency (`tools/builtin-sets.js:RIM`): no accent, icon or grey border, but for the app button asking for attention (2026-12-30). An element without a border gets none; the line of Show desktop stays hidden. The user's stored copy held two older borders and a grain as own changes: `styles.js:REPLACED_VALUES` lets them follow the set once.
- No grain anywhere, in both sets (user, 2026-12-28; `tests/builtinSets.js`). The preview card of a window that asks for attention has only its border left.
- Attention is told by movement and colour: the icon hops, a spark in its colour runs round the button and its colour tints the button (2026-12-30); folder items also get a fill and the border of the set. A border of the Attention style always shows, below the spark (folder items: user, 2026-12-28; app buttons: user, 2026-12-30). With animations off and no such border, a still frame in the colour of the running dot stands round the app button (`taskbarWindowAttention.js:_syncHighlight`).

## Light Acrylic
- Milk glass, denser than the smoke, so ink text reads over a black wallpaper too. Its shadows are the black ones of Dark Acrylic (2026-12-29), and there is no glow.
- Approved by the user on 2026-12-28: every border is the same white at 80 % as in Dark Acrylic, except on what asks for attention (`tests/builtinSets.js` checks both). It hardly shows on white, so a state is told by its fill: a tint of navy, or the colour of the icon for the focused app.
- What asks for attention (app button, folder item, preview card) has an orange-red edge (`tools/builtin-sets.js:ALERT`), 3:1 on the glass: white and slate vanished there. On an app button the spark in the icon's colour runs above it.
- An app button in a magnified row stands half on the wallpaper, so its hovered and pressed tiles are frosted glass of their own (`tools/builtin-sets.js:FROST`): a tint turned black there.
- The running dots are slate, ink when focused: the colour of an icon can be as light as the bar. They reach 3:1 on the glass, text 4.5:1 with every accent and icon colour.
- Close buttons are styled white in the window previews and in Alt-Tab, since the Shell theme's own are dark on a dark desktop.

## Rules of both
- Folders: only member icons, no tile, no app names, no folder name.
- No heavy halo round the icons (rejected): shadows are short and low.
- The attention spark takes the colour of the icon, as the user asked, also where that falls short of 3:1.

## Limits of the extension found on the way
- An indicator cannot be switched off, and one at 100 % transparency falls back to grey (`runningIndicator.js:_resolveColors`); 99 % and 1 px hide it.
- The highlight of an app button is as tall as icon, paddings and 5 px for the indicators: a circle needs 15 px of vertical and 20 px of horizontal padding.
- Notification badges and preview close buttons have no corner radius, and the tray arrow has no padding.
- With animations off and the spark on, a still line in the colour of the running dot stands round an app button only when its Attention style draws no border (Border off, or the colour None).

Change everywhere: taken out 2026-12-29 at the user's wish, kept in branch `change-everywhere`, to come back later as Basic and Advanced modes.
