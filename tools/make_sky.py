#!/usr/bin/env python3
"""生成全站底图 site/css/sky.svg：一张蓝金星图。

画面由几组「星涟」构成：每组是一圈圈细密的同心环，像水面涟漪，也像星轨。环线用渐变描边，
朝光的一侧发白、背光的一侧沉成群青，叠在一层会反光的蓝色釉面上，看起来有光泽；环的疏密成波，
深浅、粗细、金蓝白各不相同。中心是哑光旧金珠和放射的细金线，周围散着青金石色的行星、珍珠色的月、
金色泼点、十字星芒和小星座。正中留白给页面内容。

原创矢量图（固定随机种子，可复现）。风格参考团队收集的蓝金星图类插画，不使用任何参考图像素。
    python3 tools/make_sky.py
"""
import math
import random
from pathlib import Path

R = random.Random(20261205)
W, H = 1600, 1000
OUT = Path(__file__).resolve().parent.parent / "site/css/sky.svg"


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


defs, parts = [], []

# ---------------------------------------------------------------- 1. 底色与水彩晕染：四周偏蓝、偏深，正中留亮
washes = [
    (1430, 140, 460, 280, "#2c5a98", .30), (1520, 900, 540, 300, "#1f4b8c", .34),
    (90, 980, 480, 260, "#2f62a6", .30), (130, 80, 320, 190, "#6f98c7", .24),
    (900, 1060, 520, 150, "#5b88bf", .18), (1210, 560, 240, 200, "#a9c3df", .22),
    (30, 520, 180, 260, "#4c7cba", .20), (1600, 520, 160, 240, "#3f6fb0", .22),
]
for cx, cy, rx, ry, col, op in washes:
    parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{col}" opacity="{op}" filter="url(#wc)"/>')

# ---------------------------------------------------------------- 2. 星涟
# 三种描边渐变：蓝釉（白→浅蓝→天青→群青）、金（白→浅金→金→古铜）、冰（白→浅蓝）。
# 用 userSpaceOnUse 按每组的外框铺，光从左上来，所以每一圈都是左上亮、右下深。
GLOSS = {
    "blue": [(0, "#ffffff", 1), (.38, "#d6e5f6", 1), (.62, "#7fa8da", 1), (1, "#1d4787", 1)],
    "gold": [(0, "#fffaf0", 1), (.35, "#f1dca4", 1), (.7, "#c9a257", 1), (1, "#8a6a2c", 1)],
    "ice": [(0, "#ffffff", 1), (.6, "#eaf2fb", 1), (1, "#9fbde2", 1)],
}


def sparkle(x, y, s, col="#ffffff", op=.9):
    """四角星芒。"""
    return (f'<path d="M{f(x)} {f(y - s)} Q{f(x)} {f(y)} {f(x + s)} {f(y)} Q{f(x)} {f(y)} {f(x)} {f(y + s)} Q{f(x)} {f(y)} {f(x - s)} {f(y)} Q{f(x)} {f(y)} {f(x)} {f(y - s)}Z" '
            f'fill="{col}" opacity="{f(op)}"/>')


def ripple(key, cx, cy, r0, r1, dens=1.0, angle=-40):
    """一组星涟：釉面底、成波的同心环、朝光一侧的白色高光弧、金色放射线。"""
    a = math.radians(angle)
    dx, dy = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2)  # 渐变方向：左上 → 右下
    for name, stops in GLOSS.items():
        s = "".join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{op}"/>' for o, c, op in stops)
        defs.append(f'<linearGradient id="{key}-{name}" gradientUnits="userSpaceOnUse" '
                    f'x1="{f(cx - dx * r1 - r1 * .3)}" y1="{f(cy - dy * r1 - r1 * .3)}" x2="{f(cx + dx * r1 * .9)}" y2="{f(cy + dy * r1 * .9)}">{s}</linearGradient>')
    out = []
    # 釉面：一层会反光的蓝色圆，左上泛白，右下沉蓝
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{f(r1 * .78)}" fill="url(#glaze)"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{f(r1 * .78)}" fill="url(#glaze-shade)"/>')
    rings, hi = [], []
    r, k = r0, 0
    while r < r1:
        # 环距按正弦起伏，形成一道道疏密相间的波
        wave = .55 + .45 * math.sin(r / r1 * math.pi * 7 + R.uniform(-.3, .3))
        r += (2.2 + 5.5 * wave) / dens * R.uniform(.7, 1.3)
        k += 1
        t = r / r1
        g = R.choices(["blue", "gold", "ice"], [.55, .25, .2])[0]
        sw = R.choice([.25, .32, .4, .5, .65, .8]) * (1.6 if R.random() < .06 else 1)
        op = R.uniform(.35, .95) * (1.05 - .45 * t)
        jx, jy = R.uniform(-2.5, 2.5) * t, R.uniform(-2.5, 2.5) * t  # 手绘感：圆心轻轻偏一点
        dash = ""
        if R.random() < .28:
            c = 2 * math.pi * r
            seg = R.uniform(.35, .8) * c
            dash = f' stroke-dasharray="{f(seg)} {f(c - seg)}" stroke-dashoffset="{f(R.uniform(0, c))}"'
        rings.append(f'<circle cx="{f(cx + jx)}" cy="{f(cy + jy)}" r="{f(r)}" stroke="url(#{key}-{g})" stroke-width="{sw}" opacity="{f(min(op, 1))}"{dash}/>')
        # 朝光的一侧加一段白色高光弧，发一点光
        if R.random() < .34:
            a0 = math.radians(R.uniform(195, 235))
            a1 = a0 + math.radians(R.uniform(25, 70))
            x0, y0 = cx + jx + r * math.cos(a0), cy + jy + r * math.sin(a0)
            x1, y1 = cx + jx + r * math.cos(a1), cy + jy + r * math.sin(a1)
            hi.append(f'<path d="M{f(x0)} {f(y0)} A{f(r)} {f(r)} 0 0 1 {f(x1)} {f(y1)}" stroke="#ffffff" stroke-width="{f(sw * 1.6)}" opacity="{f(R.uniform(.55, .95))}"/>')
    out.append(f'<g fill="none">{"".join(rings)}</g>')
    out.append(f'<g fill="none" stroke-linecap="round" filter="url(#glow)">{"".join(hi)}</g>')
    return out


def burst(cx, cy, r0, r1, n, op):
    """金色放射细线，长短不一，像金箔太阳的光芒。"""
    gold, white = [], []
    for i in range(n):
        a = 2 * math.pi * i / n + R.uniform(-.015, .015)
        ra = r1 * (R.uniform(.55, 1) if i % 3 else R.uniform(1, 1.35))
        seg = f'M{f(cx + r0 * math.cos(a))} {f(cy + r0 * math.sin(a))}L{f(cx + ra * math.cos(a))} {f(cy + ra * math.sin(a))}'
        (white if i % 5 == 0 else gold).append(seg)
    return (f'<path d="{"".join(gold)}" stroke="#d6b066" stroke-width=".5" opacity="{op}" fill="none"/>'
            f'<path d="{"".join(white)}" stroke="#ffffff" stroke-width=".45" opacity="{op}" fill="none" filter="url(#glow)"/>')


def orbits(cx, cy, rx, ry, n, op):
    """交叉的细椭圆星轨：一半群青、一半白，带一点光。"""
    blue, white = [], []
    for k in range(n):
        a = 180 * k / n + R.uniform(-12, 12)
        ox, oy = R.uniform(-10, 10), R.uniform(-8, 8)
        el = (f'<ellipse cx="{cx + ox:.0f}" cy="{cy + oy:.0f}" rx="{rx * R.uniform(.6, 1.15):.0f}" ry="{ry * R.uniform(.45, 1.4):.0f}" '
              f'transform="rotate({a:.0f} {cx} {cy})"')
        if k % 2:
            blue.append(f'{el} stroke="#2c5a98" stroke-width=".42" opacity="{op * R.uniform(.7, 1.1):.2f}"/>')
        else:
            white.append(f'{el} stroke="#ffffff" stroke-width=".55" opacity="{R.uniform(.55, .85):.2f}"/>')
    return f'<g fill="none">{"".join(blue)}</g><g fill="none" filter="url(#glow)">{"".join(white)}</g>'


# 主星涟在右，次星涟在左下，小星涟在右下；正中留给内容
SYSTEMS = [("sa", 1525, 400, 30, 500, 1.5), ("sb", 150, 770, 22, 340, 1.6)]
night_traces = []
for key, cx, cy, r0, r1, dens in SYSTEMS:
    rings = ripple(key, cx, cy, r0, r1, dens)
    parts.extend(rings)
    night_traces.extend(rings[2:])
# 正中一组很淡的小涟漪，衬在签筒和标题后面
parts.append(f'<g opacity=".55">{"".join(ripple("sd", 820, 560, 14, 150, 1.2))}</g>')
ellipses = [orbits(1525, 400, 320, 84, 8, .5), orbits(150, 770, 200, 58, 6, .42)]
parts.extend(ellipses)
night_traces.extend(ellipses)
parts.append(burst(1525, 400, 34, 130, 110, .8))
parts.append(burst(150, 770, 24, 78, 72, .7))


# 右下角一块深蓝夜空：群青釉面圆盘，里面是细白涟漪、金色星图和一枚金箔太阳
def night(cx, cy, r):
    out = [f'<clipPath id="night-clip"><circle cx="{cx}" cy="{cy}" r="{r}"/></clipPath>']
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{f(r * 1.08)}" fill="url(#nightglow)"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#night)"/>')
    inner = []
    ox, oy = cx - r * .45, cy - r * .55
    rr = 8
    while rr < r * 1.4:
        rr += R.uniform(3, 9)
        inner.append(f'<circle cx="{f(ox)}" cy="{f(oy)}" r="{f(rr)}" stroke="{R.choice(["#ffffff", "#9fc1ea", "#e1c27c"])}" stroke-width="{R.choice([.25, .35, .5])}" opacity="{f(R.uniform(.15, .55))}"/>')
    stars = []
    for _ in range(120):
        a, d = R.uniform(0, 2 * math.pi), r * math.sqrt(R.random())
        x, y = cx + d * math.cos(a), cy + d * math.sin(a)
        stars.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(R.uniform(.5, 1.6))}" fill="{R.choice(["#ffffff", "#f1dca4", "#e1c27c"])}" opacity="{f(R.uniform(.5, 1))}"/>')
    for _ in range(12):
        a, d = R.uniform(0, 2 * math.pi), r * math.sqrt(R.random()) * .9
        stars.append(sparkle(cx + d * math.cos(a), cy + d * math.sin(a), R.uniform(3, 7), R.choice(["#ffffff", "#f1dca4"]), .95))
    chart = []
    for _ in range(3):
        a, d = R.uniform(0, 2 * math.pi), r * R.uniform(.25, .75)
        x, y = cx + d * math.cos(a), cy + d * math.sin(a)
        pts = [(x, y)]
        for _ in range(R.randint(3, 5)):
            x, y = x + R.uniform(-38, 38), y + R.uniform(-30, 30)
            pts.append((x, y))
        chart.append('<path d="M' + " L".join(f"{f(px)} {f(py)}" for px, py in pts) + '" stroke="#e1c27c" stroke-width=".55" opacity=".8"/>')
        chart += [sparkle(px, py, 2.8, "#f1dca4", 1) for px, py in pts]
    sx, sy = ox + r * .02, oy + r * .02
    sun = (f'<circle cx="{f(sx)}" cy="{f(sy)}" r="15" fill="url(#leafgold)"/>'
           + "".join(f'<path d="M{f(sx + 18 * math.cos(a))} {f(sy + 18 * math.sin(a))}L{f(sx + L * math.cos(a))} {f(sy + L * math.sin(a))}" stroke="#e8cf8f" stroke-width=".45" opacity=".85"/>'
                     for a, L in ((2 * math.pi * i / 64, R.uniform(30, 62)) for i in range(64))))
    out.append(f'<g clip-path="url(#night-clip)"><g fill="none">{"".join(inner)}</g><g fill="none">{"".join(chart)}</g>{sun}<g filter="url(#starglow)">{"".join(stars)}</g></g>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="#e1c27c" stroke-width=".8" opacity=".75"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{f(r - 4)}" fill="none" stroke="#ffffff" stroke-width=".5" opacity=".35"/>')
    return "".join(out)


parts.append(night(1645, 1045, 255))

# 两道贯穿画面的长弧，像星图的黄道
parts.append('<path d="M-80 640 Q 760 180 1700 420" fill="none" stroke="#d2ab5c" stroke-width=".7" opacity=".6"/>')
parts.append('<path d="M-80 660 Q 760 205 1700 440" fill="none" stroke="#ffffff" stroke-width=".55" opacity=".8" stroke-dasharray="2 7" filter="url(#glow)"/>')
parts.append('<path d="M-60 120 Q 520 380 1660 40" fill="none" stroke="#7fa8da" stroke-width=".45" opacity=".45"/>')


night_traces.extend(parts[-3:])

# ---------------------------------------------------------------- 3. 星体
def bead(cx, cy, r):
    """哑光旧金珠：低饱和铜金色、细颗粒、边缘暗下去融进底色、含蓄的高光。"""
    return (f'<circle cx="{cx}" cy="{cy}" r="{f(r * 2.2)}" fill="url(#halo)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{f(r * 1.05)}" fill="none" stroke="#3d4b63" stroke-width="{f(r * .16)}" opacity=".2" filter="url(#soft)"/>'
            f'<g filter="url(#bead)"><circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#metal)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#rim)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{f(r * .9)}" fill="none" stroke="#5f4d33" stroke-width="{f(r * .2)}" opacity=".22"/></g>'
            f'<ellipse cx="{f(cx - r * .34)}" cy="{f(cy - r * .38)}" rx="{f(r * .24)}" ry="{f(r * .15)}" transform="rotate(-32 {f(cx - r * .34)} {f(cy - r * .38)})" fill="#f8f1e0" opacity=".5" filter="url(#soft)"/>')


def lapis(cx, cy, r):
    """青金石色的行星：深蓝釉面、左上高光、细金环和几颗金星。"""
    stars = "".join(sparkle(cx + R.uniform(-.55, .55) * r, cy + R.uniform(-.55, .55) * r, r * R.uniform(.12, .22), "#e9cf8f", .85) for _ in range(3))
    return (f'<ellipse cx="{f(cx + r * .25)}" cy="{f(cy + r * .7)}" rx="{f(r * .9)}" ry="{f(r * .35)}" fill="#1d3561" opacity=".14" filter="url(#soft)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#lapis)"/>{stars}'
            f'<circle cx="{cx}" cy="{cy}" r="{f(r * .72)}" fill="none" stroke="#e1c27c" stroke-width=".4" opacity=".7"/>'
            f'<ellipse cx="{f(cx - r * .35)}" cy="{f(cy - r * .4)}" rx="{f(r * .32)}" ry="{f(r * .2)}" transform="rotate(-35 {f(cx - r * .35)} {f(cy - r * .4)})" fill="#ffffff" opacity=".55" filter="url(#soft)"/>')


def pearl(cx, cy, r):
    """珍珠色的月。"""
    return (f'<circle cx="{cx}" cy="{cy}" r="{f(r * 1.9)}" fill="url(#moonglow)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#pearl)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="#9fbde2" stroke-width=".5" opacity=".6"/>')


planets_start = len(parts)
for cx, cy, r in [(1525, 400, 30), (150, 770, 19), (95, 300, 11)]:
    parts.append(bead(cx, cy, r))
for cx, cy, r in [(58, 545, 15), (1578, 640, 11), (330, 955, 9), (1400, 60, 8)]:
    parts.append(lapis(cx, cy, r))
for cx, cy, r in [(1455, 225, 7), (40, 175, 6), (1330, 690, 6)]:
    parts.append(pearl(cx, cy, r))

night_planets = parts[planets_start:]

# ---------------------------------------------------------------- 4. 星空：小星点、金色泼点、星芒、小星座
def near_edge():
    """星点大多落在两侧和四角，正中稀一些。"""
    while True:
        x, y = R.uniform(0, W), R.uniform(0, H)
        mid = math.exp(-(((x - 800) / 330) ** 2) - (((y - 520) / 360) ** 2))
        if R.random() > mid * .85:
            return x, y


dots = []
for _ in range(700):
    x, y = near_edge()
    r = R.choice([.5, .7, .9, 1.1, 1.4, 1.9])
    col = R.choices(["#ffffff", "#d9b765", "#2c5a98", "#9fbde2"], [5, 3, 2, 2])[0]
    dots.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{r}" fill="{col}" opacity="{f(R.uniform(.35, .95))}"/>')
parts.append(f'<g>{"".join(dots)}</g>')
# 发光的亮星
glints = []
for _ in range(90):
    x, y = near_edge()
    glints.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(R.uniform(1.2, 2.4))}" fill="#ffffff" opacity="{f(R.uniform(.7, 1))}"/>')
parts.append(f'<g filter="url(#starglow)">{"".join(glints)}</g>')
# 金色泼点：不规则的小团，聚在星涟附近
splat = []
for key, cx, cy, r0, r1, _ in SYSTEMS:
    for _ in range(26):
        a, d = R.uniform(0, 2 * math.pi), r1 * R.uniform(.15, 1.05)
        splat.append(f'<circle cx="{f(cx + d * math.cos(a))}" cy="{f(cy + d * math.sin(a))}" r="{f(R.uniform(.8, 3.4))}" '
                     f'fill="{R.choice(["#c9a257", "#b8934a", "#d9b765", "#1f3f7a"])}" opacity="{f(R.uniform(.5, .95))}"/>')
parts.append(f'<g filter="url(#splat)">{"".join(splat)}</g>')
# 十字星芒
sp = []
for _ in range(34):
    x, y = near_edge()
    sp.append(sparkle(x, y, R.uniform(3, 9), R.choice(["#ffffff", "#ffffff", "#f1dca4"]), R.uniform(.7, 1)))
parts.append(f'<g filter="url(#starglow)">{"".join(sp)}</g>')
# 小星座：几颗金星用细线连起来
for pts in [[(1330, 120), (1372, 98), (1418, 132), (1460, 118), (1488, 160)],
            [(60, 640), (98, 612), (140, 650), (122, 700)],
            [(1395, 760), (1430, 735), (1470, 772), (1452, 812), (1410, 806)]]:
    d = "M" + " L".join(f"{x} {y}" for x, y in pts)
    parts.append(f'<path d="{d}" fill="none" stroke="#d6b066" stroke-width=".5" opacity=".7"/>')
    parts.append("".join(sparkle(x, y, 3.2, "#f1dca4", .95) for x, y in pts))

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="g0" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#f7f9fc"/><stop offset=".55" stop-color="#eaf1f8"/><stop offset="1" stop-color="#dce7f3"/></linearGradient>
<filter id="wc" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="110"/><feGaussianBlur stdDeviation="14"/></filter>
<radialGradient id="glaze" cx=".36" cy=".32" r=".7"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".35" stop-color="#eef4fb" stop-opacity=".62"/><stop offset=".75" stop-color="#bcd2ec" stop-opacity=".2"/><stop offset="1" stop-color="#bcd2ec" stop-opacity="0"/></radialGradient>
<radialGradient id="glaze-shade" cx=".72" cy=".74" r=".6"><stop offset="0" stop-color="#2c5aa0" stop-opacity=".42"/><stop offset=".6" stop-color="#3f6fb0" stop-opacity=".14"/><stop offset="1" stop-color="#3f6fb0" stop-opacity="0"/></radialGradient>
<radialGradient id="metal" cx=".38" cy=".34" r=".72"><stop offset="0" stop-color="#e8dcc0"/><stop offset=".28" stop-color="#cbb487"/><stop offset=".6" stop-color="#a68d61"/><stop offset=".86" stop-color="#7f6c4d" stop-opacity=".92"/><stop offset="1" stop-color="#6f604a" stop-opacity=".55"/></radialGradient>
<radialGradient id="rim" cx=".62" cy=".92" r=".5"><stop offset="0" stop-color="#e6d6b0" stop-opacity=".4"/><stop offset="1" stop-color="#e6d6b0" stop-opacity="0"/></radialGradient>
<radialGradient id="halo"><stop offset="0" stop-color="#ece3cc" stop-opacity=".2"/><stop offset=".45" stop-color="#ece3cc" stop-opacity=".05"/><stop offset="1" stop-color="#ece3cc" stop-opacity="0"/></radialGradient>
<radialGradient id="lapis" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#6f9fd8"/><stop offset=".35" stop-color="#2f62a8"/><stop offset=".75" stop-color="#173c78"/><stop offset="1" stop-color="#0f2a58"/></radialGradient>
<radialGradient id="pearl" cx=".38" cy=".34" r=".72"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#eef3fa"/><stop offset="1" stop-color="#c7d8ee"/></radialGradient>
<radialGradient id="night" cx=".3" cy=".28" r=".8"><stop offset="0" stop-color="#3b72bd"/><stop offset=".45" stop-color="#1f4f95"/><stop offset="1" stop-color="#0f2e66"/></radialGradient>
<radialGradient id="nightglow"><stop offset=".86" stop-color="#ffffff" stop-opacity=".5"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
<radialGradient id="leafgold" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="#f6e6b8"/><stop offset=".55" stop-color="#d6b066"/><stop offset="1" stop-color="#a98436"/></radialGradient>
<radialGradient id="moonglow"><stop offset="0" stop-color="#ffffff" stop-opacity=".7"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
<filter id="bead" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="8" result="n"/><feColorMatrix in="n" values="0 0 0 0 .33  0 0 0 0 .27  0 0 0 0 .18  0 0 0 1.6 -.75" result="sp"/><feComposite in="sp" in2="SourceAlpha" operator="in" result="spin"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="spin"/></feMerge><feGaussianBlur stdDeviation=".45"/></filter>
<filter id="glow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="starglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="splat" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="2" seed="12"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
{chr(10).join(defs)}
</defs>
<rect width="{W}" height="{H}" fill="url(#g0)"/>
{chr(10).join(parts)}
</svg>
'''
OUT.write_text(svg, encoding="utf-8")
print(f"{OUT}  {len(svg) // 1024} KB")

# 夜景叠层沿用原有圆环、椭圆星轨与黄道，底色由 CSS 独立控制。
# 弯曲的细星带集中在画幅外侧，保留正文后的暗部。
dust = []
for i in range(1150):
    t = R.random()
    x = 80 + 1370 * t
    y = 195 + 550 * math.sin(t * math.pi * 1.45 + .65)
    spread = 9 + 18 * math.sin(t * math.pi) ** 2
    x += R.gauss(0, spread)
    y += R.gauss(0, spread * (1 + .65 * math.sin(t * 22)))
    fill = R.choice(["#fff5d8", "#dcb36c", "#c0dfff"])
    dust.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(R.uniform(.35, 1.4))}" fill="{fill}" opacity="{f(R.uniform(.34, .9))}"/>')
material_defs = svg.split("<defs>", 1)[1].split("</defs>", 1)[0]
night_svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none">
<defs>
{material_defs}
</defs>
<g opacity=".83">
{chr(10).join(night_traces)}
</g>
{"".join(dust)}
{"".join(night_planets)}
</svg>
'''
night_path = OUT.with_name("night-orbits.svg")
night_path.write_text(night_svg, encoding="utf-8")
print(f"{night_path}  {len(night_svg) // 1024} KB")
