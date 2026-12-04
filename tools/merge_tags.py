#!/usr/bin/env python3
"""合并主题标注，计算标注一致性，并评估规则预标注。

    python3 tools/merge_tags.py tags-A.json                       # 一人标注
    python3 tools/merge_tags.py tags-A.json tags-B.json           # 两人独立标注
    python3 tools/merge_tags.py tags-A.json tags-B.json --adjudication training/tag_adjudication.json

输入是 tools/annotate/ 导出的 JSON。输出：
    site/data/theme_tags.json      重新运行 tools/build_site.py 后进入网站
    training/report_tags.md        一致性（逐主题 Cohen's κ）、分歧清单、规则预标注的准确率与召回率
    training/tag_adjudication.json 只在有分歧时生成：把每条分歧改成最终答案后，带 --adjudication 再跑一次

两人分歧未裁定时，先取交集（两人都选的主题），在报告里列为待裁定。
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from build_site import SENSO_TONE, TAROT_TAGS, THEMES, suggest_tags  # noqa: E402

ORDER = list(THEMES)


def load(p: Path) -> dict:
    return json.loads(p.read_text(encoding="utf-8"))


def rule_labels() -> dict[str, list[str]]:
    """按 build_site.py 的规则重新算一遍预标注（不受已确认标签影响）。"""
    pools = load(ROOT / "site/data/draw-pools.json")["pools"]
    out = {}
    for r in pools["cn"]["records"]:
        out[r["id"]] = suggest_tags("".join(r["reading_src"]), "".join(r["lines"]))
    for r in pools["jp"]["records"]:
        tags = suggest_tags("", "".join(r["lines"]))
        if SENSO_TONE.get(r["rank_key"], 0) < 0 and "谨慎" not in tags:
            tags = ["谨慎"] + tags[:2]
        out[r["id"]] = tags
    for r in pools["tarot"]["records"]:
        up, rev = TAROT_TAGS.get(r["card_id"], ([], []))
        out[f"{r['id']}@up"], out[f"{r['id']}@rev"] = up, rev
    return out


def kappa(a: list[bool], b: list[bool]) -> float | None:
    n = len(a)
    if not n:
        return None
    po = sum(x == y for x, y in zip(a, b)) / n
    pa, pb = sum(a) / n, sum(b) / n
    pe = pa * pb + (1 - pa) * (1 - pb)
    return None if pe == 1 else (po - pe) / (1 - pe)


def jaccard(x: set, y: set) -> float:
    return 1.0 if not x and not y else len(x & y) / len(x | y)


def prf(pred: dict, gold: dict) -> tuple[float, float, float]:
    tp = fp = fn = 0
    for k, g in gold.items():
        p = set(pred.get(k, []))
        g = set(g)
        tp += len(p & g); fp += len(p - g); fn += len(g - p)
    P = tp / (tp + fp) if tp + fp else 0.0
    R = tp / (tp + fn) if tp + fn else 0.0
    return P, R, (2 * P * R / (P + R) if P + R else 0.0)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+", type=Path, help="标注工具导出的 JSON（1 或 2 个）")
    ap.add_argument("--adjudication", type=Path, help="裁定后的分歧文件")
    ap.add_argument("--out", type=Path, default=ROOT / "site/data/theme_tags.json")
    args = ap.parse_args()
    if len(args.files) > 2:
        ap.error("一次最多合并两个人的标注")

    anns = [load(p) for p in args.files]
    names = [a.get("annotator") or p.stem for a, p in zip(anns, args.files)]
    tags = [{k: v for k, v in a["tags"].items()} for a in anns]
    for name, t in zip(names, tags):
        bad = {x for v in t.values() for x in v if x not in THEMES}
        if bad:
            print(f"{name} 的标注里有词表外的主题：{bad}", file=sys.stderr)
            return 1

    lines = ["# 主题标注报告", "", f"标注人：{'、'.join(names)}", ""]
    final: dict[str, list[str]] = {}
    pending: dict[str, dict] = {}

    if len(tags) == 1:
        final = dict(tags[0])
        lines += [f"一人标注 {len(final)} 条，直接采用。建议再请一位组员独立标一遍，才能报告一致性。", ""]
    else:
        A, B = tags
        both = sorted(set(A) & set(B))
        lines += [f"两人都标过的单元：{len(both)} 条（只有一人标过的不计入一致性，也不进入最终结果）。", "",
                  "## 一致性", "", "| 主题 | A 选用 | B 选用 | Cohen's κ |", "| --- | ---: | ---: | ---: |"]
        ks = []
        for t in THEMES:
            a = [t in A[k] for k in both]
            b = [t in B[k] for k in both]
            k = kappa(a, b)
            if k is not None:
                ks.append(k)
            lines.append(f"| {t} | {sum(a)} | {sum(b)} | {'—' if k is None else f'{k:.2f}'} |")
        exact = sum(set(A[k]) == set(B[k]) for k in both) / len(both) if both else 0
        mj = sum(jaccard(set(A[k]), set(B[k])) for k in both) / len(both) if both else 0
        lines += ["", f"- 平均 κ：{sum(ks) / len(ks):.2f}（0.6 以上一般算较好，0.4 以下说明主题定义需要重写）" if ks else "- 平均 κ：—",
                  f"- 完全一致：{exact:.0%}；平均 Jaccard：{mj:.2f}", ""]
        adj = load(args.adjudication) if args.adjudication else {}
        adj = {k: v["final"] if isinstance(v, dict) else v for k, v in adj.items() if not k.startswith("_")}
        for k in both:
            sa, sb = set(A[k]), set(B[k])
            if sa == sb:
                final[k] = [t for t in THEMES if t in sa]
            elif k in adj:
                final[k] = [t for t in THEMES if t in adj[k]]
            else:
                final[k] = [t for t in THEMES if t in sa & sb]
                pending[k] = {names[0]: sorted(sa, key=ORDER.index), names[1]: sorted(sb, key=ORDER.index),
                              "note": " / ".join(x for x in (anns[0].get("notes", {}).get(k), anns[1].get("notes", {}).get(k)) if x),
                              "final": sorted(sa & sb, key=ORDER.index)}
        lines += [f"## 分歧（{len(pending)} 条待裁定，暂取交集）", ""]
        lines += [f"- `{k}`：{names[0]} {'、'.join(v[names[0]]) or '无'}｜{names[1]} {'、'.join(v[names[1]]) or '无'}"
                  + (f"（备注：{v['note']}）" if v["note"] else "") for k, v in pending.items()] or ["无。"]
        lines.append("")
        adj_path = ROOT / "training/tag_adjudication.json"
        if pending:
            adj_path.write_text(json.dumps({"_说明": "把每条的 final 改成讨论后的结论，再带 --adjudication 运行 merge_tags.py",
                                            **pending}, ensure_ascii=False, indent=1), encoding="utf-8")
            lines.append(f"已写出 `{adj_path.relative_to(ROOT)}`，改好 final 后重跑。")
            lines.append("")

    rules = rule_labels()
    P, R, F = prf(rules, final)
    lines += ["## 规则预标注与人工标注的比较", "",
              f"在 {len(final)} 条人工结果上：准确率 {P:.2f}，召回率 {R:.2f}，F1 {F:.2f}。",
              "可以在汇报里作为「机器预读 vs 人工细读」的一组对照。", ""]
    for t in THEMES:
        g = {k: [x for x in v if x == t] for k, v in final.items()}
        p = {k: [x for x in rules.get(k, []) if x == t] for k in final}
        tp_, tr_, tf_ = prf(p, g)
        lines.append(f"- {t}：P {tp_:.2f} / R {tr_:.2f}")

    out = {"_说明": f"由 tools/merge_tags.py 合并 {'、'.join(names)} 的标注生成；运行 tools/build_site.py 后进入网站。", **final}
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "training/report_tags.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"写出 {args.out}（{len(final)} 条）和 training/report_tags.md；待裁定 {len(pending)} 条。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
