"""文本归一（Python 侧唯一实现）。与 site/js/text.js 逐行对应，改动时两边一起改，并重跑
training/parity_test.mjs 和 training/train_ranker.py --check。"""
from __future__ import annotations

import json
import unicodedata
from pathlib import Path

NORM_MAP: dict[str, str] = json.loads(
    (Path(__file__).resolve().parent / "norm_char_map.json").read_text(encoding="utf-8"))


def norm(text: str) -> str:
    """NFKC → 小写 → 逐字字形归一（繁/新字体 → 简体）。"""
    text = unicodedata.normalize("NFKC", text or "").lower()
    return "".join(NORM_MAP.get(ch, ch) for ch in text)


def preprocess(text: str) -> str:
    """norm 之后去掉空白、标点、符号、分隔符和控制字符。"""
    return "".join(ch for ch in norm(text)
                   if not (ch.isspace() or unicodedata.category(ch)[0] in "PSZC"))


def char_ngrams(s: str, min_n: int, max_n: int) -> list[str]:
    return [s[i:i + n] for n in range(min_n, min(max_n, len(s)) + 1) for i in range(len(s) - n + 1)]
