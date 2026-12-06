#!/usr/bin/env python3
"""生成汇报与海报要点 docs/汇报与海报要点.html（单文件，浏览器直接打开）。

页面里的数字都从 site/data 现算，改了数据或加了人工编码后重跑即可：
    python3 tools/make_brief.py
"""
import collections
import html
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/汇报与海报要点.html"
D = ROOT / "site/data"

pools = json.loads((D / "draw-pools.json").read_text(encoding="utf-8"))["pools"]
kiyo = json.loads((D / "kiyomizu.json").read_text(encoding="utf-8"))["records"]
var = json.loads((D / "variants.json").read_text(encoding="utf-8"))
corpora = json.loads((D / "corpora.json").read_text(encoding="utf-8"))["corpora"]
e = html.escape

# ---------------------------------------------------------------- 统计
ORDER = ["大吉", "吉", "半吉", "小吉", "末小吉", "末吉", "凶"]
senso = collections.Counter(r["rank"] for r in pools["jp"]["records"])
kiyoc = collections.Counter(r["rank"] for r in kiyo)
s = var["summary"]
diff_rows = [r for r in var["rows"] if r["rs"] != r["rk"]]

# 清水寺古注逐条好坏：关键词规则粗估（只作可行性演示，定稿需人工复核）
NEG = ["がたし", "かたし", "がたく", "あしし", "あしき", "悪し", "わるし", "来らず", "こず", "出ず", "ならず", "負け", "まけ",
       "あやう", "危う", "むつかし", "むずかし", "叶わず", "かなわず", "損"]
POS = ["よし", "良し", "吉", "叶う", "かなう", "叶べ", "十分", "来る", "来た", "出る", "出べ", "勝つ", "かつべし", "本ぷく", "本復",
       "治", "さわりなし", "障りなし", "喜", "悦", "あるべし", "得べし", "なるべし"]
RIT = ["祈", "いのり", "念じ", "まつり", "信じ", "おがみ", "拝"]
lines = collections.defaultdict(collections.Counter)
rit = collections.Counter()
lots = collections.Counter()
for r in kiyo:
    grp = "大吉、吉" if r["rank"] in ("大吉", "吉") else "凶" if r["rank"] == "凶" else None
    body = [x for i, x in enumerate(r["notes"]) if not (i == 0 and x.startswith("このみくじ"))]
    if not body:
        continue
    lots["all"] += 1
    if any(any(m in x for m in RIT) for x in body):
        rit["all"] += 1
    if not grp:
        continue
    for x in body:
        n, p = any(m in x for m in NEG), any(m in x for m in POS)
        lines[grp]["好话" if p and not n else "坏话" if n and not p else "好坏都有" if p and n else "中性"] += 1

TOPICS = [("病", ["病"]), ("出行", ["旅"]), ("争执", ["あらそい", "争"]), ("等的人", ["待人", "待ち人", "まち人"]),
          ("失物", ["失せ", "うせ"]), ("迁居、建房", ["転居", "移", "普請", "新改築", "家づくり"]), ("婚姻", ["縁", "嫁", "婚"]),
          ("诉讼", ["訴"]), ("喜事", ["悦", "喜"]), ("生意", ["商", "売買", "あきない"]), ("钱财", ["金"]), ("出世", ["出世"]),
          ("学问", ["学"]), ("恋爱", ["恋"])]
withnotes = [r for r in kiyo if r["notes"]]
topic_n = [(t, sum(1 for r in withnotes if any(any(m in x for m in ms) for x in r["notes"]))) for t, ms in TOPICS]

cn = pools["cn"]["records"]
stories = sum(len(r.get("story") or []) for r in cn)
cn29 = next(r for r in cn if r["number"] == 29)

# ---------------------------------------------------------------- 图
GRADE_COL = {"大吉": "#9e3423", "吉": "#d4643f", "半吉": "#eba07f", "小吉": "#eba07f", "末小吉": "#eba07f", "末吉": "#eba07f",
             "凶": "#2364b5", "不明": "#9a9a9a"}


def stack(label, counts, keys, colors, total=None):
    total = total or sum(counts.get(k, 0) for k in keys)
    segs = []
    for k in keys:
        n = counts.get(k, 0)
        if not n:
            continue
        w = n / total * 100
        txt = f"{e(k)} {n}" if w >= 7 else ""
        dark = colors[k] in ("#9e3423", "#d4643f", "#2364b5")
        segs.append(f'<span class="seg" style="width:{w:.2f}%;background:{colors[k]};color:{"#fff" if dark else "#1c2b44"}" '
                    f'title="{e(label)} · {e(k)}：{n}（{w:.0f}%）">{txt}</span>')
    return f'<div class="srow"><span class="slab">{e(label)}</span><div class="sbar">{"".join(segs)}</div></div>'


grade_keys = ORDER + ["不明"]
LESSER = ["半吉", "小吉", "末小吉", "末吉"]
merge = lambda c: {"大吉": c["大吉"], "吉": c["吉"], "半吉等": sum(c[k] for k in LESSER), "凶": c["凶"], "不明": c["不明"]}
GRADE_COL["半吉等"] = "#eba07f"
fig1_keys = ["大吉", "吉", "半吉等", "凶", "不明"]
fig1 = stack("浅草寺", merge(senso), fig1_keys, GRADE_COL) + stack("清水寺", merge(kiyoc), fig1_keys, GRADE_COL)
legend1 = "".join(f'<span><i style="background:{GRADE_COL[k]}"></i>{k}</span>' for k in ["大吉", "吉"]) + \
          '<span><i style="background:#eba07f"></i>半吉等（半吉、小吉、末小吉、末吉）</span><span><i style="background:#2364b5"></i>凶</span><span><i style="background:#9a9a9a"></i>不明</span>'
tab1 = "".join(f"<tr><th>{k}</th><td>{senso.get(k, 0)}</td><td>{kiyoc.get(k, 0)}</td></tr>" for k in grade_keys)

LCOL = {"好话": "#d4643f", "好坏都有": "#eba07f", "中性": "#d6d6d6", "坏话": "#2364b5"}
lkeys = ["好话", "好坏都有", "中性", "坏话"]
fig3 = stack("大吉、吉的签", lines["大吉、吉"], lkeys, LCOL) + stack("凶签", lines["凶"], lkeys, LCOL)
legend3 = "".join(f'<span><i style="background:{LCOL[k]}"></i>{k}</span>' for k in lkeys)
pct = lambda grp, k: lines[grp][k] / sum(lines[grp].values()) * 100
tab3 = "".join(f"<tr><th>{g}</th>" + "".join(f"<td>{lines[g][k]}（{pct(g, k):.0f}%）</td>" for k in lkeys) + "</tr>"
               for g in ["大吉、吉", "凶"])

nw = len(withnotes)
fig4 = "".join(f'<div class="hrow" title="{e(t)}：{n}/{nw} 首"><span class="hlab">{e(t)}</span><span class="hbar"><i style="width:{n / nw * 100:.1f}%"></i></span>'
               f'<span class="hval">{n}</span></div>' for t, n in topic_n)

corp_rows = "".join(f"<tr><td>{e(c['name_zh'])}</td><td>{c.get('count') or ''}</td><td>{e({'tarot': '塔罗', 'japan-omikuji': '日本御神签', 'chinese-lots': '中国灵签'}.get(c.get('system'), c.get('system') or ''))}</td></tr>"
                    for c in corpora)
diff_tab = "".join(f"<tr><th>第 {r['n']} 番</th><td>{e(r['rs'])}</td><td>{e(r['rk'])}</td><td lang='ja'>{e('　'.join(r['s']))}</td></tr>" for r in diff_rows)

kyo_s = senso["凶"]
kyo_k = kiyoc["凶"]
good_g, bad_g = pct("大吉、吉", "好话"), pct("凶", "好话")

# ---------------------------------------------------------------- 页面
TOC = [("thesis", "0 一句话主张"), ("compose", "1 构成、动机与背景"), ("quant", "2 量化好消息与坏消息"),
       ("algo", "3 算法的演变与地区差异"), ("clf", "4 问题分类器怎么工作"), ("insight", "5 其他洞见"),
       ("improve", "6 改进清单"), ("show", "7 汇报与海报怎么排"), ("verify", "8 待核事实")]

page = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cyber Divination · 汇报与海报要点</title>
<style>
:root {{ color-scheme: light; --bg: #f3f6fa; --card: #fff; --ink: #1c2b44; --ink2: #56657d; --line: #e3e8f0; --ultra: #1f4b8c; --gold: #9a7431; --warm: #d4643f; --cool: #2364b5;
  --serif: "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif; --sans: -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; }}
* {{ box-sizing: border-box; }}
html {{ scroll-behavior: smooth; scroll-padding-top: 20px; }}
body {{ margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.75 var(--sans); }}
.wrap {{ max-width: 1160px; margin: 0 auto; padding: 40px 24px 80px; display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 40px; }}
nav.toc {{ position: sticky; top: 24px; align-self: start; font-size: 14px; }}
nav.toc b {{ display: block; margin-bottom: 8px; color: var(--ink2); font-weight: 600; letter-spacing: .08em; font-size: 12px; }}
nav.toc a {{ display: block; padding: 5px 10px; border-radius: 8px; color: var(--ink); text-decoration: none; }}
nav.toc a:hover {{ background: #fff; }}
header h1 {{ font-family: var(--serif); font-size: 34px; line-height: 1.25; margin: 0 0 6px; }}
header .en {{ color: var(--ink2); font-size: 15px; margin: 0; }}
header .meta {{ font-size: 13px; color: var(--ink2); margin-top: 10px; }}
section {{ background: var(--card); border-radius: 18px; padding: 28px 32px; margin-top: 24px; box-shadow: 0 10px 30px -24px rgba(31, 75, 140, .5); }}
h2 {{ font-family: var(--serif); font-size: 25px; margin: 0 0 4px; }}
h2 + .en, h3 + .en {{ margin: 0 0 14px; font-size: 13px; color: var(--ink2); letter-spacing: .02em; }}
h3 {{ font-family: var(--serif); font-size: 19px; margin: 26px 0 6px; }}
p, li {{ margin: 6px 0; }}
.lead {{ font-family: var(--serif); font-size: 20px; line-height: 1.65; }}
.tiles {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 18px 0 4px; }}
.tile {{ background: var(--bg); border-radius: 14px; padding: 14px 16px; }}
.tile b {{ display: block; font-family: var(--serif); font-size: 30px; line-height: 1.1; color: var(--ultra); }}
.tile span {{ font-size: 13px; color: var(--ink2); }}
.say {{ border-left: 4px solid var(--gold); background: #fbf7ee; padding: 10px 16px; border-radius: 0 12px 12px 0; margin: 14px 0; }}
.say b {{ color: var(--gold); }}
.warn {{ border-left: 4px solid #8a94a6; background: #f4f6f9; padding: 10px 16px; border-radius: 0 12px 12px 0; margin: 14px 0; font-size: 14px; color: var(--ink2); }}
.tag {{ display: inline-block; font-size: 12px; padding: 0 8px; border-radius: 999px; background: #eef1f6; color: var(--ink2); margin-left: 4px; vertical-align: 2px; }}
.tag.v {{ background: #fbeee8; color: #9e3423; }}
table {{ width: 100%; border-collapse: collapse; font-size: 14.5px; margin: 10px 0; }}
th, td {{ text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid var(--line); }}
thead th {{ color: var(--ink2); font-weight: 600; font-size: 13px; }}
tbody th {{ font-weight: 600; white-space: nowrap; }}
.tbl {{ overflow-x: auto; }}
.cards {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-top: 12px; }}
.card {{ background: var(--bg); border-radius: 14px; padding: 16px 18px; font-size: 14.5px; }}
.card h4 {{ font-family: var(--serif); font-size: 17px; margin: 0 0 6px; }}
figure {{ margin: 18px 0 8px; padding: 18px 20px; border: 1px solid var(--line); border-radius: 14px; }}
figcaption {{ font-size: 14px; color: var(--ink2); margin-top: 10px; }}
figure h4 {{ margin: 0 0 10px; font-size: 15px; }}
.legend {{ display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; color: var(--ink2); margin-bottom: 10px; }}
.legend i {{ display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; }}
.srow {{ display: grid; grid-template-columns: 110px minmax(0, 1fr); align-items: center; gap: 10px; margin: 8px 0; }}
.slab {{ font-size: 14px; }}
.sbar {{ display: flex; gap: 2px; height: 30px; }}
.seg {{ display: flex; align-items: center; justify-content: center; font-size: 12px; white-space: nowrap; overflow: hidden; }}
.seg:first-child {{ border-radius: 4px 0 0 4px; }} .seg:last-child {{ border-radius: 0 4px 4px 0; }}
.seg:hover {{ filter: brightness(1.08); }}
.hrow {{ display: grid; grid-template-columns: 90px minmax(0, 1fr) 36px; align-items: center; gap: 10px; margin: 5px 0; font-size: 14px; }}
.hbar {{ height: 14px; background: var(--bg); border-radius: 0 4px 4px 0; }}
.hbar i {{ display: block; height: 100%; background: var(--cool); border-radius: 0 4px 4px 0; }}
.hrow:hover .hbar i {{ filter: brightness(1.15); }}
.hval {{ color: var(--ink2); font-variant-numeric: tabular-nums; }}
details {{ margin-top: 10px; font-size: 14px; }}
summary {{ cursor: pointer; color: var(--ultra); }}
ol.steps {{ counter-reset: s; list-style: none; padding: 0; display: grid; gap: 8px; }}
ol.steps li {{ counter-increment: s; background: var(--bg); border-radius: 12px; padding: 10px 14px 10px 48px; position: relative; }}
ol.steps li::before {{ content: counter(s); position: absolute; left: 14px; top: 10px; width: 24px; height: 24px; border-radius: 50%; background: var(--ultra); color: #fff; font-size: 13px; display: grid; place-items: center; }}
.poster {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; font-size: 13px; margin-top: 10px; }}
.poster div {{ background: var(--bg); border-radius: 10px; padding: 10px 12px; }}
.poster .wide {{ grid-column: 1 / -1; background: #e9eef6; }}
.poster .main {{ grid-column: span 2; background: #fbf1ec; }}
code {{ font-family: ui-monospace, Menlo, monospace; font-size: 13px; background: var(--bg); padding: 1px 5px; border-radius: 5px; }}
@media (max-width: 860px) {{ .wrap {{ grid-template-columns: 1fr; }} nav.toc {{ position: static; }} section {{ padding: 22px 18px; }} .poster {{ grid-template-columns: 1fr; }} .poster .main {{ grid-column: auto; }} }}
@media print {{ nav.toc {{ display: none; }} .wrap {{ display: block; }} section {{ box-shadow: none; border: 1px solid var(--line); break-inside: avoid-page; }} }}
</style>
</head>
<body>
<div class="wrap">
<nav class="toc"><b>目录</b>{"".join(f'<a href="#{i}">{e(t)}</a>' for i, t in TOC)}</nav>
<main>
<header>
  <h1>Cyber Divination · 汇报与海报要点</h1>
  <p class="en">How three divination traditions deliver good news and bad news — and where an algorithm fits in</p>
  <p class="meta">数字由 <code>tools/make_brief.py</code> 从 <code>site/data</code> 现算（{date.today().isoformat()}）。标<span class="tag v">待核</span>的史实，上台前查到出处再说；标<span class="tag">粗估</span>的数字是关键词规则算的，定稿要人工复核。</p>
</header>

<section id="thesis">
  <h2>0 一句话主张</h2>
  <p class="en">Thesis</p>
  <p class="lead">占卜要同时做到「可信」和「可接受」：坏消息必须真的会出现，人才会信；坏消息又要留出退路，人才愿意再来。我们用数据比较三种传统怎样在这两者之间取舍，并把网站里的算法看作这条解读链上最新的一环。</p>
  <p class="en" style="margin-top:10px">A divination system has to be credible (bad news must be real) and acceptable (bad news must leave a way out). We measure how three traditions strike that balance, and treat our own algorithm as the newest interpreter in a long chain.</p>
  <div class="tiles">
    <div class="tile"><b>{kyo_s} / 100</b><span>浅草寺百签里的凶签；清水寺同样是 {kyo_k} / 100</span></div>
    <div class="tile"><b>{s['differ']} / {s['compared']}</b><span>两寺同号签诗写法不同（字形归一后）</span></div>
    <div class="tile"><b>{len(diff_rows)}</b><span>两寺吉凶判定不同的签：第 {"、".join(str(r['n']) for r in diff_rows)} 番</span></div>
    <div class="tile"><b>{bad_g:.0f}%</b><span>清水寺凶签古注里仍是好话的条目（大吉、吉的签是 {good_g:.0f}%）<span class="tag">粗估</span></span></div>
  </div>
</section>

<section id="compose">
  <h2>1 构成、动机与背景</h2>
  <p class="en">Project composition, motivation and background</p>
  <h3>动机</h3>
  <ul>
    <li>让现成的大模型「抽签」，它几乎总会给一支上上签或一段顺滑的建议：不同传统被压成同一种口吻，也说不出出处。我们想反过来做：每一句都能追到来源，并且用数据看每个传统<b>原本</b>怎样处理吉和凶。</li>
    <li>数字人文的问题：同一套签诗在中日之间流传时，文字和判词怎样变？不同传统怎样让坏消息既可信、又能被接受？算法加入之后，这条解读链发生了什么？</li>
  </ul>
  <h3>网站由什么构成</h3>
  <div class="tbl"><table><thead><tr><th>页面</th><th>做什么</th><th>回答哪个问题</th></tr></thead><tbody>
    <tr><th>抽签</th><td>同一个问题，同时抽中国灵签、日本御神签、塔罗</td><td>三种传统怎样回答同一件事</td></tr>
    <tr><th>结果与对照表</th><td>原文、来源解析、项目短解分开标注；三路并排对照</td><td>判词体系的差异；机器的话和原文分开</td></tr>
    <tr><th>异文</th><td>浅草寺 × 清水寺逐番对照</td><td>文本流传与判词变化</td></tr>
    <tr><th>探索</th><td>标准地图上的中国点位；关西到关东的寺社；水晶球</td><td>签与地方、仪式的关系</td></tr>
    <tr><th>签架、记录</th><td>系签习俗的数字版；个人的占卜史</td><td>仪式数字化后留下了什么</td></tr>
    <tr><th>来源</th><td>每份语料的出处与授权、模型说明</td><td>可追溯、可复核</td></tr>
  </tbody></table></div>
  <h3>语料</h3>
  <p>本地收录 {len(corpora)} 份语料；网站抽签用其中三份：台南六十甲子签 60 首、浅草寺观音百签 100 首、RWS 大阿尔卡那 22 张。</p>
  <details><summary>全部语料清单</summary><div class="tbl"><table><thead><tr><th>语料</th><th>条数</th><th>类别</th></tr></thead><tbody>{corp_rows}</tbody></table></div></details>
  <h3>三种传统的背景</h3>
  <div class="cards">
    <div class="card"><h4>台湾庙宇灵签（台南六十甲子签）</h4>
      60 首七言四句，按六十甲子编号。每首挂着三个历史或戏曲故事（卦头故事），如「包公请雷惊仁宗」「赵子龙救阿斗」，全套共 {stories} 条。本项目用的台南市民政局版本<b>不标吉凶</b>，吉凶靠白话解析和解签人来讲。流程：神前说明问题 → 摇签筒落下一支 → 掷筊请神确认<span class="tag v">待核</span> → 按号取签诗 → 读解析或请人解签。</div>
    <div class="card"><h4>日本御神签（浅草寺观音百签）</h4>
      100 首五言四句汉诗，分七级：大吉、吉、半吉、小吉、末小吉、末吉、凶<span class="tag v">待核排序</span>。抽到凶签，按习俗系在寺内签架上，把坏运留在寺里。日本传统把这套签归于元三大师（良源），研究多认为源出中国的《天竺灵签》<span class="tag v">待核</span>。清水寺用的是同一套诗，另附逐项日文古注（病、等的人、失物、诉讼……）。</div>
    <div class="card"><h4>塔罗（Rider–Waite–Smith，1909）</h4>
      整副 78 张：22 张大阿尔卡那（0 愚者 … 21 世界）+ 56 张小阿尔卡那，分权杖、圣杯、宝剑、星币四组，每组 A–10 加侍从、骑士、王后、国王。做法：带着问题洗牌、切牌，按牌阵摆出几张——单张；三张（过去 / 现在 / 未来，或现状 / 阻碍 / 建议）；凯尔特十字 10 张。每个位置有含义；牌翻开时倒置就是逆位，读作受阻、减弱或反向（各家不同，有人不用逆位）。牌本身<b>不分吉凶</b>，由读牌人结合位置综合。本站目前只用 22 张大牌、单张抽取。</div>
  </div>
</section>

<section id="quant">
  <h2>2 用数据量化：好消息与坏消息</h2>
  <p class="en">Quantifying how each tradition handles good and bad news — credible yet acceptable</p>
  <h3>2.1 已经算出来的</h3>
  <figure>
    <h4>图 1　两寺百签的吉凶分布</h4>
    <div class="legend">{legend1}</div>
    {fig1}
    <figcaption>两寺用同一套签诗，凶签都是 {kyo_s} 支，大吉 {senso['大吉']} 对 {kiyoc['大吉']}。三成凶签说明这套签<b>认真地给坏消息</b>：这是它「可信」的来源。</figcaption>
    <details><summary>数据表</summary><table><thead><tr><th>等级</th><th>浅草寺</th><th>清水寺</th></tr></thead><tbody>{tab1}</tbody></table></details>
  </figure>
  <figure>
    <h4>图 2　同一首诗，两种判定</h4>
    <div class="tbl"><table><thead><tr><th>签号</th><th>浅草寺</th><th>清水寺</th><th>签诗（浅草寺本）</th></tr></thead><tbody>{diff_tab}</tbody></table></div>
    <figcaption>能比较的 3 首里，浅草寺都给了更高一级。样本太少，不能下结论，但值得拿其他签本（如 1772 年本）再核一次。</figcaption>
  </figure>
  <figure>
    <h4>图 3　清水寺古注逐条：凶签里也有好话<span class="tag">粗估</span></h4>
    <div class="legend">{legend3}</div>
    {fig3}
    <figcaption>凶签的古注里约 {bad_g:.0f}% 的条目仍是好话，例如「病人長引くとも命にさわりなし」（病会拖但无性命之忧）、「天道を信じ、八幡をいのりてよし」（信天道、向八幡祈祷就好）。这是「可接受」的来源：总判是凶，具体事项里留着退路。另外 {rit['all']}/{lots['all']} 首签（不分吉凶）都写了祈祷之类的补救，可见补救是常规写法，不是专给凶签的。</figcaption>
    <details><summary>数据表与方法</summary><table><thead><tr><th></th>{"".join(f"<th>{k}</th>" for k in lkeys)}</tr></thead><tbody>{tab3}</tbody></table>
      <p>按关键词判断每一条古注（第一句总述不算）：含「よし、叶う、来る、勝つ、本ぷく……」记好话，含「がたし、あしし、来らず、負け、むつかし……」记坏话。规则会误判，定稿前两人各标一遍，算一致性。</p></details>
  </figure>
  <div class="say"><b>台南解析的写法</b>　第二十九签：「{e(cn29['reading_src'][0])}」——困难被写成磨炼。台南签不给等级，缓冲直接写在解析的语气里。</div>

  <h3>2.2 统一的吉凶指数：能不能给每个传统打分？</h3>
  <p>能，但要分两种情况，并保留各传统自己的等级，只是另加一把共同的尺子（−2 到 +2）做横向比较：</p>
  <div class="tbl"><table><thead><tr><th>传统</th><th>原有等级</th><th>怎样放到 −2…+2</th></tr></thead><tbody>
    <tr><th>浅草寺、清水寺</th><td>七级</td><td>大吉 +2，吉 +1，半吉、小吉 +0.5，末小吉、末吉 0，凶 −2；另做「凶 −1」和末吉、末小吉换序的版本，看结论稳不稳（敏感性分析）</td></tr>
    <tr><th>有等级的中国签</th><td>上上、上吉、中吉、中平、下下等</td><td>上上 +2 … 中平 0 … 下下 −2。大模型给你「上上签」时，先查它说的是哪套签：我们用的台南六十甲子签版本没有等级这一栏，机器很容易把关帝签、观音灵签这类有等级的签系套过来。这个现象本身就能讲：机器会把不同传统压成同一把尺子</td></tr>
    <tr><th>台南六十甲子签</th><td>无</td><td>两人按白话解析各自打分，算一致性（加权 κ），分歧讨论后定稿</td></tr>
    <tr><th>塔罗</th><td>无</td><td>单位 = 牌 × 正逆位（大牌 44 个，整副 156 个），两人按 Waite 原书牌义打分；常见的「是 / 否塔罗」对照表可作第二套编码</td></tr>
    <tr><th>机器</th><td>—</td><td>让情感模型或大模型也打一遍，当第三位标注者：机器和人对吉凶的判断有多一致，本身就是一个发现</td></tr>
  </tbody></table></div>
  <p><b>要算的指标：</b></p>
  <ul>
    <li><b>坏消息率</b>：得分 ≤ −1 的比例；<b>好消息率</b>：≥ +1 的比例；平均分。</li>
    <li><b>熵</b>：分布越分散，越「说不准」；越集中，越「笃定」。</li>
    <li><b>缓冲率</b>：坏结果里附带退路（等待、谨慎、祈祷、后吉）的比例——图 3 的方法推广到台南解析和塔罗牌义。</li>
    <li><b>牌阵的平均效应</b>：塔罗一次抽三张、取平均，极端结果会变少（方差约降为三分之一）。用编码后的分数直接模拟单张和三张牌阵的分布，就能量化「牌阵天然把话说得更缓」。</li>
    <li><b>程序上的缓冲</b>（定性）：掷筊不认可可以重抽<span class="tag v">待核</span>；凶签可以系在签架上；塔罗靠位置互相平衡。</li>
  </ul>

  <h3>2.3 现有材料够不够？</h3>
  <div class="tbl"><table><thead><tr><th>材料</th><th>有没有等级</th><th>够不够、怎么补</th></tr></thead><tbody>
    <tr><th>浅草寺 100</th><td>有，七级</td><td>够</td></tr>
    <tr><th>清水寺 100</th><td>有，另有逐项古注</td><td>够；古注还能算缓冲率</td></tr>
    <tr><th>伏见稻荷 31</th><td>原始数据在你 Mac 上，待查</td><td>若有等级，可作日本的第三个点，样本小</td></tr>
    <tr><th>台南六十甲子 60</th><td>无；有解析和卦头故事</td><td>需人工打分（约 1–2 小时 / 人）</td></tr>
    <tr><th>台南其余 7 套、黄大仙 100</th><td>待查原始数据（来源页说黄大仙存有吉凶）</td><td>若有等级，正好补上「有等级的中国签」</td></tr>
    <tr><th>塔罗 22 大牌</th><td>无</td><td>需打分 44 个单位；要讲牌阵和花色，扩到 78 张</td></tr>
    <tr><th>人的真实反应</th><td>无</td><td>小问卷（见 2.4）</td></tr>
  </tbody></table></div>
  <div class="say"><b>结论</b>　日本这一侧，判词数据已经够；中国侧和塔罗缺的是「等级」，要靠编码补上。编码过程（双人标注、一致性、分歧讨论）本身就是数字人文的方法亮点，在汇报里要讲。</div>

  <h3>2.4 可接受度的实证：一个小问卷</h3>
  <p>找 20 人以上，每人看三张「坏」结果：一支凶签、一首台南难签、一张逆位塔罗。每张先打两个分（1–5）：「你信几分」「看完心里能接受几分」；再给他们看这张签附带的补救语句，重打一次。补救让接受度提高了多少、哪个传统提高最多，就是「可接受」的直接证据。</p>
</section>

<section id="algo">
  <h2>3 「算法」的演变与地区差异</h2>
  <p class="en">How the divination “algorithm” evolved and varies across regions</p>
  <p>把每种占卜看成一套步骤：随机 → 确认 → 取文本 → 解读 → 处理坏结果。各地在每一步做法不同，我们的网站也是同一套步骤的数字版。</p>
  <div class="tbl"><table><thead><tr><th>步骤</th><th>台湾庙宇</th><th>日本寺社</th><th>塔罗</th><th>本网站</th></tr></thead><tbody>
    <tr><th>随机</th><td>摇签筒落下一支</td><td>摇六角签筒，从小孔摇出签棍</td><td>洗牌、切牌</td><td><code>crypto.getRandomValues</code> 均匀随机</td></tr>
    <tr><th>确认</th><td>掷筊，得圣杯才算，不认可就重抽<span class="tag v">待核</span></td><td>无</td><td>无</td><td>「一事一签」：同日同人同问得同一支，对应「一事不二问」</td></tr>
    <tr><th>取文本</th><td>按号取签诗</td><td>按号从抽屉取签纸</td><td>翻开看牌面</td><td>按号取记录</td></tr>
    <tr><th>文本结构</th><td>七言诗 + 卦头故事 + 解析</td><td>五言汉诗 + 吉凶 + 逐项判断</td><td>牌名、图像、正逆位牌义</td><td>原文、来源解析、项目短解分开标注</td></tr>
    <tr><th>谁来解读</th><td>解签人、庙方解析</td><td>签纸说明、古注</td><td>读牌人</td><td>分类器选栏目，排序器挑短解</td></tr>
    <tr><th>坏结果</th><td>给等待、化解的建议</td><td>系在签架上留下坏运</td><td>读作阻碍与提醒</td><td>可系签架；短解语气与吉凶一致</td></tr>
    <tr><th>现代形态</th><td>政府开放资料（台南市民政局）、线上抽签</td><td>自动售签机、多语签纸</td><td>牌阵 App</td><td>本站；以及会给任何问题「上上签」的大模型</td></tr>
  </tbody></table></div>
  <h3>演变的几个节点<span class="tag v">全部待核</span></h3>
  <ul>
    <li>宋代：杭州上天竺寺一带的《天竺灵签》是较早的印本灵签之一。</li>
    <li>日本：观音签被归于平安时代的元三大师（良源）；江户时代有刻本签书流通（README 列了 1772 年本）；明治神佛分离后，神社发展出自己的签。</li>
    <li>塔罗：15 世纪北意大利的纸牌游戏 → 1781 年法国的 Court de Gébelin 赋予它神秘学解释 → 1909 年 RWS 版（Pamela Colman Smith 绘图、A. E. Waite 撰文）定下今天最常见的画面 → 20 世纪转向心理学式解读。</li>
    <li>今天：解读者从解签人、古注、印在签纸上的说明，一路变成算法和大模型。</li>
  </ul>
  <h3>问的事变了：数据上的一个对照<span class="tag">粗估</span></h3>
  <figure>
    <h4>图 4　清水寺古注谈到各类事项的签数（共 {nw} 首有古注）</h4>
    {fig4}
    <figcaption>古注几乎每首都谈病、出行、争执、等的人、失物，却几乎不谈读书（{dict(topic_n)['学问']} 首）和恋爱（{dict(topic_n)['恋爱']} 首）。我们的分类器用的栏目——学业、求职、人际、感情——恰恰是今天学生最常问的。占卜的「问题清单」随社会改变，这也是算法演变的一部分。</figcaption>
  </figure>
</section>

<section id="clf">
  <h2>4 问题分类器怎么工作</h2>
  <p class="en">How the question classifier works</p>
  <div class="warn">先澄清：它<b>不是预训练大模型</b>，是我们用 150 句示例问题从零训练的小模型（逻辑回归）。参数导出成 JSON，在浏览器里计算，不联网。它<b>只决定按哪一栏解读</b>（学业、求职、人际、感情、通用），不改变抽中哪支签。</div>
  <ol class="steps">
    <li><b>归一</b>：NFKC → 小写 → 繁体、日文新字体逐字转成简体（OpenCC 生成的单字表）→ 去标点。</li>
    <li><b>特征</b>：字符 1–3 gram 的 TF-IDF（1833 维），加 4 个团队词表的计数特征。</li>
    <li><b>模型</b>：逻辑回归（类别均衡，C = 3，按组交叉验证选出），输出五个栏目的概率。</li>
    <li><b>低置信度</b>：最高概率低于 0.2 时按「通用」解读，用户随时可以手动改栏目。</li>
    <li><b>短解排序</b>：对候选短解算 5 个特征（栏目匹配、主题重合、是否专属本签、与原文的字面相似度、吉凶语气冲突），加权取最高分；权重目前手设，标注满 60 行再训练。</li>
  </ol>
  <h3>评估（按组 5 折交叉验证）</h3>
  <div class="tbl"><table><thead><tr><th>方法</th><th>准确率</th></tr></thead><tbody>
    <tr><td>只用字符 n-gram</td><td>0.447</td></tr><tr><td>关键词词表基线</td><td>0.807</td></tr><tr><td>n-gram + 词表特征（网站在用）</td><td>0.840</td></tr>
  </tbody></table></div>
  <ul>
    <li>只有第一行是干净的估计：词表是看着训练句写的，后两行偏乐观。训练句是示例，需要换成真实问题。</li>
    <li>典型错例：「跟女朋友吵架了」被分到人际；「国考能上岸吗」被分到学业——这两对边界本身就模糊。</li>
    <li>排序器：26 行示例标注，比「只按栏目挑」的 top-1 合适率 0.667 高到 0.833，只有 6 组，不能当结论。</li>
  </ul>
  <div class="say"><b>汇报里一句话讲法</b>　分类器把你的问题归到一个栏目，就像日本签纸上分「学问、恋爱、待人」各项、台湾解签人先问「你问什么事」——它做的是解签人的第一步，而且我们把它的不确定性和错误都摆出来了。</div>
  <p><b>怎么改进：</b>收一批真实问题（问卷顺便收）→ 冻结词表 → 用没见过的新问题测试，只报这个数；有余力再和中文句向量模型（如 bge-small-zh）比一比。</p>
</section>

<section id="insight">
  <h2>5 其他洞见</h2>
  <p class="en">Other insights</p>
  <ul>
    <li><b>卦头故事是一部民间历史百科。</b>台南六十甲子签挂着 {stories} 条历史与戏曲故事。按出处（三国、包公案、薛仁贵……）、朝代、人物类型标注，就能看出台湾民间用哪些英雄来谈命运。这是大模型编不出来的部分。</li>
    <li><b>同一首诗，两种命运。</b>{len(diff_rows)} 首签在两寺吉凶不同（图 2），是「判词由寺方决定」的直接证据。</li>
    <li><b>数字化的仪式留下了什么。</b>签架和记录页保留了「系签」和「回看」，丢掉了寺庙空间、香火钱和掷筊的那一刻。汇报时可以坦白地讲这个取舍。</li>
    <li><b>机器是最新一层解读者。</b>大模型给的「上上签」把不同传统压成一种口吻；本站把机器写的话标成「项目短解」，和原文、来源解析分开，用户能看出哪句是谁说的。</li>
  </ul>
</section>

<section id="improve">
  <h2>6 改进清单（按优先级）</h2>
  <p class="en">What to improve next</p>
  <div class="tbl"><table><thead><tr><th>#</th><th>做什么</th><th>工作量</th><th>换来什么</th></tr></thead><tbody>
    <tr><td>1</td><td>台南 60 首 + 塔罗 44 个单位，两人各打吉凶分；算 κ 和第 2.2 节的指标；网站加一页「好消息与坏消息」</td><td>每人 2–3 小时；建页我来做</td><td>海报主图；回答「各传统怎样处理坏消息」</td></tr>
    <tr><td>2</td><td>小问卷：可信度与接受度，顺便收真实问题</td><td>发出到回收约 1 天</td><td>「可接受」的直接证据；分类器的新测试集</td></tr>
    <tr><td>3</td><td>查 Mac 上的原始数据：黄大仙、台南其余 7 套、伏见稻荷有没有等级</td><td>半小时</td><td>补上有等级的中国签</td></tr>
    <tr><td>4</td><td>卦头故事标注（60 行，我可以先预填建议）</td><td>2 小时</td><td>文化深度最强的一张图</td></tr>
    <tr><td>5</td><td>把图 3 的规则粗估改成人工标注</td><td>2 小时</td><td>缓冲率变成可靠数字</td></tr>
    <tr><td>6</td><td>找数字化的《天竺灵签》，做三方对照（哪怕 10 首）</td><td>视能否找到文本</td><td>「一首诗的旅程」个案</td></tr>
  </tbody></table></div>
</section>

<section id="show">
  <h2>7 汇报与海报怎么排</h2>
  <p class="en">Presentation and poster</p>
  <h3>汇报（约 9 分钟）</h3>
  <div class="tbl"><table><thead><tr><th>时间</th><th>内容</th><th>画面</th></tr></thead><tbody>
    <tr><td>0:00–1:00</td><td>请一位同学说一个问题，现场三路同抽</td><td>网站抽签页</td></tr>
    <tr><td>1:00–2:00</td><td>问题与主张：可信与可接受；大模型的「上上签」</td><td>一页大字</td></tr>
    <tr><td>2:00–4:00</td><td>数据：三成凶签、四首判定不同、凶签里的好话、统一吉凶指数</td><td>图 1–3 与指数对比图</td></tr>
    <tr><td>4:00–5:30</td><td>算法对照表；问的事变了</td><td>第 3 节的表和图 4</td></tr>
    <tr><td>5:30–7:00</td><td>分类器怎么工作，摆出评估与错例</td><td>流程图 + 现场输入一句</td></tr>
    <tr><td>7:00–8:00</td><td>演示：系一支凶签到签架、看两寺异文</td><td>网站</td></tr>
    <tr><td>8:00–9:00</td><td>局限与下一步</td><td>改进清单</td></tr>
  </tbody></table></div>
  <h3>海报布局</h3>
  <div class="poster">
    <div class="wide"><b>标题 + 一句话主张</b>　四个关键数字（三成凶签、51/99 异文、4 首判定不同、凶签里的好话）</div>
    <div><b>背景</b>　三张传统卡片：签筒、签箱、牌阵，各一句流程</div>
    <div class="main"><b>主图</b>　统一吉凶指数：三种传统的分布并排（坏消息率、缓冲率标在图上）</div>
    <div><b>算法对照表</b>　随机 → 确认 → 取文本 → 解读 → 坏结果</div>
    <div><b>问的事变了</b>　图 4</div>
    <div><b>分类器</b>　五步流程 + 评估一行字</div>
    <div class="wide"><b>方法与来源</b>　语料、编码方法、一致性；局限　·　二维码：网站 <code>#demo</code></div>
  </div>
  <h3>一定要强调的三点</h3>
  <ol>
    <li>我们<b>量化</b>了各传统怎样给坏消息、又怎样给坏消息留余地（可信 vs 可接受）。</li>
    <li>占卜一直是一套<b>算法</b>：随机、确认、解读各地不同；今天机器接过了解读者的位置。</li>
    <li>我们的分类器是<b>透明的小模型</b>：只选栏目、不改签；评估和错例都公开。</li>
  </ol>
</section>

<section id="verify">
  <h2>8 待核事实</h2>
  <p class="en">Facts to verify before presenting</p>
  <ul>
    <li>浅草寺七个等级的官方排序（末小吉与末吉谁高）。</li>
    <li>观音签归于元三大师（良源）的说法，以及与《天竺灵签》的渊源；README 里 1772 年签本的出处。</li>
    <li>台湾掷筊确认的具体规矩（需要几次圣杯、不认可时怎样重抽）。</li>
    <li>Court de Gébelin（1781）与 RWS（1909，Pamela Colman Smith、A. E. Waite）的年份与分工。</li>
    <li>明治神佛分离对神社签的影响。</li>
    <li>可以直接说的数字：两寺凶签各 {kyo_s}、{kyo_k} 支，{s['differ']}/{s['compared']} 首有异文，{len(diff_rows)} 首判定不同——这些是我们数出来的。</li>
  </ul>
</section>
</main>
</div>
</body>
</html>
"""
OUT.write_text(page, encoding="utf-8")
print(f"{OUT.relative_to(ROOT)}  {len(page) // 1024} KB")
