# Looks of the built-in style sets

Source: `tools/builtin-sets.js` (one function for the shapes of both Acrylic sets, one look each for the colours). How sets are stored and generated: [settings.md](settings.md). Original Dark and Original Light are the stock look, measured, and not part of this.

## Decisions
- 2026-12-28 (user): four built-in sets only. Air, Signal, Outline and Horizon were removed ("they suck"): no invented style families.
- 2026-12-28 (user): Dark Acrylic is the user's own look, value by value (`tools/builtin-sets.js:darkAcrylic`). Change a value only when the user does, also where it breaks a rule below.
- 2026-12-28 (user): Light Acrylic is that set made for a light ground: same shapes, sizes, corners, spacing, effects and options, own colours. Not a negative: the mirrored Light Acrylic was rejected as ugly on 2026-12-26.

## Dark Acrylic
- Smoked glass: black, a white hairline at 20 %, short soft shadows, no accent rim. The focused app is tinted with the colour of its icon, running dots take that colour, running apps have no tile.
- Below 4.5:1 over a bright wallpaper, kept as the user's: the tooltip (a quarter opaque), a pressed row of the Start menu, the focused button of a white icon on the dock (`tests/builtinSets.js:USER_CHOICES`).
- 2026-12-28 (user): every border that is drawn is white at 80 % transparency (`tools/builtin-sets.js:RIM`): no accent, icon or grey border. An element without a border gets none; the line of Show desktop stays hidden. The user's stored copy held two older borders and a grain as own changes: `styles.js:REPLACED_VALUES` lets them follow the set once.
- No grain anywhere, in both sets (user, 2026-12-28; `tests/builtinSets.js`). The preview card of a window that asks for attention has only the white border left, which hardly shows in Light Acrylic.
- Attention is told by movement and colour: the icon hops and a spark in its colour runs round the button; folder items also get a fill and the white border, which stays below the spark (user, 2026-12-28). With animations off a still frame in the colour of the running dot stands round the app button (`taskbarWindowAttention.js:_syncHighlight`).

## Light Acrylic
- Milk glass, denser than the smoke, so ink text reads over a black wallpaper too. Shadows are navy, and there is no glow.
- Every border is the same white at 80 % as in Dark Acrylic (user, 2026-12-28; `tests/builtinSets.js` checks it in both sets). It hardly shows on white, so a state is told by its fill: a tint of navy, or the colour of the icon for the focused app. The version with navy and slate borders and an orange-red attention edge is the one before the commit that made them white.
- An app button in a magnified row stands half on the wallpaper, so its hovered and pressed tiles are frosted glass of their own (`tools/builtin-sets.js:FROST`): a tint turned black there.
- The running dots are slate, ink when focused: the colour of an icon can be as light as the bar. They reach 3:1 on the glass, text 4.5:1 with every accent and icon colour.
- Attention of an app button names no border on purpose: with animations off the still frame would drop the transparency and stand white on white; without one it takes the slate of the running dots.
- Close buttons are styled white in the window previews and in Alt-Tab, since the Shell theme's own are dark on a dark desktop.

## Rules of both
- Folders: only member icons, no tile, no app names, no folder name.
- No heavy halo round the icons (rejected): shadows are short and low.
- The attention spark takes the colour of the icon, as the user asked, also where that falls short of 3:1.

## Limits of the extension found on the way
- An indicator cannot be switched off, and one at 100 % transparency falls back to grey (`runningIndicator.js:_resolveColors`); 99 % and 1 px hide it.
- The highlight of an app button is as tall as icon, paddings and 5 px for the indicators: a circle needs 15 px of vertical and 20 px of horizontal padding.
- Notification badges and preview close buttons have no corner radius, and the tray arrow has no padding.
- With animations off the attention border stands still in the border colour of the Attention style, also at 100 % transparency: give it a colour that fits.

## Change everywhere (approved by the user, 2026-12-28)
- One-time actions on the set in use, not rules: single elements can be changed afterwards. The desktop shows the result while the page is open, it stays only after Apply, and one Undo (toast and a row on the list) lasts until the next action.
- Actions: turn off all shadows, same surface effect, same font, same style for all taskbar buttons; under More settings corner radius, borders, text color, turn off all gradients.
- Font, text color and corner radius reach every element that has the field, also those without a style (folder popup titles, Start menu search box, headings, footer). Such an element gets only that field and keeps the background, border, padding and other colors of the theme. This replaces the "4 elements stay as they are" of the mockup.
- Borders change only where a border exists. Copying the buttons takes color, border, corners, shadows, text and surface effect of each state; sizes, spacing and indicators stay. Items in folder popups and in the tray menu are changed only when ticked.
