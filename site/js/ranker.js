// 模型二：短解排序。给「抽到的记录 × 问题栏目」挑一条项目短解，并给出可展示的打分依据。
// 特征与 training/train_ranker.py 的 features() 一一对应；权重来自 site/models/ranker.json。
import { preprocess, charNgrams } from './text.js';

export const FEATURES = ['cat', 'tag', 'bind', 'sim', 'conflict'];
export const FEATURE_LABEL = {
  cat: '栏目匹配', tag: '主题重合', bind: '专属本签', sim: '字面相近', conflict: '吉凶语气冲突',
};

export function recordTags(rec, orient) {
  if (rec.system === 'tarot') return orient === 'rev' ? rec.tags_rev : rec.tags_up;
  return rec.tags || [];
}

export function recordText(rec) {
  if (rec.system === 'tarot') return rec.name_zh;
  return [...(rec.lines || []), ...(rec.reading_src || [])].join('');
}

function bag(s) {
  const m = new Map();
  for (const g of charNgrams(preprocess(s), 2, 2)) m.set(g, (m.get(g) || 0) + 1);
  return m;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) { na += v * v; if (b.has(k)) dot += v * b.get(k); }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function eligible(rec, orient, item) {
  if (item.record_id && item.record_id !== rec.id) return false;
  if (item.orientation && item.orientation !== orient) return false;
  return true;
}

export function features(rec, orient, category, item, recBag) {
  const general = category === '其他' || category === '通用';
  const cat = general ? (item.label === '通用' ? 1 : 0)
    : (item.label === category ? 1 : item.label === '通用' ? 0.5 : 0);
  const rt = new Set(recordTags(rec, orient));
  const it = item.theme_tags || [];
  const tag = it.length ? it.filter(t => rt.has(t)).length / it.length : 0;
  const bind = item.record_id === rec.id ? 1 : 0;
  const sim = cosine(recBag || bag(recordText(rec)), bag(item.text_zh + item.basis));
  const conflict = (rec.tone || 0) < 0 && it.includes('顺遂') ? 1 : 0;
  return { cat, tag, bind, sim, conflict };
}

export class Ranker {
  constructor(model, library) {
    this.model = model;
    this.items = library.items;
    this.notes = library.notes || [];
  }

  static async load(modelUrl = 'models/ranker.json', libUrl = 'data/interpretations.json') {
    const [m, lib] = await Promise.all([fetch(modelUrl, { cache: 'no-cache' }).then(r => r.json()), fetch(libUrl, { cache: 'no-cache' }).then(r => r.json())]);
    return new Ranker(m, lib);
  }

  score(f) {
    const { w, bias } = this.model;
    return FEATURES.reduce((s, k) => s + (w[k] || 0) * f[k], bias || 0);
  }

  // 返回 { item, score, feats, contrib, alternatives }，没有可用条目时返回 null
  select(rec, orient, category, k = 3) {
    const recBag = bag(recordText(rec));
    const ranked = this.items
      .filter(it => eligible(rec, orient, it))
      .map(it => {
        const feats = features(rec, orient, category, it, recBag);
        return { item: it, feats, score: this.score(feats) };
      })
      .sort((a, b) => b.score - a.score);
    if (!ranked.length) return null;
    const top = ranked[0];
    const contrib = FEATURES.map(f => ({ f, label: FEATURE_LABEL[f], v: top.feats[f], c: (this.model.w[f] || 0) * top.feats[f] }))
      .filter(x => x.v);
    return { ...top, contrib, alternatives: ranked.slice(1, k) };
  }

  // 绑定本签/本牌的面向说明（查表，不排序）
  note(rec, orient) {
    return this.notes.find(n => n.record_id === rec.id && (!n.orientation || n.orientation === orient)) || null;
  }
}
