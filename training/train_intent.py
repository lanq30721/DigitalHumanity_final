#!/usr/bin/env python3
"""模型一：问题分类器（字符 1–3 gram TF-IDF + 逻辑回归）。

    pip install scikit-learn
    python3 training/train_intent.py

读  training/intent_training.csv   （text,label,group_id,source）
写  site/models/intent.json         浏览器推理用的全部参数
    training/report_intent.md       交叉验证结果、混淆矩阵、错例、与关键词基线的对比
    training/parity_cases.json      固定句子的 Python 概率，供 parity_test.mjs 核对前端

预处理与 site/js/text.js 完全一致：NFKC → 小写 → 逐字字形归一（繁/新字体→简体）
→ 去掉空白、标点和符号。改了任何一边，都要重跑 parity_test.mjs。
"""
from __future__ import annotations

import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import GroupKFold
from scipy.sparse import csr_matrix, hstack

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "training" / "intent_training.csv"
sys.path.insert(0, str(ROOT / "tools"))
from textnorm import preprocess  # noqa: E402  与 site/js/text.js 一致
CLASSES = ["学业", "求职", "人际", "感情", "其他"]
FALLBACK = "其他"
NGRAM = (1, 3)


# 团队编写的关键词词表（编码手册）：既是关键词基线，也作为模型的附加特征
LEXICON = json.loads((ROOT / "training" / "intent_lexicon.json").read_text(encoding="utf-8"))["classes"]
LEX_CLASSES = list(LEXICON)
LEX_W = 0.5  # 词表特征的缩放；导出到 JSON，前端用同一个值


def lexicon_counts(text: str) -> list[float]:
    t = preprocess(text)
    return [float(sum(1 for k in LEXICON[c] if preprocess(k) in t)) for c in LEX_CLASSES]


def keyword_baseline(text: str) -> str:
    scores = dict(zip(LEX_CLASSES, lexicon_counts(text)))
    best = max(scores, key=scores.get)
    return best if scores[best] > 0 else FALLBACK


def make_vectorizer() -> TfidfVectorizer:
    return TfidfVectorizer(analyzer="char", ngram_range=NGRAM, preprocessor=preprocess,
                           sublinear_tf=True, smooth_idf=True, norm="l2", min_df=1)


def features(vec: TfidfVectorizer, texts: list[str], fit: bool = False, use_lex: bool = True):
    A = vec.fit_transform(texts) if fit else vec.transform(texts)
    if not use_lex:
        return A
    L = csr_matrix(np.array([lexicon_counts(t) for t in texts]) * LEX_W)
    return hstack([A, L]).tocsr()


def make_model(C: float) -> LogisticRegression:
    return LogisticRegression(C=C, max_iter=5000, class_weight="balanced")


def apply_threshold(proba: np.ndarray, classes: list[str], tau: float) -> list[str]:
    out = []
    for p in proba:
        i = int(np.argmax(p))
        out.append(classes[i] if p[i] >= tau else FALLBACK)
    return out


def main() -> None:
    rows = list(csv.DictReader(DATA.open(encoding="utf-8")))
    X = [r["text"] for r in rows]
    y = np.array([r["label"] for r in rows])
    groups = np.array([r["group_id"] for r in rows])
    unknown = set(y) - set(CLASSES)
    assert not unknown, f"未知标签 {unknown}"

    n_splits = min(5, len(set(groups)))
    gkf = GroupKFold(n_splits=n_splits)

    # 1) 选 C：按组交叉验证的 macro-F1
    def cross_val(C: float, use_lex: bool) -> np.ndarray:
        oof = np.zeros((len(X), len(CLASSES)))
        for tr, te in gkf.split(X, y, groups):
            vec = make_vectorizer()
            clf = make_model(C).fit(features(vec, [X[i] for i in tr], fit=True, use_lex=use_lex), y[tr])
            p = clf.predict_proba(features(vec, [X[i] for i in te], use_lex=use_lex))
            oof[te] = p[:, [list(clf.classes_).index(c) for c in CLASSES]]
        return oof

    results = {}
    for C in (1.0, 3.0, 10.0, 30.0):
        oof = cross_val(C, True)
        results[C] = (f1_score(y, [CLASSES[i] for i in oof.argmax(1)], average="macro"), oof)
    best_C = max(results, key=lambda c: results[c][0])
    oof = results[best_C][1]
    oof_ngram = cross_val(best_C, False)
    pred_ngram = [CLASSES[i] for i in oof_ngram.argmax(1)]

    # 2) 选低置信度阈值：低于 τ 就回退到「其他」（界面显示为「通用」）
    taus = [round(t, 2) for t in np.arange(0.20, 0.71, 0.05)]
    tau_scores = {t: accuracy_score(y, apply_threshold(oof, CLASSES, t)) for t in taus}
    best_tau = max(taus, key=lambda t: (round(tau_scores[t], 4), -t))
    pred = apply_threshold(oof, CLASSES, best_tau)
    base = [keyword_baseline(t) for t in X]

    # 3) 全量重训并导出
    vec = make_vectorizer()
    clf = make_model(best_C).fit(features(vec, X, fit=True), y)
    order = [list(clf.classes_).index(c) for c in CLASSES]
    vocab = {g: int(i) for g, i in vec.vocabulary_.items()}
    model = {
        "kind": "char-ngram-tfidf+lexicon-logreg",
        "version": 1,
        "classes": CLASSES,
        "display": {"其他": "通用"},
        "fallback": FALLBACK,
        "threshold": best_tau,
        "ngram_range": list(NGRAM),
        "sublinear_tf": True,
        "norm": "l2",
        "preprocess": "NFKC → lower → norm_char_map → drop whitespace/P*/S*/Z*/C*",
        "norm_map": "data/norm_char_map.json",
        "vocab": vocab,
        "lexicon": {"classes": LEX_CLASSES, "weight": LEX_W,
                    "words": {c: [preprocess(k) for k in LEXICON[c]] for c in LEX_CLASSES}},
        "idf": [round(float(v), 6) for v in vec.idf_],
        "coef": [[round(float(v), 6) for v in clf.coef_[i]] for i in order],
        "intercept": [round(float(clf.intercept_[i]), 6) for i in order],
        "trained_on": {"n": len(X), "per_class": dict(Counter(y.tolist())), "groups": int(len(set(groups))),
                       "C": best_C, "source": "training/intent_training.csv"},
    }
    out = ROOT / "site" / "models" / "intent.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # 4) 前后端一致性用例
    cases = ["明天的实习面试我该怎么准备？", "論文開題卡住了", "我們最近很少聊天", "和室友吵架了怎么办",
             "", "   ", "今天", "offer 选哪个", "OFFER選哪個！！", "🙂想脱单", "期末考试 & 面试 都在下周",
             "就是想看看今天怎么样", "第一次约会好紧张", "导师不回消息", "ｇｐａ"]
    probs = []
    for c in cases:
        if not preprocess(c):
            probs.append(None)
            continue
        p = clf.predict_proba(features(vec, [c]))[0]
        probs.append([round(float(p[i]), 8) for i in order])
    (ROOT / "training" / "parity_cases.json").write_text(
        json.dumps({"classes": CLASSES, "cases": [{"text": c, "proba": p} for c, p in zip(cases, probs)]},
                   ensure_ascii=False, indent=1), encoding="utf-8")

    # 5) 报告
    cm = confusion_matrix(y, pred, labels=CLASSES)
    lines = [
        "# 模型一 · 问题分类器训练报告", "",
        f"- 训练数据：{len(X)} 句，{len(set(groups))} 个改写组，每类 {dict(Counter(y.tolist()))}",
        f"- 特征：字符 {NGRAM[0]}–{NGRAM[1]} gram TF-IDF（sublinear tf，l2），{len(vocab)} 项；另加 4 个词表计数特征（×{LEX_W}）",
        f"- 模型：逻辑回归，class_weight=balanced，C={best_C}（按组 {n_splits} 折交叉验证选出）",
        f"- 低置信度阈值 τ={best_tau}：最高概率低于 τ 时回退到「其他」（界面显示「通用」）", "",
        "## 按组交叉验证（同一改写组不会同时出现在训练和测试里）", "",
        "| 方法 | 准确率 | macro-F1 |", "| --- | ---: | ---: |",
        f"| 关键词基线 | {accuracy_score(y, base):.3f} | {f1_score(y, base, average='macro'):.3f} |",
        f"| 只用字符 n-gram | {accuracy_score(y, pred_ngram):.3f} | {f1_score(y, pred_ngram, average='macro'):.3f} |",
        f"| n-gram + 词表特征 | {accuracy_score(y, [CLASSES[i] for i in oof.argmax(1)]):.3f} | {results[best_C][0]:.3f} |",
        f"| n-gram + 词表特征（τ={best_tau}） | {accuracy_score(y, pred):.3f} | {f1_score(y, pred, average='macro'):.3f} |", "",
        "> 注意：词表是看着这批句子写的，所以「关键词基线」和「+词表特征」两行偏乐观；只有「只用字符 n-gram」一行",
        "> 是干净的组外估计。公平做法：先冻结词表，再收集一批没看过的新问题（例如找同学各写 5 句）做最终测试。", "",
        "C 候选：" + "，".join(f"C={c}: F1 {results[c][0]:.3f}" for c in results), "",
        "## 混淆矩阵（行＝真实，列＝预测）", "",
        "| | " + " | ".join(CLASSES) + " |", "| --- |" + " ---: |" * len(CLASSES),
    ]
    for i, c in enumerate(CLASSES):
        lines.append(f"| {c} | " + " | ".join(str(v) for v in cm[i]) + " |")
    lines += ["", "## 错例（交叉验证预测）", "", "| 句子 | 标注 | 预测 | 最高概率 |", "| --- | --- | --- | ---: |"]
    for t, yt, yp, p in zip(X, y, pred, oof):
        if yt != yp:
            lines.append(f"| {t} | {yt} | {yp} | {p.max():.2f} |")
    lines += ["", "> 种子数据里 `source=seed-demo` 的句子是示例，正式训练前请团队逐条审核、补充真实用户口吻的问题，",
              "> 尤其是「人际／感情」「学业／求职」容易混的句子。", ""]
    (ROOT / "training" / "report_intent.md").write_text("\n".join(lines), encoding="utf-8")

    print(f"C={best_C} τ={best_tau} vocab={len(vocab)}  →  {out.relative_to(ROOT)} "
          f"{out.stat().st_size // 1024} KB")
    print(f"keyword baseline acc={accuracy_score(y, base):.3f}  model acc={accuracy_score(y, pred):.3f} "
          f"macroF1={f1_score(y, pred, average='macro'):.3f}")


if __name__ == "__main__":
    main()
