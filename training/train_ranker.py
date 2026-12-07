#!/usr/bin/env python3
"""模型二：短解排序器（逻辑回归，只用标准库）。

    python3 training/train_ranker.py            # 训练并导出 site/models/ranker.json
    python3 training/train_ranker.py --check    # 只评估当前 ranker.json，不改文件

读  site/data/draw-pools.json            抽取池（tools/build_site.py 生成）
    site/data/interpretations.json       项目短解库
    training/interpretation_training.jsonl  人工标注：某条记录 × 某栏目 × 某条短解 是否合适
写  site/models/ranker.json              权重（前端 site/js/ranker.js 读取）
    training/report_ranker.md            按记录分组交叉验证：排序器 vs 「只按栏目挑」基线

标注格式（一行一个 JSON）：
    {"record_id": "tainan-60jiazi-029", "orientation": null, "category": "求职",
     "item_id": "g-jianchi-qiuzhi", "label": 1, "annotator": "A", "source": "team"}
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from textnorm import char_ngrams, preprocess  # noqa: E402

FEATURES = ["cat", "tag", "bind", "sim", "conflict"]
DEFAULT = {"bias": -2.0, "w": {"cat": 2.0, "tag": 2.5, "bind": 3.0, "sim": 1.0, "conflict": -3.0}}
MIN_ROWS = 60


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def record_tags(rec: dict, orient: str | None) -> list[str]:
    if rec["system"] == "tarot":
        return rec["tags_rev"] if orient == "rev" else rec["tags_up"]
    return rec.get("tags") or []


def record_text(rec: dict) -> str:
    if rec["system"] == "tarot":
        return rec["name_zh"]
    return "".join((rec.get("lines") or []) + (rec.get("reading_src") or []))


def bag(s: str) -> dict[str, int]:
    out: dict[str, int] = defaultdict(int)
    for g in char_ngrams(preprocess(s), 2, 2):
        out[g] += 1
    return out


def cosine(a: dict, b: dict) -> float:
    na = sum(v * v for v in a.values())
    nb = sum(v * v for v in b.values())
    if not na or not nb:
        return 0.0
    return sum(v * b.get(k, 0) for k, v in a.items()) / math.sqrt(na * nb)


def features(rec: dict, orient, category: str, item: dict) -> dict[str, float]:
    general = category in ("其他", "通用")
    if general:
        cat = 1.0 if item["label"] == "通用" else 0.0
    else:
        cat = 1.0 if item["label"] == category else (0.5 if item["label"] == "通用" else 0.0)
    rt = set(record_tags(rec, orient))
    it = item.get("theme_tags") or []
    tag = sum(1 for t in it if t in rt) / len(it) if it else 0.0
    bind = 1.0 if item.get("record_id") == rec["id"] else 0.0
    sim = cosine(bag(record_text(rec)), bag(item["text_zh"] + item["basis"]))
    conflict = 1.0 if (rec.get("tone") or 0) < 0 and "顺遂" in it else 0.0
    return {"cat": cat, "tag": tag, "bind": bind, "sim": sim, "conflict": conflict}


def score(model: dict, f: dict) -> float:
    return model["bias"] + sum(model["w"][k] * f[k] for k in FEATURES)


def fit(rows: list[tuple[dict, int]], l2: float = 0.05, lr: float = 0.3, epochs: int = 3000) -> dict:
    w = {k: 0.0 for k in FEATURES}
    b = 0.0
    n = len(rows)
    for _ in range(epochs):
        gw = {k: 0.0 for k in FEATURES}
        gb = 0.0
        for f, y in rows:
            p = 1 / (1 + math.exp(-(b + sum(w[k] * f[k] for k in FEATURES))))
            for k in FEATURES:
                gw[k] += (p - y) * f[k]
            gb += p - y
        for k in FEATURES:
            w[k] -= lr * (gw[k] / n + l2 * w[k])
        b -= lr * gb / n
    return {"bias": round(b, 4), "w": {k: round(v, 4) for k, v in w.items()}}


def top1(model_or_key, groups: dict) -> float:
    """每个「记录×栏目」组里，排第一的候选是否被标为合适。"""
    hit = tot = 0
    for rows in groups.values():
        if not any(y for _, y, _ in rows):
            continue
        if isinstance(model_or_key, dict):
            best = max(rows, key=lambda r: score(model_or_key, r[0]))
        else:  # 基线：只看栏目匹配，平手时按短解库顺序
            best = max(rows, key=lambda r: (r[0]["cat"], -r[2]))
        hit += best[1]
        tot += 1
    return hit / tot if tot else float("nan")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="只评估现有权重")
    ap.add_argument("--force", action="store_true", help=f"标注少于 {MIN_ROWS} 行也导出权重")
    args = ap.parse_args()

    pools = load(ROOT / "site/data/draw-pools.json")["pools"]
    recs = {r["id"]: r for p in pools.values() for r in p["records"]}
    lib = load(ROOT / "site/data/interpretations.json")
    items = {it["id"]: it for it in lib["items"]}
    order = {it["id"]: i for i, it in enumerate(lib["items"])}

    labeled = []
    for ln, line in enumerate((ROOT / "training/interpretation_training.jsonl").read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        r = json.loads(line)
        if r["record_id"] not in recs or r["item_id"] not in items:
            print(f"跳过第 {ln} 行：找不到 {r['record_id']} 或 {r['item_id']}")
            continue
        f = features(recs[r["record_id"]], r.get("orientation"), r["category"], items[r["item_id"]])
        labeled.append((r, f, int(r["label"])))

    groups = defaultdict(list)
    for r, f, y in labeled:
        groups[(r["record_id"], r.get("orientation"), r["category"])].append((f, y, order[r["item_id"]]))

    model_path = ROOT / "site/models/ranker.json"
    current = load(model_path) if model_path.exists() else {**DEFAULT, "trained": False}
    lines = ["# 模型二 · 短解排序器评估", "",
             f"- 标注 {len(labeled)} 行，覆盖 {len({r['record_id'] for r, _, _ in labeled})} 条记录、"
             f"{len(groups)} 个「记录×栏目」组",
             f"- 特征：{', '.join(FEATURES)}（定义见 site/js/ranker.js）", ""]

    if args.check or len(labeled) < MIN_ROWS and not args.force:
        if not args.check:
            print(f"标注只有 {len(labeled)} 行（少于 {MIN_ROWS}），保留现有权重，只做评估。加 --force 可强制导出。")
        lines += ["| 方法 | top-1 合适率 |", "| --- | ---: |",
                  f"| 只按栏目挑 | {top1('cat', groups):.3f} |",
                  f"| 当前权重{'（训练所得）' if current.get('trained') else '（手设默认值）'} | {top1(current, groups):.3f} |"]
        if not model_path.exists():
            model_path.parent.mkdir(parents=True, exist_ok=True)
            model_path.write_text(json.dumps({**DEFAULT, "trained": False, "features": FEATURES},
                                             ensure_ascii=False, indent=1), encoding="utf-8")
    else:
        # 按记录分组的 k 折：同一条签/牌不会同时在训练和测试里
        rids = sorted({r["record_id"] for r, _, _ in labeled})
        random.Random(0).shuffle(rids)
        k = min(5, len(rids))
        fold = {rid: i % k for i, rid in enumerate(rids)}
        hits = []
        for i in range(k):
            tr = [(f, y) for r, f, y in labeled if fold[r["record_id"]] != i]
            m = fit(tr)
            te = {g: v for g, v in groups.items() if fold[g[0]] == i}
            hits.append((top1(m, te), top1("cat", te), len(te)))
        n = sum(h[2] for h in hits)
        cv_model = sum(h[0] * h[2] for h in hits) / n
        cv_base = sum(h[1] * h[2] for h in hits) / n
        model = fit([(f, y) for _, f, y in labeled])
        out = {**model, "trained": True, "features": FEATURES,
               "trained_on": {"rows": len(labeled), "groups": len(groups)},
               "cv_top1": round(cv_model, 3), "baseline_top1": round(cv_base, 3)}
        model_path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
        lines += [f"按记录分组 {k} 折交叉验证：", "", "| 方法 | top-1 合适率 |", "| --- | ---: |",
                  f"| 只按栏目挑 | {cv_base:.3f} |", f"| 排序器 | {cv_model:.3f} |", "",
                  "导出权重：`" + json.dumps(model, ensure_ascii=False) + "`"]
        print(f"已导出 {model_path.relative_to(ROOT)}：{model}")
    (ROOT / "training/report_ranker.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[-4:]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
