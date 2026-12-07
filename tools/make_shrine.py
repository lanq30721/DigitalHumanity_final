#!/usr/bin/env python3
"""生成探索页「日本」板块的背景画 site/css/shrine.jpg：林荫里的朱红鸟居、铜绿屋顶的社殿、石阶与斑驳日光。

原创矢量画（固定随机种子，可复现），先写出 SVG，再用浏览器栅格化成 JPG（SVG 滤镜在各浏览器里渲染不一致，
而且运行时开销大）。不使用任何参考图的像素。
    python3 tools/make_shrine.py            # 需要 Node 与 Playwright；没有时只写出 SVG
    python3 tools/make_shrine.py --svg-only
"""
import argparse
import math
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site/css/shrine.jpg"
W, H = 1920, 1080
R = random.Random(20261205)


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def pick(seq):
    return seq[R.randrange(len(seq))]


P = []  # 图层按顺序追加

# ---------------------------------------------------------------- 1. 天光与远林
P.append(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
P.append('<ellipse cx="1080" cy="120" rx="760" ry="420" fill="url(#glow)"/>')

FAR = ["#a9c09a", "#b9cda6", "#98b48c", "#c5d6b0", "#8eab88"]
g = []
for _ in range(260):
    x = R.uniform(-80, W + 80)
    y = R.uniform(-60, 560) * (1 - .35 * math.exp(-((x - 990) / 380) ** 2))  # 正中留出一片亮天
    r = R.uniform(34, 96)
    g.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{pick(FAR)}" opacity="{f(R.uniform(.55, .95))}"/>')
P.append(f'<g filter="url(#far)">{"".join(g)}</g>')

# 远处的杉树干
for x, w0, top in [(250, 34, 120), (400, 26, 200), (560, 20, 260), (1380, 22, 250), (1560, 30, 160), (1700, 38, 90)]:
    P.append(f'<path d="M{x - w0 / 2} {H * .7} L{x - w0 * .32} {top} L{x + w0 * .32} {top} L{x + w0 / 2} {H * .7}Z" '
             f'fill="#6d6150" opacity=".55" filter="url(#paint)"/>')
    P.append(f'<path d="M{x - w0 * .1} {H * .7} L{x - w0 * .05} {top + 20}" stroke="#a89a80" stroke-width="{w0 * .18:.1f}" opacity=".35"/>')

# ---------------------------------------------------------------- 2. 中景树冠
MID = ["#5f8a55", "#6f9a5c", "#55804f", "#7aa262", "#4e7848", "#88ab66"]
g = []
for _ in range(300):
    side = R.random()
    if side < .4:
        x, y = R.uniform(-60, 620), R.uniform(-40, 640)
    elif side < .8:
        x, y = R.uniform(1300, W + 60), R.uniform(-40, 640)
    else:
        x, y = R.uniform(500, 1420), R.uniform(-60, 200)
    r = R.uniform(26, 70)
    g.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{pick(MID)}" opacity="{f(R.uniform(.7, 1))}"/>')
P.append(f'<g filter="url(#leafy)">{"".join(g)}</g>')
# 树冠受光面
g = []
for _ in range(170):
    x = R.choice([R.uniform(-40, 640), R.uniform(1280, W + 40), R.uniform(520, 1400)])
    y = R.uniform(-40, 520) if x < 640 or x > 1280 else R.uniform(-40, 170)
    g.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(R.uniform(12, 34))}" fill="{pick(["#a9c56f", "#bcd27e", "#cfe08f", "#98b863"])}" opacity="{f(R.uniform(.45, .85))}"/>')
P.append(f'<g filter="url(#leafy2)">{"".join(g)}</g>')

# ---------------------------------------------------------------- 3. 社殿
shrine = []
# 台基
shrine.append('<path d="M560 700 H1360 L1390 742 H530 Z" fill="#cfc9b6"/><path d="M530 742 H1390 V758 H530Z" fill="#9d978a"/>')
# 墙与柱
shrine.append('<rect x="640" y="510" width="640" height="190" fill="#cdbb9c"/>')
for x in [640, 760, 880, 1040, 1160, 1262]:
    shrine.append(f'<rect x="{x}" y="510" width="18" height="190" fill="#a48c6c"/>')
shrine.append('<rect x="640" y="540" width="640" height="14" fill="#8c7458"/>')
# 格子门
shrine.append('<rect x="898" y="566" width="142" height="134" fill="#e3d7bf"/>'
              '<rect x="778" y="580" width="102" height="120" fill="#dccfb5"/><rect x="1058" y="580" width="102" height="120" fill="#dccfb5"/>')
grid = []
for x0, x1, y0 in [(898, 1040, 566), (778, 880, 580), (1058, 1160, 580)]:
    for x in range(x0 + 14, x1, 14):
        grid.append(f'M{x} {y0}V700')
    for y in range(y0 + 16, 700, 16):
        grid.append(f'M{x0} {y}H{x1}')
shrine.append(f'<path d="{"".join(grid)}" stroke="#8a745c" stroke-width="1.1" opacity=".5"/>')
# 正面台阶
for i, y in enumerate(range(700, 742, 8)):
    shrine.append(f'<rect x="{900 - i * 6}" y="{y}" width="{120 + i * 12}" height="8" fill="{"#e0d9c6" if i % 2 else "#bdb6a3"}"/>')
# 屋顶：先整片铜绿，再加受光带与檐口
shrine.append('<path d="M492 488 Q960 552 1428 488 L1330 430 Q1180 360 1150 300 H770 Q740 360 590 430 Z" fill="#7fa89a"/>')
# 侧坡：左侧背光、右侧受光
shrine.append('<path d="M492 488 L590 430 Q740 360 770 300 L806 470 Q640 476 492 488 Z" fill="#4f7569" opacity=".38"/>'
              '<path d="M1428 488 L1330 430 Q1180 360 1150 300 L1114 470 Q1280 476 1428 488 Z" fill="#d9ebe2" opacity=".3"/>')
shrine.append('<path d="M492 488 Q960 552 1428 488 L1422 503 Q960 568 498 503 Z" fill="#e7e1cf"/>'
              '<path d="M498 503 Q960 568 1422 503 L1418 512 Q960 578 502 512 Z" fill="#8c7458" opacity=".7"/>')
shrine.append('<path d="M770 300 H1150 L1160 290 H760 Z" fill="#4f6f66"/>')
# 千鸟破风
shrine.append('<path d="M800 470 L960 330 L1120 470 Q960 452 800 470 Z" fill="#6e978a"/>'
              '<path d="M790 474 L960 322 L1130 474" fill="none" stroke="#e9e3d2" stroke-width="7" stroke-linejoin="round"/>'
              '<path d="M842 458 L960 356 L1078 458Z" fill="#cdbb9c"/>'
              '<path d="M880 446 H1040 M905 426 H1015 M930 404 H990" stroke="#8c7458" stroke-width="4"/>'
              '<path d="M944 336 h32 l-6 22 h-20 Z" fill="#c6a45c"/>')
# 屋面瓦垄
ridges = []
for k in range(26):
    t = k / 25
    xa = 600 + t * 720
    ridges.append(f'M{f(770 + t * 380)} 302 Q{f(xa - 10)} 420 {f(504 + t * 912)} {f(488 + 62 * math.sin(math.pi * t))}')
shrine.append(f'<path d="{"".join(ridges)}" stroke="#5f877b" stroke-width="2.2" fill="none" opacity=".5"/>')
# 注连绳与纸垂
shrine.append('<path d="M700 584 Q960 636 1220 584" fill="none" stroke="#d9c58e" stroke-width="15" stroke-linecap="round"/>'
              '<path d="M700 584 Q960 636 1220 584" fill="none" stroke="#a88f55" stroke-width="15" stroke-dasharray="4 9" opacity=".7"/>')
for x, y in [(790, 602), (900, 620), (1020, 620), (1130, 602)]:
    shrine.append(f'<path d="M{x} {y} l7 12 l-9 6 l9 12 l-9 6 l8 14" fill="none" stroke="#fbfaf4" stroke-width="5" stroke-linejoin="bevel"/>')
P.append(f'<g filter="url(#paint)">{"".join(shrine)}</g>')

# 狐狸石像（稻荷），红色围兜
def fox(cx, base, flip=1):
    s = flip
    body = (f'M{cx - 20 * s} {base} C{cx - 30 * s} {base - 40} {cx - 26 * s} {base - 78} {cx - 10 * s} {base - 96} '
            f'L{cx - 16 * s} {base - 128} L{cx - 2 * s} {base - 110} L{cx + 8 * s} {base - 112} L{cx + 12 * s} {base - 132} '
            f'L{cx + 18 * s} {base - 104} C{cx + 30 * s} {base - 92} {cx + 22 * s} {base - 70} {cx + 18 * s} {base - 52} '
            f'C{cx + 26 * s} {base - 30} {cx + 26 * s} {base - 10} {cx + 22 * s} {base} Z')
    tail = f'M{cx + 18 * s} {base - 10} C{cx + 60 * s} {base - 20} {cx + 64 * s} {base - 80} {cx + 40 * s} {base - 112} C{cx + 46 * s} {base - 70} {cx + 40 * s} {base - 40} {cx + 16 * s} {base - 36} Z'
    bib = f'M{cx - 14 * s} {base - 86} Q{cx + 4 * s} {base - 58} {cx + 20 * s} {base - 86} L{cx + 16 * s} {base - 92} Q{cx + 2 * s} {base - 80} {cx - 10 * s} {base - 92} Z'
    ped = (f'<rect x="{cx - 44}" y="{base}" width="88" height="30" fill="#bfbcae"/><rect x="{cx - 54}" y="{base + 30}" width="108" height="34" fill="#a9a698"/>'
           f'<rect x="{cx - 64}" y="{base + 64}" width="128" height="40" fill="#97948a"/>')
    return (f'<g filter="url(#paint)">{ped}<path d="{tail}" fill="#cfccc0"/><path d="{body}" fill="#dedbd0"/>'
            f'<path d="{body}" fill="#8f8c80" opacity=".25" transform="translate({4 * s} 0)"/><path d="{bib}" fill="#c8432b"/></g>')


P.append(fox(450, 640, 1))
P.append(fox(1470, 640, -1))

# ---------------------------------------------------------------- 4. 参道石阶
P.append(f'<path d="M0 742 H{W} V{H} H0Z" fill="#b8b4a3"/>')
y, step = 760, 30
k = 0
while y < H:
    P.append(f'<rect x="-10" y="{y}" width="{W + 20}" height="{step * .62:.0f}" fill="#d8d4c3"/>'
             f'<rect x="-10" y="{y + step * .62:.0f}" width="{W + 20}" height="{step * .38:.0f}" fill="#8f8b7d"/>')
    # 石缝
    xs = 0
    seams = []
    while xs < W:
        xs += R.uniform(160, 340)
        seams.append(f'M{f(xs)} {y}v{step * .62:.0f}')
    P.append(f'<path d="{"".join(seams)}" stroke="#a29e8f" stroke-width="2"/>')
    y += step
    step *= 1.28
    k += 1
# 两侧苔藓与灌木
g = []
for _ in range(120):
    x = R.choice([R.uniform(-60, 360), R.uniform(1560, W + 60)])
    yy = R.uniform(640, H + 40)
    g.append(f'<circle cx="{f(x)}" cy="{f(yy)}" r="{f(R.uniform(22, 64))}" fill="{pick(["#3f6b45", "#4f7c4c", "#5f8b52", "#35603d"])}"/>')
P.append(f'<g filter="url(#leafy)">{"".join(g)}</g>')

# ---------------------------------------------------------------- 5. 树影与日斑
g = []
for _ in range(90):
    x, yy = R.uniform(-50, W + 50), R.uniform(700, H + 30)
    g.append(f'<ellipse cx="{f(x)}" cy="{f(yy)}" rx="{f(R.uniform(40, 150))}" ry="{f(R.uniform(10, 34))}" fill="#4d5246"/>')
P.append(f'<g filter="url(#dapple)" opacity=".42">{"".join(g)}</g>')
g = []
for _ in range(70):
    x, yy = R.uniform(-50, W + 50), R.uniform(300, H + 30)
    g.append(f'<ellipse cx="{f(x)}" cy="{f(yy)}" rx="{f(R.uniform(12, 60))}" ry="{f(R.uniform(5, 18))}" fill="#fff6d8"/>')
P.append(f'<g filter="url(#dapple)" opacity=".5">{"".join(g)}</g>')

# ---------------------------------------------------------------- 6. 近景树冠（压住画面上缘与两角）
NEAR = ["#2f5a3c", "#3b6a45", "#25503a", "#456f45"]
g = []
for _ in range(200):
    t = R.random()
    if t < .55:
        x, yy = R.uniform(-80, W + 80), R.uniform(-80, 70)
    elif t < .78:
        x, yy = R.uniform(-80, 220), R.uniform(-60, 520)
    else:
        x, yy = R.uniform(1700, W + 80), R.uniform(-60, 520)
    g.append(f'<circle cx="{f(x)}" cy="{f(yy)}" r="{f(R.uniform(26, 74))}" fill="{pick(NEAR)}"/>')
P.append(f'<g filter="url(#leafy)">{"".join(g)}</g>')
g = []
for _ in range(110):
    x, yy = R.uniform(-60, W + 60), R.uniform(-30, 120)
    if R.random() < .35:
        x, yy = R.choice([R.uniform(-40, 220), R.uniform(1700, W + 40)]), R.uniform(0, 480)
    g.append(f'<circle cx="{f(x)}" cy="{f(yy)}" r="{f(R.uniform(8, 24))}" fill="{pick(["#8db35e", "#a6c86c", "#c3da82"])}" opacity="{f(R.uniform(.5, .9))}"/>')
P.append(f'<g filter="url(#leafy2)">{"".join(g)}</g>')

# ---------------------------------------------------------------- 7. 朱红鸟居（明神鸟居），框住整幅画
VERM, LIT, SHADE, BLACK = "#d1442b", "#e86a45", "#9f2f1d", "#2b2421"
tor = []
for cx, tilt in [(104, 1), (W - 104, -1)]:
    top_w, bot_w = 92, 112
    xl0, xr0 = cx - top_w / 2 + 8 * tilt, cx + top_w / 2 + 8 * tilt
    xl1, xr1 = cx - bot_w / 2, cx + bot_w / 2
    tor.append(f'<path d="M{xl0} 150 L{xr0} 150 L{xr1} {H} L{xl1} {H}Z" fill="{VERM}"/>')
    tor.append(f'<path d="M{xl0} 150 L{xl0 + 26} 150 L{xl1 + 30} {H} L{xl1} {H}Z" fill="{LIT}" opacity=".8"/>')
    tor.append(f'<path d="M{xr0 - 24} 150 L{xr0} 150 L{xr1} {H} L{xr1 - 28} {H}Z" fill="{SHADE}" opacity=".85"/>')
    tor.append(f'<path d="M{xl1 - 8} {H - 96} H{xr1 + 8} V{H} H{xl1 - 8}Z" fill="{BLACK}"/>'
               f'<path d="M{xl1 - 8} {H - 96} H{xr1 + 8} V{H - 88} H{xl1 - 8}Z" fill="#4a403a"/>')
# 贯（下横梁）
tor.append(f'<path d="M30 262 H{W - 30} V308 H30Z" fill="{VERM}"/><path d="M30 296 H{W - 30} V308 H30Z" fill="{SHADE}"/>'
           f'<path d="M30 262 H{W - 30} V268 H30Z" fill="{LIT}" opacity=".7"/>')
# 额束与匾（空白，不写字）
tor.append(f'<path d="M932 165 H988 V262 H932Z" fill="{VERM}"/><path d="M976 165 H988 V262 H976Z" fill="{SHADE}"/>'
           f'<rect x="914" y="178" width="92" height="74" rx="4" fill="{BLACK}"/><rect x="922" y="186" width="76" height="58" rx="2" fill="none" stroke="#c6a45c" stroke-width="3"/>')
# 岛木（红）与笠木（黑），两端上翘
tor.append(f'<path d="M-40 128 Q960 154 {W + 40} 128 L{W + 40} 172 Q960 194 -40 172 Z" fill="{VERM}"/>'
           f'<path d="M-40 160 Q960 184 {W + 40} 160 L{W + 40} 172 Q960 194 -40 172 Z" fill="{SHADE}"/>')
tor.append(f'<path d="M-60 52 Q960 112 {W + 60} 52 L{W + 60} 98 Q960 150 -60 98 Z" fill="{BLACK}"/>'
           f'<path d="M-60 52 Q960 112 {W + 60} 52 L{W + 60} 62 Q960 120 -60 62 Z" fill="#5a4c44"/>'
           f'<path d="M-60 98 Q960 150 {W + 60} 98 L{W + 60} 128 Q960 166 -60 128 Z" fill="{VERM}"/>')
P.append(f'<g filter="url(#paint)">{"".join(tor)}</g>')
# 鸟居上的叶影
g = []
for _ in range(80):
    x = R.choice([R.uniform(40, 180), R.uniform(W - 180, W - 40), R.uniform(-20, W + 20)])
    yy = R.uniform(60, H) if x < 190 or x > W - 190 else R.uniform(50, 310)
    g.append(f'<ellipse cx="{f(x)}" cy="{f(yy)}" rx="{f(R.uniform(10, 40))}" ry="{f(R.uniform(6, 22))}" fill="#5a1a10"/>')
P.append(f'<g filter="url(#dapple)" opacity=".38" clip-path="url(#torii-clip)">{"".join(g)}</g>')

# ---------------------------------------------------------------- 8. 光束、飘落的光点、纸纹
P.append(f'<g style="mix-blend-mode:screen" opacity=".55" filter="url(#ray)">'
         f'<path d="M1240 -40 L1400 -40 L880 {H} L620 {H}Z" fill="url(#rayg)"/>'
         f'<path d="M1480 -40 L1560 -40 L1180 {H} L1040 {H}Z" fill="url(#rayg)" opacity=".7"/>'
         f'<path d="M900 -40 L960 -40 L440 {H} L340 {H}Z" fill="url(#rayg)" opacity=".5"/></g>')
g = []
for _ in range(90):
    x, yy = R.uniform(0, W), R.uniform(80, H * .85)
    g.append(f'<circle cx="{f(x)}" cy="{f(yy)}" r="{f(R.choice([1.2, 1.6, 2.2, 3]))}" fill="#fffdf2" opacity="{f(R.uniform(.45, .95))}"/>')
P.append(f'<g>{"".join(g)}</g>')
P.append(f'<rect width="{W}" height="{H}" fill="#fffaf0" opacity=".06"/>')
P.append(f'<rect width="{W}" height="{H}" filter="url(#grain)" opacity=".22"/>')

tor_clip = (f'<clipPath id="torii-clip"><path d="M-60 52 Q960 112 {W + 60} 52 L{W + 60} 310 H-60Z"/>'
            f'<rect x="34" y="140" width="150" height="{H}"/><rect x="{W - 184}" y="140" width="150" height="{H}"/></clipPath>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f3e2"/><stop offset=".45" stop-color="#dfe8d2"/><stop offset=".7" stop-color="#c9d3bf"/><stop offset="1" stop-color="#b9b8a8"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#fffbea"/><stop offset=".6" stop-color="#fff6dc" stop-opacity=".5"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/></radialGradient>
<linearGradient id="rayg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe8" stop-opacity=".9"/><stop offset="1" stop-color="#fffbe8" stop-opacity="0"/></linearGradient>
<filter id="far" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="3" seed="2"/><feDisplacementMap in="SourceGraphic" scale="30"/><feGaussianBlur stdDeviation="4"/></filter>
<filter id="leafy" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="34"/><feGaussianBlur stdDeviation=".7"/></filter>
<filter id="leafy2" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="2" seed="11"/><feDisplacementMap in="SourceGraphic" scale="22"/><feGaussianBlur stdDeviation=".8"/></filter>
<filter id="paint" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".02" numOctaves="2" seed="5"/><feDisplacementMap in="SourceGraphic" scale="7"/><feGaussianBlur stdDeviation=".5"/></filter>
<filter id="dapple" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="9"/><feDisplacementMap in="SourceGraphic" scale="26"/><feGaussianBlur stdDeviation="5"/></filter>
<filter id="ray"><feGaussianBlur stdDeviation="22"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .4  0 0 0 0 .3  0 0 0 1.4 -.55"/></filter>
{tor_clip}
</defs>
{chr(10).join(P)}
</svg>
'''


def rasterize(svg_path: Path, out: Path) -> bool:
    node = shutil.which("node")
    if not node:
        return False
    js = f"""
const {{ chromium }} = require('playwright');
(async () => {{
  const b = await chromium.launch();
  const p = await b.newPage({{ viewport: {{ width: {W}, height: {H} }}, deviceScaleFactor: 1.25 }});
  await p.goto('file://{svg_path.as_posix()}');
  await p.screenshot({{ path: '{out.with_suffix(".png").as_posix()}' }});
  await b.close();
}})();"""
    r = subprocess.run([node, "-e", js], capture_output=True, text=True)
    if r.returncode:
        print(r.stderr, file=sys.stderr)
        return False
    return True


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--svg-only", action="store_true")
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    out = Path(a.out)
    tmp = Path(tempfile.mkdtemp())
    svg_path = tmp / "shrine.svg"
    svg_path.write_text(svg, encoding="utf-8")
    if a.svg_only:
        dst = out.with_suffix(".svg")
        shutil.copyfile(svg_path, dst)
        print(f"{dst}  {len(svg) // 1024} KB")
        return 0
    png = tmp / "shrine.png"
    if not rasterize(svg_path, png):
        dst = out.with_suffix(".svg")
        shutil.copyfile(svg_path, dst)
        print(f"没有可用的 Node + Playwright，只写出了 {dst}", file=sys.stderr)
        return 1
    from PIL import Image
    Image.open(png).convert("RGB").save(out, "JPEG", quality=80, optimize=True, progressive=True)
    print(f"{out}  {out.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
