// SPDX-License-Identifier: GPL-2.0-or-later
import Gio from 'gi://Gio';

imports.gi.versions.Gtk = '4.0';
imports.gi.versions.Gdk = '4.0';
Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));
const {sampleIconColor} = await import('../src/prefs/previewIcons.js');
let draws = 0;
const image = {
    size: 32,
    node: {
        draw(cr) {
            draws++;
            cr.setSourceRGB(1, 0, 0);
            cr.paint();
        },
    },
};
const first = sampleIconColor(image);
if (!first || sampleIconColor(image) !== first || draws !== 1)
    throw new Error(`Sampled an unchanged icon ${draws} times`);
sampleIconColor({...image});
if (draws !== 2)
    throw new Error('Replacement image reused stale colour');

// The preview draws the colors of the progress fill and of the spark that the
// Shell draws: the icon's with its Color transparency, and a custom color with
// its own alpha.
const {progressFillColor, sparkColor} = await import('../src/prefs/stylePreviewPaint.js');
const {ATTENTION_PLACE_KEYS} = await import('../src/shared/windowAttentionSettings.js');
const keys = ATTENTION_PLACE_KEYS.attention;
const icon = [1, 0, 0, 1];
const theme = [0, 0, 1, 1];
const fill = progressFillColor(key => ({'fill-icon-color': true, 'fill-color-transparency': 100,
    'follow-indicator-colors': false, color: 'rgb(0,255,0)'})[key], theme, icon);
const spark = source => sparkColor(key => ({[keys.sparkColorSource]: source, [keys.sparkColor]: 'rgba(0,255,0,0)',
    [keys.sparkColorTransparency]: 50})[key], keys, theme, icon);
const drawn = [fill, spark('custom'), spark('dominant'), spark('none')].map(color => color.join());
if (drawn.join(' ') !== '1,0,0,0 0,1,0,0 1,0,0,0.5 0,0,0,0')
    throw new Error(`The preview draws the fill and the sparks in ${drawn.join(' ')}`);
