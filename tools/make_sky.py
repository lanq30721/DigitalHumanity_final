#!/usr/bin/env python3
"""生成全站底图 site/css/sky.svg：淡蓝水彩晕染 + 哑光旧金星体 + 细线同心轨道。

原创矢量图（固定随机种子，可复现），风格参考团队收集的蓝金星图类插画，但不使用任何参考图像素。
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


parts = []
# 1) 水彩晕染：几块不规则的蓝色色团，经湍流位移和模糊得到边缘
washes = [
    (1380, 120, 420, 260, "#2c5a98", .30), (1500, 900, 520, 300, "#1f4b8c", .34),
    (120, 980, 460, 240, "#3a6aa8", .26), (180, 90, 300, 180, "#6f98c7", .22),
    (900, 1040, 520, 160, "#5b88bf", .20), (1120, 520, 260, 200, "#a9c3df", .25),
]
for cx, cy, rx, ry, col, op in washes:
    parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{col}" opacity="{op}" filter="url(#wc)"/>')

# 2) 同心轨道：金线与蓝线交替，部分断开
def rings(cx, cy, r0, r1, step, gold=.55, blue=.35):
    out = []
    r = r0
    while r < r1:
        is_gold = R.random() < .45
        col = "#b8934a" if is_gold else "#3d6aa3"
        op = (gold if is_gold else blue) * R.uniform(.45, 1)
        sw = R.choice([.3, .4, .5, .65]) if is_gold else R.choice([.25, .32, .4])
        dash = ""
        if R.random() < .45:
            c = 2 * math.pi * r
            seg = R.uniform(.25, .7) * c
            dash = f' stroke-dasharray="{f(seg)} {f(c - seg)}" stroke-dashoffset="{f(R.uniform(0, c))}"'
        out.append(f'<circle cx="{cx}" cy="{cy}" r="{f(r)}" stroke="{col}" stroke-width="{sw}" opacity="{f(op)}"{dash}/>')
        r += step * R.uniform(.6, 1.5)
    return out

parts.append('<g fill="none">')
parts += rings(1525, 400, 26, 470, 11)
parts += rings(150, 770, 20, 330, 9, gold=.5)
parts += rings(820, 560, 14, 150, 8, gold=.45, blue=.25)
parts += rings(1555, 850, 18, 210, 10)
# 一道大弧，像星图的黄道
parts.append('<path d="M-80 640 Q 760 180 1700 420" stroke="#b8934a" stroke-width=".55" opacity=".45"/>')
parts.append('<path d="M-80 660 Q 760 205 1700 440" stroke="#b8934a" stroke-width=".35" opacity=".35" stroke-dasharray="2 7"/>')
# 交叉的细椭圆轨道，疏密不一，像夜空里的星轨（与站标同一母题）
for cx, cy, rx, ry, n, op in [(1525, 400, 300, 80, 7, .42), (150, 770, 190, 56, 6, .34)]:
    for k in range(n):
        a = 180 * k / n + R.uniform(-12, 12)
        ox, oy = R.uniform(-10, 10), R.uniform(-8, 8)
        parts.append(f'<ellipse cx="{cx + ox:.0f}" cy="{cy + oy:.0f}" rx="{rx * R.uniform(.6, 1.15):.0f}" ry="{ry * R.uniform(.45, 1.4):.0f}" '
                     f'transform="rotate({a:.0f} {cx} {cy})" stroke="#1f4b8c" stroke-width=".35" opacity="{op * R.uniform(.6, 1.1):.2f}"/>')
parts.append('</g>')

# 3) 光芒：围绕两颗金箔圆
def burst(cx, cy, r0, r1, n, op):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n + R.uniform(-.02, .02)
        ra = r1 * R.uniform(.7, 1)
        out.append(f'M{f(cx + r0 * math.cos(a))} {f(cy + r0 * math.sin(a))}L{f(cx + ra * math.cos(a))} {f(cy + ra * math.sin(a))}')
    return f'<path d="{"".join(out)}" stroke="#c39b4f" stroke-width=".4" opacity="{op}" fill="none"/>'

parts.append(burst(1525, 400, 34, 120, 90, .55))
parts.append(burst(150, 770, 22, 70, 60, .45))

# 4) 星体：哑光的旧金珠子——低饱和的铜金色，表面带细颗粒，边缘暗下去、柔柔地融进底色，
#    只留一点含蓄的高光。最小半径 11，比地图上的点位标记大，也带着轨道，不会被当成可点的标记
def orb(cx, cy, r):
    return (f'<circle cx="{cx}" cy="{cy}" r="{f(r * 2.2)}" fill="url(#halo)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{f(r * 1.05)}" fill="none" stroke="#3d4b63" stroke-width="{f(r * .16)}" opacity=".2" filter="url(#soft)"/>'
            f'<g filter="url(#bead)"><circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#metal)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#rim)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{f(r * .9)}" fill="none" stroke="#5f4d33" stroke-width="{f(r * .2)}" opacity=".22"/></g>'
            f'<ellipse cx="{f(cx - r * .34)}" cy="{f(cy - r * .38)}" rx="{f(r * .24)}" ry="{f(r * .15)}" transform="rotate(-32 {f(cx - r * .34)} {f(cy - r * .38)})" fill="#f8f1e0" opacity=".5" filter="url(#soft)"/>')


# 页面中间放标题、表单、签纸和表格，球都靠近左右两边，尽量不压到文字
for cx, cy, r in [(1525, 400, 30), (150, 770, 19), (1555, 850, 13), (95, 300, 11)]:
    parts.append(orb(cx, cy, r))
# 小的只留一圈细线
for cx, cy, r in [(90, 420, 6), (1390, 470, 9), (420, 520, 7), (700, 90, 5), (1560, 300, 6)]:
    col = "#b8934a" if cx == 90 else "#1f4b8c"
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{col}" stroke-width=".5" opacity=".5"/>')

# 5) 星点
dots = []
for _ in range(420):
    x, y = R.uniform(0, W), R.uniform(0, H)
    r = R.choice([.6, .8, 1, 1.3, 1.8])
    col = R.choices(["#c9a55c", "#ffffff", "#2c5a98"], [5, 3, 2])[0]
    dots.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{r}" fill="{col}" opacity="{f(R.uniform(.35, .9))}"/>')
parts += dots

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="g0" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#f7f9fc"/><stop offset=".55" stop-color="#eaf1f8"/><stop offset="1" stop-color="#dce7f3"/></linearGradient>
<filter id="wc" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".009" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="110"/><feGaussianBlur stdDeviation="14"/></filter>
<radialGradient id="metal" cx=".38" cy=".34" r=".72"><stop offset="0" stop-color="#e8dcc0"/><stop offset=".28" stop-color="#cbb487"/><stop offset=".6" stop-color="#a68d61"/><stop offset=".86" stop-color="#7f6c4d" stop-opacity=".92"/><stop offset="1" stop-color="#6f604a" stop-opacity=".55"/></radialGradient>
<radialGradient id="rim" cx=".62" cy=".92" r=".5"><stop offset="0" stop-color="#e6d6b0" stop-opacity=".4"/><stop offset="1" stop-color="#e6d6b0" stop-opacity="0"/></radialGradient>
<filter id="bead" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="8" result="n"/><feColorMatrix in="n" values="0 0 0 0 .33  0 0 0 0 .27  0 0 0 0 .18  0 0 0 1.6 -.75" result="sp"/><feComposite in="sp" in2="SourceAlpha" operator="in" result="spin"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="spin"/></feMerge><feGaussianBlur stdDeviation=".45"/></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
<radialGradient id="halo"><stop offset="0" stop-color="#ece3cc" stop-opacity=".2"/><stop offset=".45" stop-color="#ece3cc" stop-opacity=".05"/><stop offset="1" stop-color="#ece3cc" stop-opacity="0"/></radialGradient>
</defs>
<rect width="{W}" height="{H}" fill="url(#g0)"/>
{chr(10).join(parts)}
</svg>
'''
OUT.write_text(svg, encoding="utf-8")
print(f"{OUT}  {len(svg) // 1024} KB")
