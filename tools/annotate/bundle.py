#!/usr/bin/env python3
"""把主题标注工具和它要用的数据打包成一个独立的 HTML 文件，发给别的标注人。

对方不用装任何东西，也不用开本地服务器：双击用浏览器打开，填标注人，标完点「导出 JSON」，把 tags-名字.json 发回来，
再用 tools/merge_tags.py 合并。需要先用 tools/build_site.py 导出过 site/data/draw-pools.json。
    python3 tools/annotate/bundle.py                       # 写到 dist/主题标注.html
    python3 tools/annotate/bundle.py --out ~/Desktop/主题标注.html
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

FETCH = """const [pools, lib] = await Promise.all([
  fetch('../../site/data/draw-pools.json').then(r => r.json()),
  fetch('../../site/data/interpretations.json').then(r => r.json()),
]);"""
INLINE = """const pools = JSON.parse(document.getElementById('data-pools').textContent);
const lib = { themes: JSON.parse(document.getElementById('data-themes').textContent) };"""


def as_script(id_, obj) -> str:
    # 「</」写成「<\\/」，JSON 仍然合法，又不会提前结束 <script>
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'<script type="application/json" id="{id_}">{text}</script>\n'


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(ROOT), help="仓库根目录（含 tools/annotate 与 site/data）")
    ap.add_argument("--out", help="输出文件，默认 <仓库>/dist/主题标注.html")
    a = ap.parse_args()
    root = Path(a.root).expanduser().resolve()
    pools_path = root / "site/data/draw-pools.json"
    if not pools_path.exists():
        print(f"找不到 {pools_path}：先运行 python3 tools/build_site.py --src ..", file=sys.stderr)
        return 1
    html = (root / "tools/annotate/index.html").read_text(encoding="utf-8")
    if FETCH not in html:
        print("tools/annotate/index.html 的数据加载代码改过了，请同步更新 bundle.py", file=sys.stderr)
        return 1
    pools = json.loads(pools_path.read_text(encoding="utf-8"))
    themes = json.loads((root / "site/data/interpretations.json").read_text(encoding="utf-8"))["themes"]
    data = as_script("data-pools", pools) + as_script("data-themes", themes)
    html = html.replace(FETCH, INLINE)
    html = html.replace('<script type="module">', data + '<script type="module">', 1)
    html = html.replace("<title>主题标注</title>", "<title>主题标注（独立版）</title>", 1)
    out = Path(a.out).expanduser() if a.out else root / "dist/主题标注.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    n = sum(len(p["records"]) for p in pools["pools"].values())
    print(f"{out}  {out.stat().st_size // 1024} KB，{n} 条记录")
    return 0


if __name__ == "__main__":
    sys.exit(main())
