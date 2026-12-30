# SPDX-License-Identifier: GPL-2.0-or-later
"""Pixel checks on the screenshots the Shell tests take.

Run as `python3 -I tests/shell/screenshots.py <case> <args...>`: each case
loads its screenshots, prints what it measured and exits non-zero with a
message when the drawing is wrong.
"""
import colorsys
import math
import statistics
import sys

from PIL import Image, ImageChops, ImageDraw


def rgb(path):
    return Image.open(path).convert('RGB')


def channel_diff(a, b):
    """The largest difference between two pixels in any channel."""
    return max(abs(x - y) for x, y in zip(a, b))


def box_diff(a, b, box):
    """The largest channel difference between two images inside a box."""
    return max(high for _, high in ImageChops.difference(a.crop(box), b.crop(box)).getextrema())


def glass_close_rim(rim_path, plain_path, *close_box):
    rim, plain = rgb(rim_path), rgb(plain_path)
    x, y, width, height = map(int, close_box)
    # The button is round: the corners of its box show the edge of the card.
    changed = [(px, py) for px in range(x, x + width) for py in range(y, y + height)
               if math.hypot(px + 0.5 - x - width / 2, py + 0.5 - y - height / 2) <= min(width, height) / 2
               and channel_diff(rim.getpixel((px, py)), plain.getpixel((px, py))) > 2]
    if changed:
        sys.exit(f'The Glass rim changed {len(changed)} close button pixels, first {changed[:5]}')


def glass_chroma(*paths):
    # The layer is at 140,126, 120 by 48: the top and bottom edges of its
    # middle, over an even backdrop left of x = 210 and white lines right of it.
    def split(path, columns):
        image = rgb(path)
        rows = [*range(124, 138), *range(162, 176)]
        return max(abs(image.getpixel((x, y))[0] - image.getpixel((x, y))[2]) for x in columns for y in rows)
    even, lined = ([split(path, columns) for path in paths] for columns in (range(156, 204), range(216, 244)))
    print(f'Red and blue apart at the default and at 0: {lined} over lines, {even} over an even backdrop')
    if lined[0] < 60 or max(lined[1], *even) > 4:
        sys.exit(f'Glass split the colours by {lined} over lines and {even} over an even backdrop')


def glass_band(bent_path, plain_path):
    # The layer is at 100,100, 400 by 220; its band is flat from 196 to 404.
    # Along a row of its middle, the stripe edges of both screenshots pair up
    # in order from the middle outward (the bend keeps their order up to the
    # mirror image, in the outer half of the band), so the pair nearest 60 px
    # inside an edge gives how far the backdrop moved there.
    bent, plain = rgb(bent_path), rgb(plain_path)
    row = 210

    def edges(image, columns):
        white = [image.getpixel((x, row))[1] > 128 for x in columns]
        return [columns[i] for i in range(len(columns) - 1) if white[i] != white[i + 1]]

    def moved(columns, inside):
        pairs = list(zip(edges(bent, columns), edges(plain, columns)))
        bent_x, plain_x = min(pairs, key=lambda pair: abs(pair[0] - inside))
        return abs(bent_x - plain_x)
    left = moved(range(300, 110, -1), 160)
    right = moved(range(300, 490), 440)
    print(f'The backdrop moved {left} px at the left edge and {right} px at the right, 60 px inside')
    if min(left, right) < 5:
        sys.exit(f'A 96 px Glass band bent the backdrop 60 px inside its edges by only {left} and {right} px')


def glass_mirror(bent_path, plain_path):
    # The layer is at 640,100, 220 by 140. Without Glass a red stripe lies 23
    # to 26 px inside its left and its top edge and a blue one behind it.
    bent, plain = rgb(bent_path), rgb(plain_path)

    def stripes(image, points):
        seen = []
        for red, _, blue in map(image.getpixel, points):
            name = 'red' if red > 110 and red > blue + 50 else 'blue' if blue > 110 and blue > red + 50 else None
            if name and seen[-1:] != [name]:
                seen.append(name)
        return seen
    across = [(x, 190) for x in range(690, 640, -1)]
    down = [(790, y) for y in range(150, 100, -1)]
    shown = [stripes(image, points) for points in (across, down) for image in (plain, bent)]
    middle = box_diff(bent, plain, (672, 132, 828, 208))
    print(f'Stripes from the middle to the left and the top edge, without and with Glass: {shown}; middle off by {middle}')
    if shown != [['blue', 'red'], ['blue', 'red', 'blue']] * 2 and shown != [['blue', 'red'], ['blue', 'red', 'red', 'blue']] * 2:
        sys.exit(f'Glass did not mirror the stripes at its edge: {shown}')
    if middle > 2:
        sys.exit(f'Glass changed its middle by {middle}')


def glass_press(off_path, on_path, left_path):
    # The layer is at 100,100, 400 by 220, over white lines every 20 px; the
    # pointer at 300,210 has its cursor below and right of it, so the row above
    # it is free of it. The dent reaches 111 px.
    off, on, left = map(rgb, (off_path, on_path, left_path))
    row = 200

    def lines(image):
        lit = [image.getpixel((x, row))[1] > 120 for x in range(150, 451)]
        starts = [150 + i for i in range(1, 301) if lit[i] and not lit[i - 1]]
        ends = [150 + i for i in range(1, 301) if lit[i - 1] and not lit[i]]
        return [(a + b) / 2 for a, b in zip(starts, ends)]
    still, bent = lines(off), lines(on)
    moved = [(b - a) * (1 if a < 300 else -1) for a, b in zip(still, bent)]
    slope = [move for a, move in zip(still, moved) if 25 < abs(a - 300) < 60]
    past = max(box_diff(off, on, (100, 100, 188, 320)), box_diff(off, on, (412, 100, 500, 320)))
    print(f'Glass drew the lines toward the pointer by {moved}; past the dent {past}, once left {box_diff(off, left, (80, 80, 520, 340))}')
    if len(still) != len(bent) or min(moved) < -0.5 or len(slope) < 2 or min(slope) < 5:
        sys.exit(f'The dent did not draw the lines toward the pointer: {still} became {bent}')
    if past or box_diff(off, left, (80, 80, 520, 340)):
        sys.exit('The dent shows past its reach or once the pointer left')


def glass_even(folder, *elements):
    """Each element is surface:name:x:y:width:height. The light its top edge
    adds over the colour just inside it is the same on all, without colour."""
    rims = {}
    for element in elements:
        surface, name, *box = element.split(':')
        x, y, width, _ = map(int, box)
        image = rgb(f'{folder}/glass-even-{surface}.png')
        columns = range(x + width // 3, x + width - width // 3)
        rows = [[statistics.median(image.getpixel((px, y + row))[channel] for px in columns) for channel in range(3)]
                for row in range(5)]
        rims[name] = [max(row[channel] for row in rows[:3]) - rows[4][channel] for channel in range(3)]
    print(f'Light of the Glass rim by element: {rims}')
    if max(map(abs, rims.pop('full'))) > 2:
        sys.exit('Glass drew a rim on the full-width bar')
    lights = [light for rim in rims.values() for light in rim]
    if len(rims) < 6 or min(lights) < 20 or max(lights) - min(lights) > 8:
        sys.exit(f'The Glass rim is not the same on every element: {rims}')


def acrylic_even(folder, *elements):
    """Each element is surface:name:x:y:width:height. Between its edge and
    its content the bar and the tooltip show the same color."""
    middles = {}
    for element in elements:
        surface, name, *box = element.split(':')
        x, y, width, _ = map(int, box)
        image = rgb(f'{folder}/acrylic-even-{surface}.png')
        points = [(px, py) for px in range(x + width // 8, x + width // 4) for py in range(y + 5, y + 9)]
        middles[name] = [statistics.median(image.getpixel(point)[channel] for point in points) for channel in range(3)]
    print(f'Acrylic by element: {middles}')
    if channel_diff(middles['bar'], middles['tooltip']) > 3:
        sys.exit(f'Acrylic is not the same on the bar and the tooltip: {middles}')


def emboss(*paths):
    def samples(path):
        image = rgb(path)
        return [image.getpixel(point)[0] for point in
                [(200, 128), (142, 150), (200, 150), (257, 150), (200, 171)]]
    raised, inset = map(samples, paths[:2])
    top, left, center, right, bottom = raised
    if min(top, left) - center < 10 or center - max(right, bottom) < 10:
        sys.exit(f'Emboss raised bevel top/left/center/right/bottom: {raised}')
    top, left, center, right, bottom = inset
    if center - max(top, left) < 10 or min(right, bottom) - center < 10:
        sys.exit(f'Emboss inset bevel top/left/center/right/bottom: {inset}')
    print(f'PASS Emboss inner bevel reverses: raised {raised}, inset {inset}')
    # Across the diagonal of the top right corner, 8 px inside the edge.
    corner = rgb(paths[2])
    row = [corner.getpixel((x, 134))[0] for x in range(236, 259)]
    step = max(abs(a - b) for a, b in zip(row, row[1:]))
    print(f'Emboss across a corner: {row}, steepest step {step}')
    if step > 25:
        sys.exit(f'The Emboss bevel has a hard line in its corner: step {step} in {row}')


def acrylic_grain(*paths):
    # The layer is at 140,126, 120 by 48: its inside, clear of the corners.
    def pixels(path):
        image = rgb(path)
        return [image.getpixel((x, y)) for x in range(156, 244) for y in range(132, 168)]
    first, second, none = map(pixels, paths)
    spread = lambda values: statistics.pstdev(sum(pixel) / 3 for pixel in values)
    default, flat = spread(first), spread(none)
    changed = sum(a != b for a, b in zip(first, second))
    print(f'Grain spread {default:.2f} at the default, {flat:.2f} at 0; {changed} pixels changed between frames')
    if default < 1.5 or flat > 0.3 or changed:
        sys.exit(f'Acrylic grain spread {default:.2f} at the default and {flat:.2f} at 0, {changed} pixels changed')
    # The backdrop #183060: brightness 46.4, blue 72 over red.
    luma = lambda pixel: 0.2126 * pixel[0] + 0.7152 * pixel[1] + 0.0722 * pixel[2]
    brightness = statistics.fmean(map(luma, none))
    tint = statistics.fmean(pixel[2] - pixel[0] for pixel in none)
    print(f'Luminosity keeps brightness {brightness:.1f} of 46.4, blue over red {tint:.1f} of 72')
    if abs(brightness - 46.4) > 2 or not 10 < tint < 50:
        sys.exit(f'Acrylic luminosity drew brightness {brightness:.1f} and blue over red {tint:.1f}')


def effect_sources(*paths):
    left, right = map(rgb, paths)
    near = lambda pixel, color: channel_diff(pixel, color) <= 6
    white, wallpaper, red = (255, 255, 255), (51, 102, 153), (255, 0, 0)
    checks = [
        near(left.getpixel((237, 190)), white), near(left.getpixel((317, 190)), wallpaper),
        near(right.getpixel((317, 190)), white), near(right.getpixel((237, 190)), wallpaper),
        near(left.getpixel((210, 220)), wallpaper), near(left.getpixel((150, 120)), red),
    ]
    if not all(checks):
        sys.exit(f'The pointer and wallpaper effect drew {checks}: {[left.getpixel(p) for p in ((237, 190), (317, 190), (210, 220), (150, 120))]}')


def reveal(*paths):
    left, right, calm, whole, half = (Image.open(path).convert('L') for path in paths)
    def brightest(image, pointer):
        px, py = pointer
        return max(((image.getpixel((x, y)), x, y) for x in range(100, 300) for y in range(100, 160)
                    if not (px - 2 <= x <= px + 32 and py - 2 <= y <= py + 40)))
    def edge(image, x0, width):
        ring = [(x, y) for x in range(x0, x0 + width) for y in (100, 101, 158, 159)] + \
            [(x, y) for y in range(100, 160) for x in (x0, x0 + 1, x0 + width - 2, x0 + width - 1)]
        return max(image.getpixel(point) for point in ring)
    spots = [brightest(left, (120, 130)), brightest(right, (280, 130))]
    near, far = edge(right, 310, 120), edge(right, 600, 120)
    print(f'Brightest {spots}, edge within reach {near}, out of reach {far}')
    problems = [f'brightest {spot} not at the pointer {pointer}' for spot, pointer in zip(spots, ((120, 130), (280, 130)))
                if spot[0] < 70 or abs(spot[1] - pointer[0]) > 24 or abs(spot[2] - pointer[1]) > 32]
    if near < 55 or far > 42:
        problems.append(f'edge within reach {near}, out of reach {far}')
    # Without the pointer (its cursor at 280,130): lit from the middle and
    # evenly along the edge, and dark on the neighbours.
    sides = [calm.getpixel((x, 100)) for x in (130, 200, 270)]
    inner = [calm.getpixel((x, 120)) for x in (110, 200, 264)]
    rest = max(edge(calm, 310, 120), edge(calm, 600, 120))
    print(f'Calm: edge {sides}, inside {inner}, neighbours {rest}')
    if min(sides) < 70 or max(sides) - min(sides) > 12 or not inner[1] > inner[0] > 45 or inner[1] <= inner[2] or rest > 42:
        problems.append(f'calm edge {sides}, inside {inner}, neighbours {rest}')
    # A Strength of 50 % lies halfway to the background, also where both lights do.
    halves = [(half.getpixel(point), (40 + whole.getpixel(point)) / 2) for point in ((200, 100), (130, 100), (200, 120))]
    print(f'Strength 50 % and the half of 100 %: {halves}')
    if max(abs(drawn - wanted) for drawn, wanted in halves) > 2:
        problems.append(f'Strength 50 % against the half of 100 %: {halves}')
    if problems:
        sys.exit('Reveal light: ' + '; '.join(problems))


def reveal_panel(none_path, reveal_path, *rect):
    none, lit_image = rgb(none_path), rgb(reveal_path)
    x, y, width, height = map(int, rect)
    box = (x, y, x + width, y + height)
    difference = ImageChops.difference(none.crop(box), lit_image.crop(box))
    lit = max(high for _, high in difference.getextrema())
    print(f'Reveal light lights the edge of Quick Settings at rest by {lit} in {difference.getbbox()} of {box}')
    if lit < 24:
        sys.exit(f'Reveal light lit the edge of Quick Settings at rest by {lit} in {box}')


def iridescent(*paths):
    left, right, middle, still = map(rgb, paths)
    def hsv(pixel):
        return colorsys.rgb_to_hsv(*(channel / 255 for channel in pixel))
    def cursor(x, y):
        return any(px - 2 <= x <= px + 32 and py - 2 <= y <= py + 40 for px, py in ((120, 130), (320, 130)))
    inside = [(x, y) for x in range(106, 334) for y in range(106, 154) if not cursor(x, y)]
    buckets = {}
    for point in inside:
        h, s, v = hsv(left.getpixel(point))
        if s > 0.15:
            buckets[int(h * 6) % 6] = buckets.get(int(h * 6) % 6, 0) + 1
    hues = sorted(bucket for bucket, count in buckets.items() if count >= 40)
    def turn(a, b):
        d = abs(a - b) % 1
        return min(d, 1 - d) * 360
    fixed = [(x, 112) for x in range(200, 241, 10)]
    shifts = [turn(hsv(left.getpixel(point))[0], hsv(right.getpixel(point))[0]) for point in fixed]
    print(f'Iridescent hues {hues} ({buckets}), fixed pixels turn by {[round(s) for s in shifts]} degrees')
    if len(hues) < 3 or min(shifts) < 30:
        sys.exit(f'Iridescent showed hues {hues} and turned the fixed pixels by {shifts}')
    # Left of the cursors at 220,130 and 320,130.
    off = box_diff(middle, still, (100, 100, 218, 160))
    if off > 1:
        sys.exit(f'Iridescent that does not follow the pointer is off by {off} from one with it in the middle')


def effect_none(before_path, after_path, *rect):
    before, after = rgb(before_path), rgb(after_path)
    x, y, width, height = map(int, rect)
    box = (x - 8, y - 8, x + width + 8, y + height + 8)
    difference = ImageChops.difference(before.crop(box), after.crop(box))
    largest = max(high for _, high in difference.getextrema())
    if largest > 0:
        sys.exit(f'None drew the hovered app button differently after the effects: {largest} at {difference.getbbox()}')


def effect_drawn(plain_path, effect_path, name, *rect):
    """A surface effect as the only change of a state draws over its element."""
    plain, effect = rgb(plain_path), rgb(effect_path)
    x, y, width, height = map(int, rect)
    largest = box_diff(plain, effect, (x, y, x + width, y + height))
    print(f'{name}: effect changed the element by {largest}')
    if largest <= 8:
        sys.exit(f'{name}: the surface effect alone drew nothing (largest change {largest})')


def frosted_edge(*paths):
    first, second, flat = map(rgb, paths)
    def edge_cols(image):
        cols = []
        for y in range(120, 180):
            for x in range(170, 230):
                l0 = sum(image.getpixel((x, y))) / 3.0
                l1 = sum(image.getpixel((x + 1, y))) / 3.0
                if l0 < 128.0 <= l1:
                    cols.append(x + (128.0 - l0) / max(l1 - l0, 1e-6))
                    break
        return cols
    default_cols = edge_cols(first)
    flat_cols = edge_cols(flat)
    if len(default_cols) != 60 or len(flat_cols) != 60:
        sys.exit(f'Frosted edge missing rows: default={len(default_cols)}, flat={len(flat_cols)}')
    default_spread = max(default_cols) - min(default_cols)
    flat_spread = max(flat_cols) - min(flat_cols)
    frame_diff = box_diff(first, second, (130, 110, 270, 190))
    print(f'Frosted edge spread {default_spread:.2f} px at default, {flat_spread:.2f} px at Distortion 0, frame diff {frame_diff}')
    if default_spread <= 4.0 or flat_spread > 0.5 or frame_diff > 0:
        sys.exit(f'Frosted signature check failed: default={default_spread:.2f}, flat={flat_spread:.2f}, frame_diff={frame_diff}')


def mica_wallpaper(*paths):
    # The cover sits at 80,80 (240x140) and the layer at 140,126 (120x48):
    # check its centre (200,150) against the red cover outside (100,100).
    none_img, default_img, strong_img = map(rgb, paths)
    outside = default_img.getpixel((100, 100))
    none_px = none_img.getpixel((200, 150))
    default_px = default_img.getpixel((200, 150))
    strong_px = strong_img.getpixel((200, 150))
    print(f'Mica wallpaper tint over red cover: outside={outside} none={none_px} default={default_px} strong={strong_px}')
    if outside[0] < 250 or outside[2] > 4 or none_px[0] < 250 or none_px[2] > 4:
        sys.exit(f'Cover or None was not solid red: outside={outside} none={none_px}')
    if default_px[2] < 55 or default_px[0] > 200:
        sys.exit(f'Mica default did not move toward the blue wallpaper: {default_px}')
    if strong_px[2] < default_px[2] + 30 or strong_px[0] > default_px[0] - 30:
        sys.exit(f'Mica tintStrength=100 did not strengthen the wallpaper tint: default={default_px} strong={strong_px}')


def mica_blur(*paths):
    # The layer is at 140,126, 240 by 100, over a wallpaper of black and white
    # stripes 32 px wide (white where x // 32 is odd): its middle row, clear
    # of the rounded corners.
    sharp, soft, softer, default, none, half = map(rgb, paths)
    xs = range(160, 360)

    def row(image):
        return [0.2126 * r + 0.7152 * g + 0.0722 * b for r, g, b in (image.getpixel((x, 176)) for x in xs)]

    def measure(image):
        lum = row(image)
        steps = max(abs(a - b) for a, b in zip(lum, lum[1:]))
        # Stripe centres: how much brighter the white stripes are.
        white = statistics.mean(v for x, v in zip(xs, lum) if (x // 32) % 2 and x % 32 == 16)
        black = statistics.mean(v for x, v in zip(xs, lum) if not (x // 32) % 2 and x % 32 == 16)
        return round(max(lum) - min(lum), 1), round(steps, 1), round(white - black, 1)

    measured = {name: measure(image) for name, image in
                (('blur 0', sharp), ('blur 24', soft), ('blur 200', softer), ('default', default), ('none', none))}
    print('Mica over stripes (range, largest step, white - black):', measured)
    (range0, step0, follow0), (range24, step24, follow24), (range200, step200, follow200) = (
        measured['blur 0'], measured['blur 24'], measured['blur 200'])
    if measured['none'][0] > 2:
        sys.exit(f'The cover without Mica was not flat: {measured["none"]}')
    if range0 < 150 or step0 < 100 or follow0 < 150:
        sys.exit(f'Mica at blur 0 did not show the sharp wallpaper: {measured["blur 0"]}')
    if not (range24 >= 40 and follow24 >= 40 and step24 <= 12):
        sys.exit(f'Mica at blur 24 did not show the wallpaper smoothly blurred: {measured["blur 24"]}')
    if not (range200 < range24 - 20 and step200 <= step24 and follow200 >= 0):
        sys.exit(f'Mica at blur 200 was not smoother than at 24: {measured}')
    if measured['default'][0] < 20 or measured['default'][2] < 20:
        sys.exit(f'The tint covered the wallpaper at the default options: {measured["default"]}')
    # Strength 50 % is half of the effect and half of the cover, also on the
    # smoothed edge of the rounded corners.
    off = max(abs(half.getpixel(at)[c] - (none.getpixel(at)[c] + sharp.getpixel(at)[c]) / 2)
              for at in ((x, y) for x in range(140, 380) for y in range(126, 226)) for c in range(3))
    print(f'Mica at Strength 50 is off the middle of 0 and 100 by {off}')
    if off > 2:
        sys.exit(f'Mica at Strength 50 is not half of the effect: off by {off}')


def mica_blend(sharp_path, none_path, *paths):
    # The layer of mica_blur, its material of an alpha of 0.8 over the cover,
    # and over it a gradient, mixed as the W3C compositing specification says.
    def lum(c):
        return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]

    def with_lum(c, wanted):
        c = [v + wanted - lum(c) for v in c]
        low, high = min(c), max(c)
        if low < 0:
            c = [wanted + (v - wanted) * wanted / (wanted - low) for v in c]
        if high > 1:
            c = [wanted + (v - wanted) * (1 - wanted) / (high - wanted) for v in c]
        return c

    def soft(b, s):
        curve = ((16 * b - 12) * b + 4) * b if b <= 0.25 else b ** 0.5
        return b - (1 - 2 * s) * b * (1 - b) if s <= 0.5 else b + (2 * s - 1) * (curve - b)

    each = {
        'multiply': lambda b, s: b * s,
        'screen': lambda b, s: b + s - b * s,
        'overlay': lambda b, s: 2 * b * s if b < 0.5 else 1 - 2 * (1 - b) * (1 - s),
        'soft-light': soft,
        'color-dodge': lambda b, s: min(b / (1 - s), 1),
        'color-burn': lambda b, s: 1 - min((1 - b) / s, 1),
    }
    whole = {'luminosity': lambda b, s: with_lum(b, lum(s)), 'color': lambda b, s: with_lum(s, lum(b))}
    sharp, none = rgb(sharp_path), rgb(none_path)
    for path in paths:
        mode = path.split('mica-blend-')[1].removesuffix('.png')
        image = rgb(path)
        off = 0
        for x in range(176, 360, 16):
            t = (x + 0.5 - 140) / 240
            start, end = (200, 60, 30), (40, 120, 220)
            tint = [(a + (b - a) * t) / 255 for a, b in zip(start, end)]
            alpha = 0.8 - 0.4 * t
            cover = [v / 255 for v in none.getpixel((x, 176))]
            drawn = [v / 255 for v in sharp.getpixel((x, 176))]
            below = [min(max((d - 0.2 * c) / 0.8, 0), 1) for d, c in zip(drawn, cover)]
            mixed = whole[mode](below, tint) if mode in whole else [each[mode](b, s) for b, s in zip(below, tint)]
            # Over the part of the cover the material leaves, the tint is a plain color.
            wanted = [(1 - alpha) * d + alpha * (0.8 * m + 0.2 * s) for d, m, s in zip(drawn, mixed, tint)]
            got = image.getpixel((x, 176))
            off = max(off, max(abs(g - 255 * w) for g, w in zip(got, wanted)))
        print(f'Blend mode {mode} is off by {off:.1f}')
        if off > 4:
            sys.exit(f'Blend mode {mode} is not that of the W3C: off by {off:.1f}')


def aurora(*paths):
    # Backdrop sits at 80,80 (240x140); layer sits at 130,110 (140x80).
    t1, t2, glow0 = map(rgb, paths)
    outside = t1.getpixel((100, 100))
    points = [(200, 111), (200, 188), (131, 150), (268, 150)]
    c1 = [t1.getpixel(p) for p in points]
    c2 = [t2.getpixel(p) for p in points]
    ring_spread = max(channel_diff(a, b) for i, a in enumerate(c1) for b in c1[i + 1:])
    time_shift = max(channel_diff(a, b) for a, b in zip(c1, c2))
    border_lift = min(channel_diff(p, outside) for p in c1)
    inner_default = t1.getpixel((200, 117))
    inner_glow0 = glow0.getpixel((200, 117))
    glow_delta = channel_diff(inner_default, inner_glow0)
    print(f'Aurora border lift={border_lift} ring_spread={ring_spread} time_shift={time_shift} glow_delta={glow_delta} t1={c1} t2={c2}')
    if channel_diff(outside, (20, 20, 24)) > 4:
        sys.exit(f'Aurora backdrop was not #141418: {outside}')
    if border_lift < 50:
        sys.exit(f'Aurora border did not light up above dark backdrop: lift={border_lift} c1={c1}')
    if ring_spread < 35:
        sys.exit(f'Aurora border did not vary in color around the perimeter: ring_spread={ring_spread} c1={c1}')
    if time_shift < 25:
        sys.exit(f'Aurora border color did not rotate over time: time_shift={time_shift} t1={c1} t2={c2}')
    if glow_delta < 12 or channel_diff(inner_glow0, outside) > 4:
        sys.exit(f'Aurora glow check failed: inner_default={inner_default} inner_glow0={inner_glow0} outside={outside}')


def sharp_shadow(out, *plain_box):
    x1, y1, x2, y2 = map(int, plain_box)
    plain = rgb(f'{out}/sharp-plain.png')
    # The middle half of the zoomed Calculator icon is its opaque body, full of
    # sharp key edges; the shadow lies below it and never shows there.
    inset = (x2 - x1) // 4
    inner = [(x, y) for x in range(x1 + inset, x2 - inset) for y in range(y1 + inset, y2 - inset)]
    # Just outside the icon box, above the bar, the shadow darkens the wallpaper.
    ring = [(x, y) for x in range(x1, x2) for y in range(y1 - 6, y1 - 1)]
    diff = lambda a, b, p: channel_diff(a.getpixel(p), b.getpixel(p))
    for name in ('weight1', 'weight0'):
        shadowed = rgb(f'{out}/sharp-{name}.png')
        inside = [diff(plain, shadowed, p) for p in inner]
        worst, mean = max(inside), sum(inside) / len(inside)
        shown = sum(diff(plain, shadowed, p) for p in ring) / len(ring)
        print(f'{name}: inside the icon max {worst}, mean {mean:.2f}; shadow beside it {shown:.2f}')
        if worst > 6 or shown < 1:
            sys.exit(f'The {name} shadow changed the zoomed icon (max {worst}, mean {mean:.2f}) or did not show ({shown:.2f})')


def folder_shadow(out, *entries):
    failed = []
    for entry in entries:
        style, *box = entry.split()
        x1, y1, x2, y2 = map(int, box)
        image = rgb(f'{out}/folder-shadow-{style}.png')
        # Red shadow pixels in and up to 5 px around the folder icon; the member
        # icons (Calculator, Text Editor, the test apps) have no pure red.
        red = sum(1 for x in range(x1 - 5, x2 + 5) for y in range(y1 - 5, y2 + 5)
                  if (lambda r, g, b: r > 170 and g < 70 and b < 70)(*image.getpixel((x, y))))
        print(f'{style}: {red} shadow pixels')
        if red < 40:
            failed.append(f'{style} ({red})')
    if failed:
        sys.exit(f'Folder icons without their shadow: {", ".join(failed)}')


def progress_bar(none_path, bar_path, *numbers):
    """The box of the pixels a progress bar changed within a region, against
    the box expected there: region x y width height, then the box."""
    region_x, region_y, region_width, region_height, *expected = (round(float(number)) for number in numbers)
    box = (region_x, region_y, region_x + region_width, region_y + region_height)
    difference = ImageChops.difference(rgb(none_path).crop(box), rgb(bar_path).crop(box))
    changed = ImageChops.lighter(ImageChops.lighter(*difference.split()[:2]), difference.split()[2])
    bounds = changed.point(lambda value: 255 if value > 8 else 0).getbbox()
    if not bounds:
        sys.exit(f'No progress bar pixels in {box}')
    left, top, right, bottom = bounds
    measured = [region_x + left, region_y + top, right - left, bottom - top]
    print(f'Progress bar at {measured}, expected {expected}')
    if any(abs(a - b) > 1 for a, b in zip(measured, expected)):
        sys.exit(f'The progress bar is at {measured}, not {expected}')


def progress_fill(shot_path, x, y, width, height, *colors):
    """The colors of a progress bar fill at its start, middle and end, on its
    middle row: each 'red,green,blue' within 48 per channel, or '-'."""
    image = rgb(shot_path)
    x, y, width, height = (round(float(number)) for number in (x, y, width, height))
    row = y + height // 2
    failed = []
    for name, column, expected in zip(['start', 'middle', 'end'], [x + 1, x + width // 2, x + width - 2], colors):
        pixel = image.getpixel((column, row))
        print(f'Fill {name} at {column},{row}: {pixel}, expected {expected}')
        if expected != '-' and channel_diff(pixel, map(int, expected.split(','))) > 48:
            failed.append(f'{name} {pixel} not {expected}')
    if failed:
        sys.exit(f'The progress bar fill is wrong: {", ".join(failed)}')


def painted_fill(name, shot_path, x, y, width, height, color):
    """A painted fill of one colour, 'red,green,blue', at the middle of its
    left, right and top sides, 3 px inside: within 8 per channel, no shadow
    over it. (A shadow drawn over the fill covered all of it; the bottom of
    a popup may hold a footer of its own.)"""
    image = rgb(shot_path)
    x, y, width, height = (int(number) for number in (x, y, width, height))
    expected = [int(value) for value in color.split(',')]
    points = {'left': (x + 3, y + height // 2), 'right': (x + width - 4, y + height // 2),
              'top': (x + width // 2, y + 3)}
    failed = []
    for side, point in points.items():
        pixel = image.getpixel(point)
        print(f'{name} {side} at {point}: {pixel}')
        if channel_diff(pixel, expected) > 8:
            failed.append(f'{side} {pixel}')
    if failed:
        sys.exit(f'The painted fill of the {name} is not {color}: {", ".join(failed)}')


def luminance(pixel):
    """The relative luminance of an sRGB pixel (WCAG 2)."""
    def linear(value):
        value /= 255
        return value / 12.92 if value <= 0.03928 else ((value + 0.055) / 1.055) ** 2.4
    r, g, b = (linear(v) for v in pixel[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    high, low = sorted((luminance(a), luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def text_contrast(name, shot_path, x, y, width, height, least='4.5', theme='any'):
    """The text inside a box reads on its background: the median pixel of
    the box is the background, the pixel that stands out most from it is the
    text, and the two have at least the given contrast ratio."""
    x, y, width, height = map(int, (x, y, width, height))
    image = rgb(shot_path).crop((x, y, x + width, y + height))
    pixels = [image.getpixel((px, py)) for py in range(image.height) for px in range(image.width)]
    background = tuple(int(statistics.median(p[i] for p in pixels)) for i in range(3))
    text = max(pixels, key=lambda p: contrast(p, background))
    ratio = contrast(text, background)
    print(f'{name}: text {text} on {background}, contrast {ratio:.2f}')
    if ratio < float(least):
        sys.exit(f'{name}: the text does not read on its bar (contrast {ratio:.2f} < {least}, text {text} on {background})')
    # A dark set draws a dark bar and a light set a light one (N37).
    shade = luminance(background)
    if theme == 'dark' and shade > 0.1 or theme == 'light' and shade < 0.3:
        sys.exit(f'{name}: the bar is not {theme} (background {background}, luminance {shade:.2f})')


def text_align(align, shot_path, x, y, width, height, text_width):
    """Where a light label text is drawn in its box of x, y, width, height:
    the columns with a pixel brighter than 150, against the room the box
    leaves the text of text_width px, within 4 px."""
    image = rgb(shot_path)
    x, y, width, height, text_width = (int(number) for number in (x, y, width, height, text_width))
    columns = [column for column in range(x, x + width)
               if any(sum(image.getpixel((column, row))) / 3 > 150 for row in range(y, y + height))]
    if not columns:
        sys.exit(f'{align}: no text in {x},{y} {width}x{height}')
    left, right = columns[0] - x, x + width - 1 - columns[-1]
    room = width - text_width
    expected = {'left': 0, 'center': room // 2, 'right': room, 'none': 0}[align]
    print(f'{align}: text drawn from {left} px to {right} px from the right end; expected left {expected} of {room}')
    if abs(left - expected) > 4:
        sys.exit(f'{align}: the text starts {left} px into its box, not {expected}')


def same_look(*args):
    """Pairs of screenshots, fresh install then set, alike to the pixel in a box."""
    *paths, x, y, width, height = args
    box = (int(x), int(y), int(x) + int(width), int(y) + int(height))
    worst = []
    for fresh_path, set_path in zip(paths[::2], paths[1::2]):
        diff = box_diff(rgb(fresh_path), rgb(set_path), box)
        print(f'{set_path}: largest difference {diff}')
        if diff:
            worst.append(f'{set_path} by {diff}')
    if worst:
        sys.exit(f'Not drawn like a fresh install: {", ".join(worst)}')


def icon_content(path, *numbers, matches=lambda r, g, b: min(r, b) - g > 110):
    """The drawn content of normalized test icons (magenta on transparency,
    tests/shell/js/normalize_icons_1.js): groups of a region x y width height
    and the content box expected in it, each within a pixel. `-` for the
    expected box prints the measured one only."""
    image = rgb(path)
    wrong = []
    for at in range(0, len(numbers), 8):
        region = [round(float(number)) for number in numbers[at:at + 4]]
        expected = numbers[at + 4:at + 8]
        x, y, width, height = region
        # Half covered edge pixels count, a quarter does not: blended over
        # the dark bar they keep red and blue well above green.
        pixels = [(px, py) for px in range(x, x + width) for py in range(y, y + height)
                  if matches(*image.getpixel((px, py)))]
        if not pixels:
            wrong.append(f'no content in {region}')
            continue
        xs, ys = [px for px, _ in pixels], [py for _, py in pixels]
        measured = [min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1]
        print(f'Icon content at {measured}, expected {list(expected)}')
        if '-' not in expected and any(abs(a - round(float(b))) > 1 for a, b in zip(measured, expected)):
            wrong.append(f'content at {measured}, not {list(expected)}')
    if wrong:
        sys.exit(f'{path}: {"; ".join(wrong)}')


def icon_shadow(path, *numbers):
    """The visible part of a green icon shadow (`icon-content` groups):
    what the magenta content of the icon does not cover."""
    icon_content(path, *numbers, matches=lambda r, g, b: g - max(r, b) > 110)


def see_through(field, transparency, path, *points):
    """The Normal look of a folder item over a black popup shows its colour at
    the transparency of its style once, not through two layers of it, on an
    item at rest and on one whose state inherits Normal alike."""
    image = rgb(path)
    colour = {'background': (200, 0, 200), 'border': (0, 200, 0)}[field]
    wanted = tuple(value * (100 - int(transparency)) / 100 for value in colour)
    shown = [image.getpixel((int(x), int(y))) for x, y in zip(points[::2], points[1::2])]
    print(f'{field} at {transparency} %: at rest and running {shown}, wanted {wanted}')
    if any(channel_diff(pixel, wanted) > 3 for pixel in shown):
        sys.exit(f'{field} at {transparency} %: {shown}, wanted {wanted}')


def miniature_border(folder, *jobs):
    """Each job is file:width:radius:around, the picture of a window
    miniature with so many pixels around it. A magenta border of the width runs along all four sides,
    starts at the edge of the miniature and is nowhere else; the corners are
    drawn without a radius and cut with one (audit item N20)."""
    failed = []
    for job in jobs:
        name, *numbers = job.split(':')
        width, radius, around = map(int, numbers)
        image = rgb(f'{folder}/{name}')
        right, bottom = image.width - around - 1, image.height - around - 1

        def drawn(x, y):
            red, green, blue = image.getpixel((x, y))
            return red > 200 and green < 60 and blue > 200

        wrong = []
        for part in (0.3, 0.5, 0.7):
            x, y = (round(around + (end - around) * part) for end in (right, bottom))
            # Each run starts outside the miniature and ends in its middle.
            for side, points in (
                ('top', [(x, step) for step in range(0, image.height // 2)]),
                ('right', [(step, y) for step in range(image.width - 1, image.width // 2, -1)]),
                ('bottom', [(x, step) for step in range(image.height - 1, image.height // 2, -1)]),
                ('left', [(step, y) for step in range(0, image.width // 2)]),
            ):
                shown = [index - around for index, point in enumerate(points) if drawn(*point)]
                if shown != list(range(width)):
                    wrong.append(f'{side} at {part:.0%}: {len(shown)} px from {shown[0] if shown else None}')
        for corner in ((around, around), (right, around), (around, bottom), (right, bottom)):
            if drawn(*corner) != (radius == 0):
                wrong.append(f'corner {corner} {"drawn" if radius else "not drawn"}')
        if wrong:
            failed.append(f'{name}: {"; ".join(wrong)}')
    print(f'{len(jobs) - len(failed)} of {len(jobs)} miniature borders right')
    if failed:
        sys.exit('\n'.join(failed))


def state_look(case, path, *points):
    """A state draws its own look, not the look of the state below it: an
    own fill, border and round corners show (case `*-own`: red, blue), a
    Normal look shows its green fill and yellow border (`*-normal`), and an
    own Background and Border off show neither (any other case)."""
    image = rgb(path)
    fill, edge, corner = (image.getpixel((int(x), int(y))) for x, y in zip(points[::2], points[1::2]))
    print(f'{case}: fill {fill}, edge {edge}, corner {corner}')
    green, yellow, red, blue = (20, 160, 20), (230, 230, 20), (220, 20, 20), (20, 20, 220)
    near = lambda pixel, color: channel_diff(pixel, color) < 40
    wrong = []
    if case.endswith('-own'):
        wrong += [] if near(fill, red) else ['the fill is not the Attention red']
        wrong += [] if near(edge, blue) else ['the border is not the Attention blue']
        wrong += [f'the round corner shows {name}' for name, color in
                  [('red', red), ('blue', blue), ('the state green', green), ('the state yellow', yellow)]
                  if near(corner, color)]
    elif case.endswith('-normal'):
        wrong += [] if near(fill, green) else ['the fill is not the Normal green']
        wrong += [] if near(edge, yellow) else ['the border is not the Normal yellow']
    else:
        wrong += [f'the {name} of the state below shows at the {point}' for point, pixel in [('fill', fill), ('border', edge)]
                  for name, color in [('green fill', green), ('yellow border', yellow)] if near(pixel, color)]
    if wrong:
        sys.exit(f'{case}: {", ".join(wrong)}')


def attention_order(look, where, step, shots, *points):
    """A folder item asking for attention draws its look between its border
    and its icon and on its border: red and blue with the style (own), or
    another colour than without attention (theme)."""
    fill, edge = [(int(points[i]), int(points[i + 1])) for i in (0, 2)]
    off, shot = rgb(f'{shots}-off.png'), rgb(f'{shots}-{step}.png')
    print(f'{look} {where} {step}: fill {shot.getpixel(fill)} was {off.getpixel(fill)}, '
          f'edge {shot.getpixel(edge)} was {off.getpixel(edge)}')
    if look == 'own':
        shown = channel_diff(shot.getpixel(fill), (220, 20, 20)) < 40 and channel_diff(shot.getpixel(edge), (20, 20, 220)) < 40
    else:
        shown = channel_diff(shot.getpixel(fill), off.getpixel(fill)) >= 8
    if not shown:
        print('across the edge:', *(shot.getpixel((edge[0] + dx, edge[1])) for dx in range(-4, 8)))
        sys.exit(f'{look} {where} {step}: the attention look is not drawn')


def background_off(out, *entries):
    """Each entry is name:x,y,w,h[/x,y,w,h...], the box of a surface and the
    boxes of its icons and window copies. Outside those, a surface whose
    Background is off leaves most of the striped backdrop (4 px stripes,
    magenta from x = 0, then yellow) as it was: only text and borders
    change it."""
    stripes = ((255, 0, 255), (255, 255, 0))
    failed = []
    for entry in entries:
        name, boxes = entry.split(':')
        (x, y, width, height), *skips = [tuple(map(int, b.split(','))) for b in boxes.split('/')]
        image = rgb(f'{out}/background-off-{name}.png')
        mask = Image.new('1', image.size, 0)
        draw = ImageDraw.Draw(mask)
        for sx, sy, sw, sh in skips:
            draw.rectangle((sx, sy, sx + sw - 1, sy + sh - 1), fill=1)
        # Inset by the corner radius and border of a theme surface.
        inset = 6
        kept = total = 0
        for py in range(max(y + inset, 0), min(y + height - inset, image.height)):
            for px in range(max(x + inset, 0), min(x + width - inset, image.width)):
                if mask.getpixel((px, py)):
                    continue
                total += 1
                kept += channel_diff(image.getpixel((px, py)), stripes[px // 4 % 2]) <= 6
        share = kept / total if total else 0
        print(f'{name}: {share:.0%} of {total} backdrop pixels unchanged')
        if share < 0.6:
            failed.append(f'{name} ({share:.0%})')
    if failed:
        sys.exit(f'Surfaces that draw a background with Background off: {", ".join(failed)}')



def edge_colors(path, *entries):
    """Each entry is name:x,y,w,h:red,green,blue, the box of an element with
    a border of its own, 3 px, drawn inside it. The middle of its top and
    right edges, 2 px inside, shows the colour of the border (fix list F31,
    F40, F42: borders of titles and cards that drew nothing). The Alt-Tab
    card draws it inside the 2 px transparent border of the theme; the left
    edge of a title is under its text."""
    image = rgb(path)
    failed = []
    for entry in entries:
        name, numbers, color = entry.split(':')
        x, y, width, height = map(int, numbers.split(','))
        expected = [int(value) for value in color.split(',')]
        for side, point in (('top', (x + width // 2, y + 2)), ('right', (x + width - 3, y + height // 2))):
            pixel = image.getpixel(point)
            print(f'{name} {side} at {point}: {pixel}')
            if channel_diff(pixel, expected) > 60:
                failed.append(f'{name} {side} {pixel}')
    if failed:
        sys.exit(f'Borders not drawn in their colour: {", ".join(failed)}')


def bar_border(folder, *jobs):
    """Each job is name:x,y, a point on the line of a bar with a border on
    one edge, in the pictures <name>-yellow, -blue (0 % transparent),
    -faint-yellow and -faint-blue (80 %). St paints a border in the colour of
    its top side, so a line at another edge kept the colour of the
    stylesheet (audit item N25)."""
    failed = []
    for job in jobs:
        name, point = job.split(':')
        x, y = map(int, point.split(','))
        yellow, blue, faint_yellow, faint_blue = (rgb(f'{folder}/bar-border-{name}-{look}.png').getpixel((x, y))
                                                  for look in ('yellow', 'blue', 'faint-yellow', 'faint-blue'))
        print(f'{name} at {x},{y}: {yellow} {blue}, faint {faint_yellow} {faint_blue}')
        solid = channel_diff(yellow, (255, 220, 0)) <= 4 and channel_diff(blue, (0, 0, 255)) <= 4
        # A fifth of the difference between the two colours is left.
        faint = all(abs((a - b) / 5 - (c - d)) <= 4
                    for a, b, c, d in zip(yellow, blue, faint_yellow, faint_blue))
        if not (solid and faint):
            failed.append(name)
    if failed or not jobs:
        sys.exit(f'Bar borders not drawn in their colour: {", ".join(failed)}')


def show_desktop_effects(folder, *jobs):
    """Each job is name:x,y,w,h:end, the area around the Show desktop button
    and the side of it that ends the bar, in the pictures <name>-fill
    (magenta), -glow (a solid yellow ring of 4 px inside it) and -shadow
    (6 px outside it). All three follow one box: the Glow covers the edges of
    the Background and nothing beside it, and the Shadow lies right beside
    its inner side and nowhere else, also not outside the round end of the
    bar (audit item N41). A bar at the side clips each button to its box
    (panelVerticalItemsController.js), so there no Shadow shows."""
    failed = []
    for job in jobs:
        name, area, end = job.split(':')
        x, y, width, height = map(int, area.split(','))
        images = {look: rgb(f'{folder}/desktop-effects-{name}-{look}.png') for look in ('fill', 'glow', 'shadow')}
        size = images['fill'].size

        def pixels(look, color):
            image = images[look]
            return {(px, py) for px in range(max(x, 0), min(x + width, size[0]))
                    for py in range(max(y, 0), min(y + height, size[1]))
                    if channel_diff(image.getpixel((px, py)), color) <= 40}

        def out(px, py):
            """How far a pixel is towards the end of the bar."""
            return {'right': px, 'left': -px, 'bottom': py}[end]

        fill = pixels('fill', (230, 0, 230))
        if not fill:
            sys.exit(f'{name}: no Background of the Show desktop button in {area}')
        left_over = pixels('glow', (230, 0, 230))
        glow, shadow = pixels('glow', (255, 220, 0)), pixels('shadow', (255, 220, 0))

        def around(px, py):
            return {(px - 1, py), (px + 1, py), (px, py - 1), (px, py + 1)}

        edges = {pixel for pixel in fill if not around(*pixel) <= fill}
        inner = min(out(*pixel) for pixel in fill)
        band = {out(*pixel) for pixel in shadow}
        wrong = {
            'glow beside the fill': sum(not around(*pixel) & fill for pixel in glow - fill),
            'edge without glow': len(edges & left_over),
            'shadow not beside the inner side': sum(not inner - 6 <= out(*pixel) < inner for pixel in shadow),
            'shadow columns missing': 0 if end == 'bottom' else len(set(range(inner - 6, inner)) - band),
        }
        print(f'{name}: fill {len(fill)}, glow {len(glow)}, shadow {len(shadow)} px, {wrong}')
        if not glow or any(wrong.values()):
            failed.append(name)
    if failed or not jobs:
        sys.exit(f'Show desktop effects not on the box of the Background: {", ".join(failed)}')


def acrylic_tooltip(black_path, white_path, box, shift):
    """The Dark Acrylic tooltip (x,y,w,h) over black, then moved along x by
    shift over white: its translucent dark background shows its Acrylic, so
    the inside of its left edge, away from the text and the corners, is
    dark over black and light over white once it has moved."""
    x, y, width, height = map(int, box.split(','))
    shift = int(shift)

    def edge(path, dx):
        image = rgb(path)
        values = [sum(image.getpixel((px, py))) / 3
                  for px in range(x + dx + 4, x + dx + 10) for py in range(y + height // 2 - 3, y + height // 2 + 4)]
        return statistics.mean(values)

    black, white = edge(black_path, 0), edge(white_path, shift)
    print(f'Tooltip Acrylic over black {black:.0f}, moved over white {white:.0f}')
    if black > 60 or white < 120:
        sys.exit(f'The tooltip Acrylic showed {black:.0f} over black and {white:.0f} over white after it moved')


def acrylic_even_edges(path, box, edges):
    """An Acrylic bar (x,y,w,h) over an even backdrop: along each named edge
    of the screen (left, right, top, bottom) the bar has its own colour, the
    one it has 24 px further in, on every line where that inner pixel shows
    the bar and not its content."""
    image = rgb(path)
    x, y, width, height = map(int, box.split(','))
    pixels = [image.getpixel((px, py)) for px in range(x, x + width, 3) for py in range(y, y + height, 3)]
    colour = max(set(pixels), key=pixels.count)
    close = lambda pixel, limit: max(abs(a - b) for a, b in zip(pixel, colour)) <= limit
    lines = {
        'left': [((x, py), (x + 24, py)) for py in range(y, y + height)],
        'right': [((x + width - 1, py), (x + width - 25, py)) for py in range(y, y + height)],
        'top': [((px, y), (px, y + 24)) for px in range(x, x + width)],
        'bottom': [((px, y + height - 1), (px, y + height - 25)) for px in range(x, x + width)],
    }
    for edge in edges.split(','):
        checked = [(image.getpixel(outer), image.getpixel(inner)) for outer, inner in lines[edge]
                   if close(image.getpixel(inner), 3)]
        off = [outer for outer, _ in checked if not close(outer, 4)]
        print(f'Acrylic bar {edge} edge: {len(checked)} lines checked, {len(off)} off its colour {colour}'
              + (f', first {off[0]}' if off else ''))
        if len(checked) < 10 or off:
            sys.exit(f'The Acrylic bar is not even up to the {edge} edge of the screen')


def acrylic_smooth(path, box):
    """An Acrylic bar (x,y,w,h) over a fine grid of black lines: an empty
    part of it, past the start button and before the app buttons, blurs the
    grid into an even grey (the spread of its brightness stays small)."""
    image = rgb(path)
    x, y, width, height = map(int, box.split(','))
    values = [sum(image.getpixel((px, py))) / 3
              for px in range(x + 80, x + min(500, width // 2)) for py in range(y + 6, y + height - 6)]
    spread = statistics.pstdev(values)
    print(f'Acrylic over a fine grid: brightness {statistics.mean(values):.0f}, spread {spread:.2f}')
    if spread > 1.5:
        sys.exit(f'The Acrylic bar shows the grid behind it unevenly (spread {spread:.2f})')


CASES = {
    'glass-close-rim': glass_close_rim,
    'glass-chroma': glass_chroma,
    'glass-band': glass_band,
    'glass-mirror': glass_mirror,
    'glass-press': glass_press,
    'glass-even': glass_even,
    'acrylic-even': acrylic_even,
    'emboss': emboss,
    'acrylic-grain': acrylic_grain,
    'effect-sources': effect_sources,
    'reveal': reveal,
    'reveal-panel': reveal_panel,
    'iridescent': iridescent,
    'effect-none': effect_none,
    'effect-drawn': effect_drawn,
    'frosted-edge': frosted_edge,
    'mica-wallpaper': mica_wallpaper,
    'mica-blur': mica_blur,
    'mica-blend': mica_blend,
    'aurora': aurora,
    'sharp-shadow': sharp_shadow,
    'folder-shadow': folder_shadow,
    'miniature-border': miniature_border,
    'progress-bar': progress_bar,
    'progress-fill': progress_fill,
    'same-look': same_look,
    'see-through': see_through,
    'state-look': state_look,
    'attention-order': attention_order,
    'icon-content': icon_content,
    'icon-shadow': icon_shadow,
    'background-off': background_off,
    'bar-border': bar_border,
    'show-desktop-effects': show_desktop_effects,
    'acrylic-tooltip': acrylic_tooltip,
    'acrylic-even-edges': acrylic_even_edges,
    'acrylic-smooth': acrylic_smooth,
    'painted-fill': painted_fill,
    'text-align': text_align,
    'text-contrast': text_contrast,
    'edge-colors': edge_colors,
}

if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in CASES:
        sys.exit(f'Usage: screenshots.py <{"|".join(CASES)}> <args...>')
    CASES[sys.argv[1]](*sys.argv[2:])
