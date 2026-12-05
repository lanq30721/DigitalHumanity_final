// 模型一：问题分类器的浏览器推理。参数来自 site/models/intent.json（training/train_intent.py 导出）。
import { preprocess, charNgrams } from './text.js';

export class IntentModel {
  constructor(m) {
    this.m = m;
    this.nFeat = m.idf.length;
    this.lexWords = m.lexicon ? m.lexicon.classes.map(c => m.lexicon.words[c]) : [];
  }

  static async load(url = 'models/intent.json') {
    return new IntentModel(await (await fetch(url, { cache: 'no-cache' })).json());
  }

  // 返回各类概率（与 classes 同序）；空输入返回 null
  proba(text) {
    const { m } = this;
    const s = preprocess(text);
    if (!s) return null;
    // 1) TF-IDF：词频 → 1+ln(tf) → ×idf → l2 归一
    const tf = new Map();
    for (const g of charNgrams(s, m.ngram_range[0], m.ngram_range[1])) {
      const j = m.vocab[g];
      if (j !== undefined) tf.set(j, (tf.get(j) || 0) + 1);
    }
    const x = new Map();
    let ss = 0;
    for (const [j, c] of tf) {
      const v = (m.sublinear_tf ? 1 + Math.log(c) : c) * m.idf[j];
      x.set(j, v);
      ss += v * v;
    }
    const nrm = Math.sqrt(ss) || 1;
    // 2) 词表计数特征（接在 TF-IDF 之后，不参与 l2 归一）
    const lex = this.lexWords.map(ws => ws.reduce((a, w) => a + (s.includes(w) ? 1 : 0), 0) * m.lexicon.weight);
    // 3) 线性层 + softmax
    const z = m.coef.map((w, k) => {
      let t = m.intercept[k];
      for (const [j, v] of x) t += w[j] * v / nrm;
      lex.forEach((v, i) => { t += w[this.nFeat + i] * v; });
      return t;
    });
    const mx = Math.max(...z);
    const e = z.map(v => Math.exp(v - mx));
    const sum = e.reduce((a, b) => a + b, 0);
    return e.map(v => v / sum);
  }

  // 返回 { label, display, p, ranked:[{label,p}], fallback:boolean }
  predict(text) {
    const { m } = this;
    const p = this.proba(text);
    const show = l => (m.display && m.display[l]) || l;
    if (!p) return { label: m.fallback, display: show(m.fallback), p: null, ranked: [], fallback: true, empty: true };
    const ranked = m.classes.map((l, i) => ({ label: l, display: show(l), p: p[i] })).sort((a, b) => b.p - a.p);
    const top = ranked[0];
    const low = top.p < m.threshold;
    const label = low ? m.fallback : top.label;
    return { label, display: show(label), p: top.p, ranked, fallback: low, empty: false };
  }
}
