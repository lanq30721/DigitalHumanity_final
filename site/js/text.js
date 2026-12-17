// 文本归一：分类器、短解排序和异文比对共用。
// 必须与 training/train_intent.py 的 preprocess()、tools/build_site.py 的 norm() 一致。

let MAP = null;

export async function loadNormMap(url = 'data/norm_char_map.json') {
  if (!MAP) MAP = await (await fetch(url, { cache: 'no-cache' })).json();
  return MAP;
}

export function setNormMap(map) { MAP = map; }

// 旧 WebView（Chrome 61）不支持 \p{…}：退回到常见标点、符号与空白区段。
const DROP = (() => {
  try { return new RegExp('^[\\p{P}\\p{S}\\p{Z}\\p{C}\\s]$', 'u'); }
  catch { return /^[\s!-\/:-@[-`{-~\u00a0-\u00bf\u2000-\u206f\u2e00-\u2e7f\u3000-\u303f\ufe30-\ufe4f\uff00-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff65\ufff0-\uffff]$/; }
})();

// NFKC → 小写 → 逐字字形归一（繁/新字体 → 简体）
export function norm(text) {
  const t = (text || '').normalize('NFKC').toLowerCase();
  let out = '';
  for (const ch of t) out += (MAP && MAP[ch]) || ch;
  return out;
}

// 分类器用：在 norm 之后去掉空白、标点、符号和控制字符
export function preprocess(text) {
  let out = '';
  for (const ch of norm(text)) if (!DROP.test(ch)) out += ch;
  return out;
}

// 字符 n-gram（按码位切，和 Python 的 str 下标一致）
export function charNgrams(s, minN, maxN) {
  const cs = Array.from(s);
  const grams = [];
  for (let n = minN; n <= Math.min(maxN, cs.length); n++) {
    for (let i = 0; i + n <= cs.length; i++) grams.push(cs.slice(i, i + n).join(''));
  }
  return grams;
}
