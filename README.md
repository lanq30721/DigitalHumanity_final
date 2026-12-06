# Cyber Divination · 仰观寰宇，展望当下

带着同一个问题，抽一支中国灵签（台南六十甲子签）、一张日本御神签（浅草寺观音百签）和一张塔罗（RWS 大阿尔卡那），比较三种传统怎么回答；再看浅草寺与清水寺同一套百签的异文。数字人文课程作业，纯静态网站，运行时不请求外部接口。

方案建议与技术指导见 [docs/方案建议.md](docs/方案建议.md)。

## 目录

```
site/        网站本体（直接部署这个目录）
  data/      抽取池、点位、短解库、异文对照（部分由 tools/build_site.py 生成）
  models/    问题分类器与短解排序器的参数
  js/ css/   页面逻辑与样式
tools/       导出与校验、主题标注工具（tools/annotate/）、标注合并、底图生成
training/    两个模型的标注数据、训练与核对脚本、评估报告
docs/        方案建议
```

## 运行

语料和图片不在本仓库里，放在项目目录 `赛博占卜/data` 与 `赛博占卜/asset`。把本仓库克隆到项目目录下（例如 `赛博占卜/web`），然后：

```bash
python3 tools/build_site.py --src .. --assets
```

```bash
cd site && python3 -m http.server 8000
```

打开 http://localhost:8000 ；固定示范在 `#demo`。

## 训练

```bash
pip install scikit-learn
python3 training/train_intent.py
node training/parity_test.mjs
python3 training/train_ranker.py
```

## 来源

台南市民政局签诗解析（开放资料）、浅草寺观音百签（ludobench 校合本，公有领域）、清水寺签文（nagomeru 转录）、RWS 1909 牌图（公版）与牌义（tarot-rws-dataset，CC BY 4.0）、Natural Earth 底图（公有领域）、自然资源部标准地图（审图号 GS(2016)2923号）、lunar-javascript（MIT）。详见网站「来源」页。
