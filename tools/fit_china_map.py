#!/usr/bin/env python3
"""把中国板块的点位换算到标准地图上的位置，写回 site/data/sites.json 的 cn[].x / cn[].y。

底图 site/assets/map/china-gs2016-2923.jpg 是自然资源部标准地图（审图号 GS(2016)2923号，2000 × 1414 像素），
只缩放、不改内容。底图投影按 Albers 等积圆锥（标准纬线 27°N/45°N，中央经线 105°E）处理，
再用图上 18 个城市符号的像素位置做最小二乘仿射拟合（均方根误差约 2.4 像素）。
    python3 tools/fit_china_map.py
"""
import json
import math
import re
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SITES = ROOT / "site/data/sites.json"
IMG_W, IMG_H = 2000, 1414

# 城市：纬度、经度、图上符号中心的像素位置（在 2000 × 1414 的底图上读取）
CONTROL = {
    "北京": (39.9042, 116.4074, 1222, 601), "上海": (31.2304, 121.4737, 1382.5, 878.75),
    "乌鲁木齐": (43.8256, 87.6168, 538.75, 416.75), "拉萨": (29.652, 91.1721, 536.25, 898.75),
    "哈尔滨": (45.8038, 126.535, 1440.75, 374), "昆明": (25.0389, 102.7183, 852.25, 1103.5),
    "海口": (20.033, 110.333, 1078, 1270), "台北": (25.033, 121.5654, 1409, 1082),
    "广州": (23.1291, 113.2644, 1167, 1165.6), "香港": (22.3193, 114.1694, 1196.5, 1192),
    "成都": (30.5728, 104.0668, 898.75, 912.5), "喀什": (39.4704, 75.9898, 228.25, 477),
    "漠河": (52.9725, 122.5385, 1319, 160.75), "三亚": (18.2528, 109.5119, 1051.5, 1325),
    "高雄": (22.6273, 120.3014, 1382, 1165.75), "安阳": (36.0976, 114.3925, 1179.25, 732),
    "郑州": (34.7466, 113.6253, 1163, 778.75), "邯郸": (36.6256, 114.5391, 1180.5, 715),
}


def albers(lat, lon, p1=27.0, p2=45.0, l0=105.0):
    r = math.radians
    n = (math.sin(r(p1)) + math.sin(r(p2))) / 2
    c = math.cos(r(p1)) ** 2 + 2 * n * math.sin(r(p1))
    rho = math.sqrt(c - 2 * n * math.sin(r(lat))) / n
    rho0 = math.sqrt(c) / n
    th = n * r(lon - l0)
    return rho * math.sin(th), rho0 - rho * math.cos(th)


def fit():
    a = np.array([[*albers(la, lo), 1] for la, lo, _, _ in CONTROL.values()])
    bx = np.array([x for *_, x, _ in CONTROL.values()])
    by = np.array([y for *_, y in CONTROL.values()])
    cx = np.linalg.lstsq(a, bx, rcond=None)[0]
    cy = np.linalg.lstsq(a, by, rcond=None)[0]
    rms = math.sqrt(np.mean((a @ cx - bx) ** 2 + (a @ cy - by) ** 2))
    return cx, cy, rms


def main():
    cx, cy, rms = fit()
    text = SITES.read_text(encoding="utf-8")
    for s in json.loads(text)["cn"]:
        v = np.array([*albers(s["lat"], s["lon"]), 1])
        x, y = round(float(v @ cx) / IMG_W, 4), round(float(v @ cy) / IMG_H, 4)
        # 只改这一行的 x、y，保留文件原有的排版
        text = re.sub(rf'(\{{"id": "{s["id"]}",[^\n]*?"x": )[-\d.]+(, "y": )[-\d.]+', rf"\g<1>{x}\g<2>{y}", text, count=1)
        print(f'{s["name"]}: x={x}, y={y}')
    json.loads(text)
    SITES.write_text(text, encoding="utf-8")
    print(f"拟合均方根误差 {rms:.1f} 像素；已写回 {SITES.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
