"""Aware Wave logo redrawn as vectors from the supplied picture. Writes SVG (source of truth) and PNG renders."""
import os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
GOLD = '#D8B45A'
BLACK = '#0B0B0C'
os.makedirs(OUT, exist_ok=True)

# ---- geometry in the picture's own 1024 grid
A_LEFT = [(410, 325), (470, 325), (355, 555), (295, 555)]
A_RIGHT = [(470, 325), (548, 500), (492, 500), (440, 384)]
W = [(552, 500), (592, 355), (646, 468), (700, 325), (757, 325), (668, 527), (628, 527)]
# wave ribbon: top edge left->right, bottom edge right->left (cubic segments: c1, c2, end)
WAVE_START = (240, 481)
WAVE = [((300, 455), (380, 450), (460, 482)), ((540, 514), (600, 545), (680, 538)), ((720, 534), (755, 522), (782, 507)),
        ((750, 530), (715, 552), (670, 556)), ((590, 562), (530, 535), (455, 503)), ((385, 474), (310, 468), (240, 481))]
GAP = 9  # clear band around the ribbon where it crosses the letters
BOX = (232, 317, 790, 563)  # mark bounds


def bez(p0, c1, c2, p1, n=40):
    return [tuple((1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * c1[i] + 3 * (1 - t) * t * t * c2[i] + t ** 3 * p1[i] for i in (0, 1)) for t in [k / n for k in range(1, n + 1)]]


def wave_points():
    pts, cur = [WAVE_START], WAVE_START
    for c1, c2, end in WAVE:
        pts += bez(cur, c1, c2, end)
        cur = end
    return pts


def poly_d(p):
    return 'M' + ' L'.join(f'{x:g},{y:g}' for x, y in p) + ' Z'


def wave_d():
    return f'M{WAVE_START[0]},{WAVE_START[1]} ' + ' '.join(f'C{c1[0]},{c1[1]} {c2[0]},{c2[1]} {e[0]},{e[1]}' for c1, c2, e in WAVE) + ' Z'


def mark_svg(fill, bg=None, pad=0, square=False):
    x0, y0, x1, y1 = BOX
    w, h = x1 - x0, y1 - y0
    if square:
        side = w + 2 * pad
        vb = f'{x0 - pad} {y0 - (side - h) / 2:g} {side} {side}'
    else:
        vb = f'{x0 - pad} {y0 - pad} {w + 2 * pad} {h + 2 * pad}'
    vx, vy, vw, vh = [float(v) for v in vb.split()]
    back = f'<rect x="{vx:g}" y="{vy:g}" width="{vw:g}" height="{vh:g}" fill="{bg}"/>' if bg else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="Aware Wave">{back}'
            f'<defs><mask id="cut" maskUnits="userSpaceOnUse" x="{vx:g}" y="{vy:g}" width="{vw:g}" height="{vh:g}"><rect x="{vx:g}" y="{vy:g}" width="{vw:g}" height="{vh:g}" fill="#fff"/>'
            f'<path d="{wave_d()}" fill="#000" stroke="#000" stroke-width="{GAP * 2}" stroke-linejoin="round"/></mask></defs>'
            f'<g fill="{fill}"><g mask="url(#cut)"><path d="{poly_d(A_LEFT)}"/><path d="{poly_d(A_RIGHT)}"/><path d="{poly_d(W)}"/></g><path d="{wave_d()}"/></g></svg>\n')


def render_mark(scale, fill):
    """RGBA picture of the mark at `scale` px per grid unit (4x supersampled)."""
    ss = 4
    x0, y0, x1, y1 = BOX
    W_, H_ = int((x1 - x0) * scale * ss), int((y1 - y0) * scale * ss)
    tr = lambda p: [((x - x0) * scale * ss, (y - y0) * scale * ss) for x, y in p]
    letters = Image.new('L', (W_, H_), 0)
    d = ImageDraw.Draw(letters)
    for p in (A_LEFT, A_RIGHT, W):
        d.polygon(tr(p), fill=255)
    wp = tr(wave_points())
    d.polygon(wp, fill=0)
    d.line(wp + [wp[0]], fill=0, width=int(GAP * 2 * scale * ss), joint='curve')
    r = GAP * scale * ss
    for x, y in wp[::4]:
        d.ellipse((x - r, y - r, x + r, y + r), fill=0)
    ImageDraw.Draw(letters).polygon(wp, fill=255)
    alpha = letters.resize((W_ // ss, H_ // ss), Image.LANCZOS)
    img = Image.new('RGBA', alpha.size, fill)
    img.putalpha(alpha)
    return img


def font(size):
    for name in ('Montserrat-SemiBold.ttf', 'seguisb.ttf', 'segoeuib.ttf', 'arialbd.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    raise SystemExit('no font')


def wordmark(height, fill, tracking=0.22):
    f = font(height * 4)
    text = 'AWARE WAVE'
    widths = [f.getlength(c) for c in text]
    gap = height * 4 * tracking
    total = int(sum(widths) + gap * (len(text) - 1))
    asc, desc = f.getmetrics()
    img = Image.new('L', (total + 8, asc + desc), 0)
    d = ImageDraw.Draw(img)
    x = 0
    for c, w in zip(text, widths):
        d.text((x, 0), c, font=f, fill=255)
        x += w + gap
    box = img.getbbox()
    img = img.crop(box)
    img = img.resize((max(1, img.width // 4), max(1, img.height // 4)), Image.LANCZOS)
    out = Image.new('RGBA', img.size, fill)
    out.putalpha(img)
    return out


# ---- SVG sources
open(os.path.join(OUT, 'aw-mark.svg'), 'w', encoding='utf-8', newline='\n').write(mark_svg(GOLD))
open(os.path.join(OUT, 'aw-mark-on-black.svg'), 'w', encoding='utf-8', newline='\n').write(mark_svg(GOLD, BLACK, pad=70, square=True))

# ---- header logo: mark + wordmark on one line, transparent, 2x of a 44px-high header logo
mark = render_mark(132 / (BOX[3] - BOX[1]), GOLD)  # 132 px high
word = wordmark(34, GOLD)
pad = 26
logo = Image.new('RGBA', (mark.width + pad + word.width, mark.height), (0, 0, 0, 0))
logo.alpha_composite(mark, (0, 0))
logo.alpha_composite(word, (mark.width + pad, (mark.height - word.height) // 2 + 6))
logo.save(os.path.join(OUT, 'aw-logo-horizontal.png'))

# ---- site icon 512: mark on black
icon = Image.new('RGBA', (512, 512), BLACK)
m = render_mark(380 / (BOX[2] - BOX[0]), GOLD)
icon.alpha_composite(m, ((512 - m.width) // 2, (512 - m.height) // 2))
icon.convert('RGB').save(os.path.join(OUT, 'aw-icon-512.png'))

# ---- stacked logo on black (social / og fallback) 1200x630
og = Image.new('RGBA', (1200, 630), BLACK)
m = render_mark(420 / (BOX[2] - BOX[0]), GOLD)
wd = wordmark(30, GOLD, tracking=0.5)
og.alpha_composite(m, ((1200 - m.width) // 2, 180))
og.alpha_composite(wd, ((1200 - wd.width) // 2, 180 + m.height + 48))
og.convert('RGB').save(os.path.join(OUT, 'aw-logo-stacked-black.png'))
print('ok', logo.size)
