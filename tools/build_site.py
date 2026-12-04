#!/usr/bin/env python3
"""把项目语料和图片导出成网站可直接读取的静态文件。

只用 Python 标准库，macOS 自带 python3 即可运行。

用法（在仓库根目录）：
    python3 tools/build_site.py --src "/Users/Shared/win_C盘/My_Workspace/codex_outputs/赛博占卜"
    python3 tools/build_site.py --src ../ --assets      # 同时压缩背景、装饰图和牌图

输出：
    site/data/draw-pools.json   三个默认抽取池（六十甲子 60、浅草百签 100、大阿尔卡那 22）
    site/data/kiyomizu.json     清水寺 1–100 番（签诗、吉凶、古注），供「查签号」和异文对照
    site/data/variants.json     浅草寺 × 清水寺 逐号异文对照与统计
    site/data/corpora.json      全部语料的收录数量与出处（来源页用）
    site/data/norm_char_map.json 字形归一表（分类器、短解排序和异文比对共用）
    site/assets/...             （--assets）压缩后的背景、装饰图和 22 张牌图

任何一项校验失败都会以非零状态退出，不写出半成品。
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from textnorm import norm  # noqa: E402  与 site/js/text.js 一致

SITE = ROOT / "site"
NORM_MAP_PATH = ROOT / "tools" / "norm_char_map.json"

# ---------------------------------------------------------------------------
# 主题标签：受控词表 + 规则预标注（只是建议，人工确认后写进 site/data/theme_tags.json）
# 关键词一律写简体，匹配前先把原文做字形归一。
# ---------------------------------------------------------------------------
THEMES = {
    "时机": {"reading": ["时机", "等待", "耐心", "时候未到", "慢慢", "迟", "缓", "静候", "不要急", "不可急"],
             "poem": ["待", "未", "迟", "渐", "晚"]},
    "行动": {"reading": ["积极", "把握", "行动", "进取", "主动", "争取", "果断", "放手去做"],
             "poem": ["进", "登", "扬", "举", "去"]},
    "谨慎": {"reading": ["小心", "谨慎", "注意", "提防", "防", "避免", "不可", "不宜", "灾", "险", "是非"],
             "poem": ["防", "忧", "灾", "险", "危", "莫", "勿", "损", "讼"]},
    "贵人": {"reading": ["贵人", "协助", "帮助", "合作", "相助", "提携", "朋友"],
             "poem": ["贵人", "相助", "引", "指"]},
    "坚持": {"reading": ["坚持", "不必灰心", "磨练", "毅力", "努力", "克服", "忍耐", "勿灰心"],
             "poem": ["守", "坚", "久", "勤"]},
    "调整": {"reading": ["改变", "调整", "转变", "变通", "重新", "改", "换"],
             "poem": ["改", "变", "新", "更"]},
    "守成": {"reading": ["安分", "保守", "现状", "稳", "知足", "妄动", "守成", "守旧"],
             "poem": ["安", "守", "静", "宁"]},
    "顺遂": {"reading": ["顺利", "成功", "如意", "吉", "收获", "美满", "兴旺", "好运", "平坦"],
             "poem": ["喜", "禄", "荣", "光华", "明", "春", "开", "吉", "利", "亨", "福"]},
}

# 浅草寺吉凶 → 语气（只用于避免「凶签配顺遂短解」，不在界面上换算成分数）
SENSO_TONE = {"daikichi": 2, "kichi": 1, "hankichi": 0, "shokichi": 0,
              "suekichi": 0, "sueshokichi": 0, "kyo": -1}

# 22 张大阿尔卡那的项目预标注（正位 / 逆位），按常见现代牌义，待团队审校
TAROT_TAGS = {
    "00-fool": (["行动", "调整"], ["谨慎"]),
    "01-magician": (["行动", "顺遂"], ["谨慎", "调整"]),
    "02-high-priestess": (["时机", "守成"], ["调整"]),
    "03-empress": (["顺遂", "贵人"], ["坚持"]),
    "04-emperor": (["守成", "坚持"], ["调整"]),
    "05-hierophant": (["贵人", "守成"], ["调整"]),
    "06-lovers": (["贵人", "顺遂"], ["谨慎"]),
    "07-chariot": (["行动", "坚持"], ["谨慎"]),
    "08-strength": (["坚持"], ["调整"]),
    "09-hermit": (["时机", "守成"], ["调整"]),
    "10-wheel": (["时机", "调整"], ["时机", "谨慎"]),
    "11-justice": (["守成", "谨慎"], ["调整"]),
    "12-hanged-man": (["时机", "调整"], ["坚持"]),
    "13-death": (["调整"], ["时机"]),
    "14-temperance": (["守成", "时机"], ["调整"]),
    "15-devil": (["谨慎"], ["调整"]),
    "16-tower": (["谨慎", "调整"], ["谨慎"]),
    "17-star": (["顺遂", "坚持"], ["坚持"]),
    "18-moon": (["谨慎", "时机"], ["调整"]),
    "19-sun": (["顺遂", "行动"], ["坚持"]),
    "20-judgement": (["行动", "调整"], ["时机"]),
    "21-world": (["顺遂"], ["坚持"]),
}


class Checker:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def require(self, cond: bool, msg: str) -> None:
        if not cond:
            self.error(msg)


def load_json(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def suggest_tags(reading: str, poem: str, limit: int = 3) -> list[str]:
    r, p = norm(reading), norm(poem)
    scores = {}
    for tag, kw in THEMES.items():
        s = sum(2 for k in kw["reading"] if k in r) + sum(1 for k in kw["poem"] if k in p)
        if s:
            scores[tag] = s
    return [t for t, _ in sorted(scores.items(), key=lambda x: -x[1])[:limit]]


def load_reviewed_tags(ck: Checker) -> dict[str, list[str]]:
    path = SITE / "data" / "theme_tags.json"
    if not path.exists():
        return {}
    data = {k: v for k, v in load_json(path).items() if not k.startswith("_")}
    for rid, tags in data.items():
        for t in tags:
            ck.require(t in THEMES, f"theme_tags.json: {rid} 使用了词表外的标签「{t}」")
    return data


# ---------------------------------------------------------------------------
# 三个默认池
# ---------------------------------------------------------------------------
def build_jiazi(src: Path, ck: Checker, reviewed: dict) -> dict:
    d = load_json(src / "data/chinese-lots/processed/tainan-60jiazi.json")
    out, seen = [], set()
    for r in d["records"]:
        rid = r["id"]
        ck.require(rid not in seen, f"六十甲子：重复 ID {rid}")
        seen.add(rid)
        lines = r.get("original_text") or []
        ck.require(len(lines) == 4 and all(len(x) == 7 for x in lines),
                   f"六十甲子 {rid}：签诗应为四句七言，实际 {lines}")
        ck.require(bool(r.get("general_reading")), f"六十甲子 {rid}：缺中文解析")
        ck.require(bool(r.get("stem")), f"六十甲子 {rid}：缺干支")
        var = r.get("variant_ws") or None
        tags = reviewed.get(rid)
        out.append({
            "id": rid, "corpus": "cn-60jiazi", "system": "chinese-lots",
            "number": r["number"], "title": r.get("title") or "", "lines": lines, "lang": "zh-Hant",
            "stem": r.get("stem"), "fortune_note": r.get("fortune_note"),
            "story": (r.get("story") or [])[:3],
            "reading_src": r.get("general_reading") or [],
            "has_variant": bool(var),
            "variant": {"lines": var["poem"], "source": var.get("source", "")} if var else None,
            "tags": tags or suggest_tags("".join(r.get("general_reading") or []), "".join(lines)),
            "tags_status": "reviewed" if tags else "suggested",
            "tone": 0,
        })
    ck.require(len(out) == 60, f"六十甲子：应为 60 首，实际 {len(out)}")
    ck.require(sorted(x["number"] for x in out) == list(range(1, 61)), "六十甲子：签号不是 1–60")
    meta = d["meta"]
    return {
        "corpus": "cn-60jiazi", "system": "chinese-lots", "name": "台南六十甲子签",
        "tradition": "中国灵签", "count": len(out),
        "source": {"title": meta["source_name"], "url": meta["source_url"],
                   "license": meta["license_note"], "retrieved_at": meta["retrieved_at"],
                   "note": meta.get("note", "")},
        "records": out,
    }


def build_senso(src: Path, ck: Checker, reviewed: dict) -> dict:
    d = load_json(src / "data/japan/senso-ji-omikuji-100.json")
    out = []
    for lot in d["lots"]:
        n = lot["lot"]
        rid = f"sensoji-omikuji-{n:03d}"
        lines = lot.get("poem") or []
        ck.require(len(lines) == 4 and all(len(x) == 5 for x in lines),
                   f"浅草 {rid}：签诗应为四句五言，实际 {lines}")
        ck.require(lot.get("rank") in SENSO_TONE, f"浅草 {rid}：未知吉凶 {lot.get('rank')}")
        tone = SENSO_TONE.get(lot.get("rank"), 0)
        tags = reviewed.get(rid)
        if not tags:
            tags = suggest_tags("", "".join(lines))
            if tone < 0 and "谨慎" not in tags:
                tags = ["谨慎"] + tags[:2]
        out.append({
            "id": rid, "corpus": "jp-sensoji", "system": "japan-omikuji", "number": n,
            "title": f"第{n}番", "lines": lines, "lang": "ja",
            "rank": lot.get("rank_text"), "rank_key": lot.get("rank"),
            "tags": tags, "tags_status": "reviewed" if reviewed.get(rid) else "suggested",
            "tone": tone,
        })
    ck.require(sorted(x["number"] for x in out) == list(range(1, 101)), "浅草：签号不是 1–100")
    return {
        "corpus": "jp-sensoji", "system": "japan-omikuji", "name": "浅草寺观音百签",
        "tradition": "日本御神签", "count": len(out),
        "source": {"title": d.get("title", ""), "url": "https://ludobench.com/ja/fortunes/omikuji/book",
                   "license": "签诗为公有领域；本版为四种转录的校合本，未逐张对照现行签纸。",
                   "retrieved_at": "2026-11-27", "note": d.get("note", "")},
        "records": out,
    }


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build_tarot(src: Path, ck: Checker, reviewed: dict) -> dict:
    d = load_json(src / "data/tarot/tarot-rws-78.json")
    majors = [r for r in d["records"] if r.get("arcana") == "major"]
    out = []
    for r in majors:
        cid = r["card_id"]
        img = src / "data/tarot" / r["image"]
        if not img.exists():
            ck.error(f"塔罗 {cid}：找不到牌图 {img}")
        elif r.get("image_sha256") and sha256(img) != r["image_sha256"]:
            ck.error(f"塔罗 {cid}：牌图 SHA-256 与数据记录不一致")
        m = r.get("meanings") or {}
        ck.require(bool(m.get("upright")) and bool(m.get("reversed")), f"塔罗 {cid}：缺正位或逆位牌义")
        ck.require(cid in TAROT_TAGS, f"塔罗 {cid}：没有预标注主题")
        up, rev = TAROT_TAGS.get(cid, ([], []))
        # 人工确认的标签按正逆位分开存：「记录 ID@up」「记录 ID@rev」
        rid = r["id"]
        done = f"{rid}@up" in reviewed and f"{rid}@rev" in reviewed
        up, rev = reviewed.get(f"{rid}@up", up), reviewed.get(f"{rid}@rev", rev)
        corr = r.get("correspondence") or {}
        out.append({
            "id": r["id"], "corpus": "tarot-major", "system": "tarot", "number": r["number"],
            "card_id": cid, "name_zh": r["name_zh"], "name_en": r["name_en"],
            "meaning_up": m.get("upright"), "meaning_rev": m.get("reversed"),
            "section": m.get("upright_section"),
            "correspondence": {k: corr.get(k) for k in ("title", "hebrew_letter", "planet", "zodiac") if corr.get(k)},
            "image": f"assets/tarot/{cid}.jpg", "image_src_url": r.get("image_source"),
            "tags_up": up, "tags_rev": rev, "tags_status": "reviewed" if done else "suggested",
        })
    ck.require(len(out) == 22, f"塔罗：大阿尔卡那应为 22 张，实际 {len(out)}")
    meta = d["meta"]
    return {
        "corpus": "tarot-major", "system": "tarot", "name": "Rider–Waite–Smith 大阿尔卡那",
        "tradition": "塔罗", "count": len(out),
        "source": {"title": meta["source_name"], "url": meta["source_url"], "doi": meta.get("source_doi"),
                   "license": meta["license_note"], "retrieved_at": meta["retrieved_at"],
                   "images": "https://commons.wikimedia.org/wiki/Category:Rider-Waite_tarot_deck_(Roses_%26_Lilies)"},
        "records": out,
    }


# ---------------------------------------------------------------------------
# 清水寺 + 异文对照
# ---------------------------------------------------------------------------
def build_kiyomizu(src: Path, ck: Checker) -> dict:
    d = load_json(src / "data/japan/kiyomizudera-omikuji.json")
    recs = []
    for r in d["records"]:
        recs.append({"number": r["number"], "lines": r.get("original_text") or [],
                     "rank": r.get("rank"), "notes": r.get("original_notes") or []})
    ck.require(sorted(x["number"] for x in recs) == list(range(1, 101)), "清水寺：签号不是 1–100")
    meta = d.get("meta", {})
    return {"corpus": "kiyomizudera-omikuji", "name": "清水寺おみくじ",
            "source": {"url": meta.get("source_url", "https://nagomeru.com/kiyomizudera-mikuji01/"),
                       "license": "签诗与古注为寺方流传文本；转录来自民间整理网站，现代解读未收录。",
                       "retrieved_at": meta.get("retrieved_at", "")},
            "records": recs}


def diff_line(a: str, b: str) -> tuple[list[int], list[int]]:
    """返回两句在字形归一后不同的字位置（分别以 a、b 的下标计）。"""
    na, nb = norm(a), norm(b)
    da, db = [], []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, na, nb, autojunk=False).get_opcodes():
        if tag != "equal":
            da.extend(range(i1, i2))
            db.extend(range(j1, j2))
    return da, db


def build_variants(senso: dict, kiyo: dict) -> dict:
    by_k = {r["number"]: r for r in kiyo["records"]}
    rows, s = [], {"compared": 0, "identical_raw": 0, "identical_norm": 0, "differ": 0,
                   "rank_same": 0, "rank_diff": [], "missing": []}
    for r in senso["records"]:
        n = r["number"]
        k = by_k[n]
        if not k["lines"]:
            s["missing"].append(n)
            continue
        s["compared"] += 1
        da, db = [], []
        for i, (a, b) in enumerate(zip(r["lines"], k["lines"])):
            xa, xb = diff_line(a, b)
            da += [[i, p] for p in xa]
            db += [[i, p] for p in xb]
        raw_same = r["lines"] == k["lines"]
        norm_same = not da and not db and len(r["lines"]) == len(k["lines"])
        s["identical_raw"] += raw_same
        s["identical_norm"] += norm_same
        s["differ"] += not norm_same
        if r["rank"] == k["rank"]:
            s["rank_same"] += 1
        else:
            s["rank_diff"].append(n)
        rows.append({"n": n, "s": r["lines"], "k": k["lines"], "rs": r["rank"], "rk": k["rank"],
                     "ds": da, "dk": db, "glyph_only": (not raw_same) and norm_same})
    return {"summary": s, "rows": rows,
            "method": "逐句比较；先做 NFKC 与新字体/繁体→简体逐字归一（OpenCC jp2t + t2s 生成的单字表），"
                      "归一后仍不同的字位视为异文。归一表无法区分的通假与形近字需人工复核。"}


def build_corpora(src: Path) -> dict:
    idx = load_json(src / "data/corpora_index.json")
    rows = [{k: c.get(k) for k in ("corpus_id", "name_zh", "count", "system", "source_url")}
            for c in idx.get("corpora", [])]
    rows.append({"corpus_id": "senso-ji-omikuji", "name_zh": "浅草寺観音百籤", "count": 100,
                 "system": "japan-omikuji", "source_url": "https://ludobench.com/ja/fortunes/omikuji/book"})
    return {"generated_at": idx.get("generated_at"), "corpora": rows}


# ---------------------------------------------------------------------------
# 图片：macOS 用 sips，其他系统用 Pillow，都没有时原样复制并提示
# ---------------------------------------------------------------------------
def resize(src: Path, dst: Path, max_side: int, fmt: str, quality: int = 74) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if shutil.which("sips"):
        cmd = ["sips", "-Z", str(max_side)]
        if fmt == "jpeg":
            cmd += ["-s", "format", "jpeg", "-s", "formatOptions", str(quality)]
        else:
            cmd += ["-s", "format", "png"]
        subprocess.run(cmd + [str(src), "--out", str(dst)], check=True, stdout=subprocess.DEVNULL)
        return
    try:
        from PIL import Image  # type: ignore
        im = Image.open(src)
        im.thumbnail((max_side, max_side))
        if fmt == "jpeg":
            im.convert("RGB").save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
        else:
            im.save(dst, "PNG", optimize=True)
    except ImportError:
        print(f"  ! 没有 sips 或 Pillow，原样复制 {src.name}")
        shutil.copyfile(src, dst)


def build_assets(src: Path, tarot: dict) -> None:
    a = src / "asset"
    # 每次重建前清空，避免旧图残留进仓库
    for d in ("bg", "deco"):
        shutil.rmtree(SITE / "assets" / d, ignore_errors=True)
    jobs = [  # (源文件, 输出名, 最长边)
        (a / "fantasy/03-results-desktop.png", "bg/hero.jpg", 1920),
        (a / "fantasy/03-results-mobile.png", "bg/hero-tall.jpg", 1100),
    ]
    for path, name, side in jobs:
        if not path.exists():
            print(f"  ! 缺少 {path.relative_to(src)}，跳过")
            continue
        out = SITE / "assets" / name
        resize(path, out, side, "jpeg", 80)
        print(f"  {out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB")
    for name, side in (("crane", 700), ("crystal-ball", 560)):
        path = a / "decorations" / f"{name}.png"
        if not path.exists():
            print(f"  ! 缺少 {path.relative_to(src)}，跳过")
            continue
        out = SITE / "assets/deco" / f"{name}.png"
        resize(path, out, side, "png")
        print(f"  {out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB")
    raw = load_json(src / "data/tarot/tarot-rws-78.json")
    by_id = {r["card_id"]: r for r in raw["records"]}
    for r in tarot["records"]:
        out = SITE / r["image"]
        resize(src / "data/tarot" / by_id[r["card_id"]]["image"], out, 720, "jpeg", 78)
    print("  site/assets/tarot/  22 张牌图")


def write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {path.relative_to(ROOT)}  {path.stat().st_size // 1024} KB")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", required=True, help="赛博占卜 项目目录（含 data/ 与 asset/）")
    ap.add_argument("--assets", action="store_true", help="同时压缩背景、装饰图和牌图")
    args = ap.parse_args()
    src = Path(args.src).expanduser().resolve()
    if not (src / "data").is_dir():
        print(f"找不到 {src}/data", file=sys.stderr)
        return 2

    ck = Checker()
    reviewed = load_reviewed_tags(ck)
    jiazi = build_jiazi(src, ck, reviewed)
    senso = build_senso(src, ck, reviewed)
    tarot = build_tarot(src, ck, reviewed)
    kiyo = build_kiyomizu(src, ck)
    ids = [r["id"] for p in (jiazi, senso, tarot) for r in p["records"]]
    dup = {i for i in ids if ids.count(i) > 1}
    ck.require(not dup, f"跨语料重复 ID：{sorted(dup)}")

    for w in ck.warnings:
        print("警告：", w)
    if ck.errors:
        print(f"\n校验失败 {len(ck.errors)} 项，未写出任何文件：", file=sys.stderr)
        for e in ck.errors:
            print("  ✗", e, file=sys.stderr)
        return 1

    variants = build_variants(senso, kiyo)
    print("写出：")
    write(SITE / "data/draw-pools.json", {
        "generated_at": date.today().isoformat(),
        "themes": list(THEMES),
        "pools": {"cn": jiazi, "jp": senso, "tarot": tarot},
    })
    write(SITE / "data/kiyomizu.json", kiyo)
    write(SITE / "data/variants.json", variants)
    write(SITE / "data/corpora.json", build_corpora(src))
    shutil.copyfile(NORM_MAP_PATH, SITE / "data/norm_char_map.json")
    s = variants["summary"]
    print(f"异文对照：可比 {s['compared']} 首，归一后全同 {s['identical_norm']}，"
          f"仍有异文 {s['differ']}，吉凶相同 {s['rank_same']}，吉凶不同 {s['rank_diff']}，缺诗 {s['missing']}")
    if args.assets:
        print("压缩图片：")
        build_assets(src, tarot)
    print("完成。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
