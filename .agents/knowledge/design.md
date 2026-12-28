# Looks of the built-in style sets

Source: `tools/builtin-sets.js` (one function per family). How sets are stored and generated: [settings.md](settings.md). Original Dark and Original Light are the stock look, measured, and not part of this.

## Rules of every set
- Dark and light are two designs, each drawn for its own ground. Never mirror one into the other: the user found the mirrored Light Acrylic ugly (2026-12-26). Light has white or milky surfaces, navy to grey text and soft coloured shadows; dark has near-black ones.
- The system accent is for rims, plates, rings and blooms. No text stands on it, but on the plates of Signal, where a name the user turns on is white with a solid dark outline: no single text colour reads on all nine accents.
- The focused app is the strongest thing on the bar, an app that calls the second, hover the third.
- Folders: only member icons, no tile, no app names, no folder name.
- No heavy halo round the icons (rejected): shadows are short and low.
- Sizes stay the user's: every set has the icon sizes Dark Acrylic always had, and only Outline needs more air round an icon.
- Text reaches 4.5:1 and marks that carry a meaning 3:1 with every accent. Two exceptions the user asked for: the attention spark and the running dots in the colour of the icon.

## Families
- Acrylic: smoked glass (dark), milk glass (light). An accent rim, and a raised tile for focused, hovered and open apps. Magnify, fan folders. The set the user works with, so its motion and options stay as they were.
- Air: the bar of Acrylic without tiles. Only the focused app has a tile (user); everything else is told by motion, dots and the icon's own shadow. The folder popup has no surface.
- Signal: an enamel road sign. Flat plates edge to edge, square corners, one colour, no motion, apps on the left, a line above each open app. Dark: the accent is a frame, and an app that calls is a full plate. Light: the focused app is the plate, and an app that calls turns black.
- Outline: ink on paper. A floating bar, hairline circles with clear air round the icon, a ring for every running app and a double accent ring with a tint for the focused one. The user chose this variant over one with rings for the focused app only. Nothing stands beneath the icons, so the number of windows does not show.
- Horizon: light behind the edge of the screen. The accent blooms from the bar and round the focused app; the pills below the icons carry the state.
- After the attention animation an app that called keeps a quiet mark until its window is focused (our choice, 2026-12-26, not asked for by the user). Air: a bloom of the accent round the icon, no fill. Outline: a circle filled with the accent, denser than the focused tint and without its ring, with the spark in ink. The bloom is the shadow and glow of the mark, because the Attention state draws no icon shadow (`elementStylePlaces.js:UNDRAWN_FIELDS`; `taskbarAppearanceController.js:_syncStateEffects` takes it from the state below).

## What each set changes besides looks
- Air: click motion. Horizon: click and hover motion (the icon grows inside its tile).
- Signal: apps on the left, no hover, click or folder motion, no space at the ends of the bar.
- Outline: the bar floats, no hover motion, a smaller attention wiggle.

## Limits of the extension found on the way
- An indicator cannot be switched off, and one at 100 % transparency falls back to grey (`runningIndicator.js:_resolveColors`). Outline hides it at 99 % and 1 px.
- The highlight of an app button is as tall as icon, paddings and 5 px for the indicators: a circle needs 15 px of vertical and 20 px of horizontal padding.
- Notification badges and preview close buttons have no corner radius, and the tray arrow has no padding: Signal has round ones, and Outline a pill round the arrow.
- With animations off the attention border stands still in the border colour of the Attention style, also at 100 % transparency: give it a colour that fits.

## Change everywhere (approved by the user, 2026-12-28)
- One-time actions on the set in use, not rules: single elements can be changed afterwards. The desktop shows the result while the page is open, it stays only after Apply, and one Undo (toast and a row on the list) lasts until the next action.
- Actions: turn off all shadows, same surface effect, same font, same style for all taskbar buttons; under More settings corner radius, borders, text color, turn off all gradients.
- Font, text color and corner radius reach every element that has the field, also those without a style (folder popup titles, Start menu search box, headings, footer). Such an element gets only that field and keeps the background, border, padding and other colors of the theme. This replaces the "4 elements stay as they are" of the mockup.
- Borders change only where a border exists. Copying the buttons takes color, border, corners, shadows, text and surface effect of each state; sizes, spacing and indicators stay. Items in folder popups and in the tray menu are changed only when ticked.
