// 赛博占卜 · 页面逻辑。纯静态：所有数据和模型参数都从同源 JSON 读取，运行时不请求外部接口。
import { loadNormMap, norm } from './text.js';
import { IntentModel } from './intent.js';
import { Ranker } from './ranker.js';
import { draw } from './draw.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (url, tries = 2) => {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}（${r.status}）`);
    return await r.json();
  } catch (e) {
    if (tries > 1) { await new Promise(res => setTimeout(res, 400)); return getJSON(url, tries - 1); }
    throw e;
  }
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(res => setTimeout(res, reduced() ? 0 : ms));

const ORDER = ['cn', 'jp', 'tarot'];
const SYS = {
  cn: { trad: '中国灵签', rite: 'tube', verb: '摇签筒' },
  jp: { trad: '日本御神签', rite: 'box', verb: '摇签箱' },
  tarot: { trad: '塔罗', rite: 'ball', verb: '触碰水晶球' },
};
const CATS = ['学业', '求职', '人际', '感情', '其他'];
const catLabel = c => (c === '其他' ? '通用' : c);
const KIND = { draw: '可抽签', reading: '可按号阅读', demo: '互动演示', info: '文化点位', pending: '待定位' };
const VIEWS = ['ask', 'draw', 'result', 'explore', 'variants', 'sources'];
const PANELS = { explore: 0, 'explore-jp': 1, 'explore-ball': 2 };

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const DIG = '〇一二三四五六七八九';
function cnNum(n) {
  if (n === 100) return '一百';
  if (n < 10) return DIG[n];
  const t = Math.floor(n / 10), u = n % 10;
  return (t > 1 ? DIG[t] : '') + '十' + (u ? DIG[u] : '');
}
function roman(n) {
  if (!n) return '0';
  const m = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of m) while (n >= v) { s += r; n -= v; }
  return s;
}

// ---------------------------------------------------------------------------
// 状态（只在内存里）
// ---------------------------------------------------------------------------
const S = {
  data: null, intent: null, ranker: null, sites: null,
  map: null, kiyo: null, variants: null, corpora: null,
  date: todayStr(), name: '', birth: '', hour: '', seed: true,
  question: '', pred: null, category: '其他', catAuto: true,
  pending: [], drawn: null, results: {}, round: 0, demo: false, rack: [],
  varSel: 1, place: 'tokyo', region: 'tainan', panel: 0, tarotStage: 'idle', tarotDraw: null,
};

// ---------------------------------------------------------------------------
// 历法（lunar-javascript，本地文件，按需加载）
// ---------------------------------------------------------------------------
let lunarReady = null;
function loadLunar() {
  if (!lunarReady) {
    lunarReady = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/lunar.js';
      s.onload = () => res(window.Solar);
      s.onerror = rej;
      document.head.append(s);
    }).catch(() => null);
  }
  return lunarReady;
}
function ymd(str) { const [y, m, d] = str.split('-').map(Number); return { y, m, d }; }
function lunarLine(dateStr) {
  if (!window.Solar || !dateStr) return '';
  const { y, m, d } = ymd(dateStr);
  const l = window.Solar.fromYmd(y, m, d).getLunar();
  return `农历${l.getMonthInChinese()}月${l.getDayInChinese()} · ${l.getYearInGanZhi()}年 ${l.getMonthInGanZhi()}月 ${l.getDayInGanZhi()}日`;
}
function baziLine() {
  if (!window.Solar || !S.birth) return '';
  const { y, m, d } = ymd(S.birth);
  const hasHour = S.hour !== '';
  const ec = window.Solar.fromYmdHms(y, m, d, hasHour ? Number(S.hour) : 0, 0, 0).getLunar().getEightChar();
  return hasHour ? `八字 ${ec.getYear()} ${ec.getMonth()} ${ec.getDay()} ${ec.getTime()}`
    : `三柱 ${ec.getYear()} ${ec.getMonth()} ${ec.getDay()}（未填时辰）`;
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------
async function boot() {
  $('#f-date').value = S.date;
  bindAsk();
  bindDraw();
  bindResult();
  bindExplore();
  window.addEventListener('hashchange', route);
  try {
    const [pools, , intent, ranker, sites] = await Promise.all([
      getJSON('data/draw-pools.json'), loadNormMap(), IntentModel.load(), Ranker.load(), getJSON('data/sites.json'),
    ]);
    S.data = pools; S.intent = intent; S.ranker = ranker; S.sites = sites;
  } catch (e) {
    const f = $('#fatal');
    f.hidden = false;
    f.textContent = `缺少数据文件 ${e.message}。请在仓库根目录运行 python3 tools/build_site.py --src <赛博占卜目录>，再用 python3 -m http.server 打开 site/。`;
    return;
  }
  loadLunar().then(() => { updateLunar(); if (document.body.dataset.view === 'result') renderResult(); });
  classify();
  route();
}

function route() {
  let v = location.hash.slice(1) || 'ask';
  if (v === 'demo' && S.data) { showDemo(); return; } // 可直接打开的示范：…/#demo
  if (v in PANELS) { S.panel = PANELS[v]; v = 'explore'; }
  if (!VIEWS.includes(v)) v = 'ask';
  if (v === 'draw' && !S.pending.length) { location.replace('#ask'); return; }
  document.body.dataset.view = v;
  $$('.view').forEach(el => el.classList.toggle('on', el.dataset.view === v));
  $$('.top nav a').forEach(a => {
    const cur = a.getAttribute('href') === `#${v}` || (v === 'draw' || v === 'result') && a.getAttribute('href') === '#ask';
    a.setAttribute('aria-current', cur ? 'page' : 'false');
  });
  window.scrollTo(0, 0);
  if (!S.data) return;
  ({ draw: renderDraw, result: renderResult, explore: renderExplore, variants: renderVariants, sources: renderSources })[v]?.();
}

// ---------------------------------------------------------------------------
// P2 · 输入页
// ---------------------------------------------------------------------------
function updateLunar() { $('#lunar').textContent = lunarLine(S.date); }

let tq = 0;
function bindAsk() {
  const f = $('#ask-form');
  $('#f-date').addEventListener('change', e => { S.date = e.target.value || todayStr(); updateLunar(); });
  $('#f-q').addEventListener('input', e => { S.question = e.target.value; clearTimeout(tq); tq = setTimeout(classify, 120); });
  $('#f-name').addEventListener('input', e => { S.name = e.target.value; });
  $('#f-birth').addEventListener('change', e => { S.birth = e.target.value; loadLunar(); });
  $('#f-hour').addEventListener('change', e => { S.hour = e.target.value; });
  $('#f-seed').addEventListener('change', e => { S.seed = e.target.checked; });
  f.addEventListener('submit', e => { e.preventDefault(); startDraw(ORDER); });
  $('#b-one').addEventListener('click', e => {
    const p = $('#pick');
    p.hidden = !p.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!p.hidden));
  });
  $('#pick').addEventListener('click', e => {
    const t = e.target.closest('[data-sys]');
    if (!t) return;
    const sys = t.dataset.sys === 'random' ? ORDER[Math.floor(Math.random() * 3)] : t.dataset.sys;
    startDraw([sys]);
  });
  $('#reader').addEventListener('click', e => {
    const c = e.target.closest('[data-cat]');
    if (!c) return;
    if (c.dataset.cat === 'auto') { S.catAuto = true; classify(); return; }
    S.category = c.dataset.cat; S.catAuto = false; renderReader();
  });
  $('#b-demo').addEventListener('click', showDemo);
}

function classify() {
  if (!S.intent) return;
  S.pred = S.intent.predict(S.question);
  if (S.catAuto) S.category = S.pred.label;
  renderReader();
}

function catChips(selected, probs, extra = '') {
  return CATS.map(c => {
    const p = probs ? probs[c] : null;
    return `<button type="button" class="chip" data-cat="${c}" aria-pressed="${c === selected}">${catLabel(c)}${p != null ? `<span class="pct">${Math.round(p * 100)}%</span><span class="bar" style="width:${(p * 100).toFixed(1)}%"></span>` : ''}</button>`;
  }).join('') + extra;
}

function renderReader() {
  const p = S.pred;
  const probs = p && p.ranked.length ? Object.fromEntries(p.ranked.map(r => [r.label, r.p])) : null;
  let status;
  if (!p || p.empty) status = '还没有问题：按「通用」解读';
  else if (!S.catAuto) status = `已手动选「${catLabel(S.category)}」`;
  else if (p.fallback) status = `把握不大（最高 ${Math.round(p.p * 100)}%），按「通用」解读`;
  else status = `读作「${p.display}」`;
  $('#reader').innerHTML = `<div class="reader-top"><span>机器读题 · <b>${esc(status)}</b></span><span>点选可改</span></div>
    <div class="chips" role="group" aria-label="问题栏目">${catChips(S.category, probs, S.catAuto ? '' : '<button type="button" class="chip auto" data-cat="auto">交给模型</button>')}</div>`;
}

// ---------------------------------------------------------------------------
// 抽签
// ---------------------------------------------------------------------------
function computeDraw(sys) {
  const pool = S.data.pools[sys];
  const personal = S.seed && (S.name.trim() || S.birth);
  const seedParts = personal ? [S.date, S.name.trim(), S.birth, S.hour, norm(S.question.trim()), sys, S.round] : null;
  const d = draw(pool.records.length, { seedParts, withOrientation: sys === 'tarot' });
  return { sys, rec: pool.records[d.index], orient: d.orient, code: d.code, seeded: !!seedParts };
}

function startDraw(systems) {
  S.pending = systems; S.drawn = null; S.demo = false;
  if (location.hash === '#draw') route(); else location.hash = '#draw';
}

const RITE_SVG = {
  tube: `<svg viewBox="0 0 120 190" aria-hidden="true">
      <ellipse cx="60" cy="64" rx="31" ry="9" fill="#2b0f0c"/>
      <g fill="#d9c69b" stroke="#8d7442" stroke-width=".6">
        <rect x="38" y="16" width="5" height="70" rx="1.5" transform="rotate(-9 40 70)"/>
        <rect x="47" y="10" width="5" height="74" rx="1.5" transform="rotate(-4 50 70)"/>
        <rect x="67" y="12" width="5" height="72" rx="1.5" transform="rotate(5 70 70)"/>
        <rect x="76" y="18" width="5" height="68" rx="1.5" transform="rotate(10 78 70)"/>
      </g>
      <g class="stick-out"><rect x="56.5" y="6" width="7" height="80" rx="2" fill="#f3e6c1" stroke="#9c7f45" stroke-width=".8"/><rect x="56.5" y="6" width="7" height="12" rx="2" fill="#9b3a2d"/></g>
      <path d="M29 64 v104 a31 9 0 0 0 62 0 v-104 a31 9 0 0 1 -62 0z" fill="#6e2a21"/>
      <path d="M29 64 v104 a31 9 0 0 0 20 8.4 v-104 a31 9 0 0 1 -20 -8.4z" fill="#58201a"/>
      <path d="M82 70 v104" stroke="#8f3b2f" stroke-width="5" opacity=".6"/>
      <rect x="29" y="84" width="62" height="5" fill="#b89b63"/><rect x="29" y="150" width="62" height="5" fill="#b89b63"/>
      <text fill="#eee5d2" font-size="17" text-anchor="middle" font-family="Songti SC, serif"><tspan x="60" y="114">靈</tspan><tspan x="60" y="136">籤</tspan></text>
    </svg>`,
  box: `<svg viewBox="0 0 120 190" aria-hidden="true">
      <g class="stick-out"><rect x="57" y="10" width="6" height="56" rx="1.5" fill="#f6ecd2" stroke="#9c7f45" stroke-width=".8"/></g>
      <path d="M30 46 l30 -14 l30 14 v124 l-30 14 l-30 -14z" fill="#d7b98a"/>
      <path d="M30 46 l30 14 v124 l-30 -14z" fill="#c09c69"/>
      <path d="M60 60 l30 -14 v124 l-30 14z" fill="#e4cb9f"/>
      <path d="M30 46 l30 -14 l30 14 l-30 14z" fill="#ecd9b4" stroke="#b39466" stroke-width=".8"/>
      <ellipse cx="60" cy="46" rx="4" ry="2" fill="#3a2a17"/>
      <text fill="#7a2c22" font-size="14" text-anchor="middle" font-family="Hiragino Mincho ProN, serif"><tspan x="45" y="92">御</tspan><tspan x="45" y="110">神</tspan><tspan x="45" y="128">籤</tspan></text>
      <path d="M30 170 l30 14 l30 -14" fill="none" stroke="#a8875a" stroke-width="1"/>
    </svg>`,
  ball: '<img src="assets/deco/crystal-ball.png" alt="" width="180" height="180">',
};

function renderDraw() {
  const sys = S.pending;
  $('#draw-title').textContent = sys.length > 1 ? '三路同抽' : `抽一${sys[0] === 'tarot' ? '张塔罗' : sys[0] === 'jp' ? '张御神签' : '支灵签'}`;
  $('#draw-q').textContent = S.question.trim() ? `「${S.question.trim()}」` : '没有写问题，也可以抽。';
  $('#altar').innerHTML = sys.map(k => {
    const pool = S.data.pools[k];
    return `<div class="rite ${SYS[k].rite}" data-sys="${k}">
      <div class="rite-obj">${RITE_SVG[SYS[k].rite]}</div>
      <div class="rite-cap">${SYS[k].trad}<small>${esc(pool.name)} · <span class="nw">${pool.count} ${k === 'tarot' ? '张' : '首'}</span></small></div>
      <div class="rite-out" aria-live="polite"></div>
    </div>`;
  }).join('');
  $('#b-shake').hidden = false; $('#b-shake').disabled = false;
  $('#b-open').hidden = true;
  const personal = S.seed && (S.name.trim() || S.birth);
  $('#draw-note').textContent = personal ? '一事一签：同一天、同样的昵称生辰和问题，会抽到同一支签。' : '每次都是均匀随机。';
}

function outLabel(r) {
  const { rec } = r;
  if (r.sys === 'cn') return `第${cnNum(rec.number)}签<small>${esc(rec.stem)} · ${esc(rec.title)}</small>`;
  if (r.sys === 'jp') return `第${cnNum(rec.number)}番 · ${esc(rec.rank)}<small>浅草寺观音百签</small>`;
  return `${roman(rec.number)} · ${esc(rec.name_zh)}<small>${r.orient === 'rev' ? '逆位' : '正位'} · ${esc(rec.name_en)}</small>`;
}

function bindDraw() {
  $('#b-shake').addEventListener('click', async () => {
    const btn = $('#b-shake');
    btn.disabled = true;
    S.drawn = Object.fromEntries(S.pending.map(k => [k, computeDraw(k)]));
    const rites = $$('#altar .rite');
    rites.forEach(el => el.classList.add('shaking'));
    await wait(1150);
    for (const el of rites) {
      el.classList.remove('shaking');
      el.classList.add('done');
      $('.rite-out', el).innerHTML = outLabel(S.drawn[el.dataset.sys]);
      await wait(260);
    }
    btn.hidden = true;
    const open = $('#b-open');
    open.hidden = false;
    open.focus();
  });
  $('#b-open').addEventListener('click', () => {
    S.results = S.drawn;
    location.hash = '#result';
  });
}

function showDemo() {
  const P = S.data.pools;
  S.question = '明天的实习面试我该怎么准备？';
  $('#f-q').value = S.question;
  S.catAuto = true;
  classify();
  S.results = {
    cn: { sys: 'cn', rec: P.cn.records.find(r => r.number === 29), orient: null, code: 'DEMO29' },
    jp: { sys: 'jp', rec: P.jp.records.find(r => r.number === 1), orient: null, code: 'DEMO01' },
    tarot: { sys: 'tarot', rec: P.tarot.records.find(r => r.number === 1), orient: 'up', code: 'DEMO-I' },
  };
  S.demo = true;
  location.hash = '#result';
}

// ---------------------------------------------------------------------------
// 结果
// ---------------------------------------------------------------------------
function bindResult() {
  $('#r-cats').addEventListener('click', e => {
    const c = e.target.closest('[data-cat]');
    if (!c) return;
    S.category = c.dataset.cat; S.catAuto = false;
    renderReader();
    renderResult();
  });
  $('#b-again').addEventListener('click', () => {
    const sys = ORDER.filter(k => S.results[k]);
    S.round += 1;
    startDraw(sys.length ? sys : ORDER);
  });
  $('#slips').addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const r = S.results[t.dataset.sys];
    if (t.dataset.act === 'tie' && r) {
      if (!S.rack.some(x => x.id === r.rec.id)) S.rack.push({ id: r.rec.id, n: r.rec.number, rank: r.rec.rank });
      t.disabled = true; t.textContent = '已系上签架';
      renderRack();
    }
    if (t.dataset.act === 'variant') { S.varSel = Number(t.dataset.n); location.hash = '#variants'; }
  });
}

function sentence(text) {
  const i = text.indexOf('。');
  if (i > 0 && i < text.length - 1) return `<strong>${esc(text.slice(0, i + 1))}</strong>${esc(text.slice(i + 1))}`;
  return esc(text);
}

function diffMark(a, b) {
  // 标出 a 中与 b 逐位不同的字（两句等长时）
  const A = Array.from(a), B = Array.from(b);
  if (A.length !== B.length) return esc(a);
  return A.map((ch, i) => (norm(ch) !== norm(B[i]) ? `<mark>${esc(ch)}</mark>` : esc(ch))).join('');
}

function tagsOf(r) {
  if (r.sys === 'tarot') return r.orient === 'rev' ? r.rec.tags_rev : r.rec.tags_up;
  return r.rec.tags || [];
}

function slipHTML(r) {
  const { rec, sys } = r;
  const pool = S.data.pools[sys];
  const pick = S.ranker.select(rec, r.orient, S.category);
  const note = S.ranker.note(rec, r.orient);
  const tags = tagsOf(r);
  const tagLine = `<p class="tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}${rec.tags_status === 'suggested' ? '<span class="who">主题为预标注，待人工确认</span>' : ''}</p>`;
  let main, focus, basis;

  if (sys === 'cn') {
    const star = rec.has_variant ? '<sup>＊</sup>' : '';
    main = `<div class="slip-main"><div class="seal">第${cnNum(rec.number)}签${star}</div>
      <div class="poem-wrap"><p class="poem" lang="zh-Hant">${rec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p>
      <div class="facts"><span class="big" style="font-size:24px">${esc(rec.stem)}</span><span class="story" lang="zh-Hant">${esc(rec.title)}</span><span>本签系不标吉凶</span></div></div></div>`;
    focus = `${tagLine}<p lang="zh-Hant">${esc(rec.reading_src[0] || '')}</p><p class="who">台南市民政局解析（原文照录）</p>`;
    basis = `<dt>原诗（台南版）</dt><dd class="orig" lang="zh-Hant">${rec.lines.map((l, i) => rec.variant ? diffMark(l, rec.variant.lines[i]) : esc(l)).join('<br>')}</dd>
      ${rec.variant ? `<dt>异文：${esc(rec.variant.source)}</dt><dd class="orig" lang="zh-Hant">${rec.variant.lines.map((l, i) => diffMark(l, rec.lines[i])).join('<br>')}</dd>` : ''}
      <dt>干支与五行方位</dt><dd lang="zh-Hant">${esc(rec.stem)} · ${esc(rec.fortune_note || '')}</dd>
      ${rec.story?.length ? `<dt>卦头故事</dt><dd lang="zh-Hant">${rec.story.map(esc).join('；')}</dd>` : ''}
      <dt>台南市民政局解析</dt><dd lang="zh-Hant">${rec.reading_src.map(esc).join('')}</dd>`;
  } else if (sys === 'jp') {
    const kyo = rec.rank_key === 'kyo';
    main = `<div class="slip-main"><div class="seal">第${cnNum(rec.number)}番</div>
      <div class="poem-wrap"><p class="poem" lang="ja">${rec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p>
      <div class="facts"><span class="big${kyo ? ' kyo' : ''}" lang="ja">${esc(rec.rank)}</span><span>观音百签</span></div></div></div>`;
    focus = `${tagLine}<p>本签为「${esc(rec.rank)}」。浅草寺签分七级：大吉、吉、半吉、小吉、末小吉、末吉、凶${kyo ? '；寺方说明抽到凶签可系在签架上' : ''}。</p>`;
    basis = `<dt>签诗（校合本）</dt><dd class="orig" lang="ja">${rec.lines.map(esc).join('<br>')}</dd>
      <dt>版本</dt><dd>${esc(pool.source.license)}</dd>
      <dt>清水寺同号</dt><dd><button type="button" class="link" data-act="variant" data-n="${rec.number}">看第 ${rec.number} 番的两寺异文对照</button></dd>`;
  } else {
    const rev = r.orient === 'rev';
    main = `<div class="slip-main" style="grid-template-columns:1fr"><div class="tarot-fig">
      <img src="${esc(rec.image)}" alt="${esc(rec.name_zh)}（${rev ? '逆位' : '正位'}）" class="${rev ? 'rev' : ''}" width="132" height="222" loading="lazy">
      <div><div class="tarot-name">${roman(rec.number)} · ${esc(rec.name_zh)}<small>${esc(rec.name_en)}</small></div>
      <span class="orient">${rev ? '逆位' : '正位'}</span></div></div></div>`;
    focus = `${tagLine}${note ? `<p>${esc(note.text_zh)}</p><p class="who">牌面短解 · ${esc(note.status)}</p>` : ''}`;
    const corr = rec.correspondence || {};
    basis = `<dt>Waite 牌义（${rev ? 'Reversed' : 'Upright'}，${esc(rec.section || 'Part III')}）</dt><dd lang="en">${esc(rev ? rec.meaning_rev : rec.meaning_up)}</dd>
      ${corr.title ? `<dt>金色黎明对应</dt><dd lang="en">${esc([corr.title, corr.hebrew_letter, corr.planet, corr.zodiac].filter(Boolean).join(' · '))}</dd>` : ''}
      <dt>牌图</dt><dd>1909 年 Rider–Waite–Smith 版，公版扫描。<a href="${esc(rec.image_src_url)}" target="_blank" rel="noopener">Commons 文件页</a></dd>`;
  }

  const hint = pick ? `<p class="hint-text">${sentence(pick.item.text_zh)}</p>
      <p class="who">项目短解 · ${esc(pick.item.status)} · 依据：${esc(pick.item.basis)}</p>` : '<p>暂无合适短解，请参考上面的说明。</p>';
  const contrib = pick ? `<dt>为什么挑这一条（模型二打分 ${pick.score.toFixed(2)}）</dt><dd><div class="contrib">${pick.contrib.map(c => `<span>${esc(c.label)}</span><span>${c.v.toFixed(2)} × ${(S.ranker.model.w[c.f]).toFixed(1)}</span><span class="v">${c.c >= 0 ? '+' : ''}${c.c.toFixed(2)}</span>`).join('')}</div>
      ${pick.alternatives.length ? `<p class="fine">其次：${pick.alternatives.map(a => `「${esc(a.item.text_zh.slice(0, 14))}…」${a.score.toFixed(2)}`).join('；')}</p>` : ''}</dd>` : '';
  const src = pool.source;
  const foot = sys === 'jp'
    ? `<button type="button" class="btn ink" data-act="tie" data-sys="jp"${S.rack.some(x => x.id === rec.id) ? ' disabled' : ''}>${S.rack.some(x => x.id === rec.id) ? '已系上签架' : rec.rank_key === 'kyo' ? '把凶签系到签架' : '系到签架'}</button>`
    : '';
  return `<article class="slip slip-${sys}">
    <header class="slip-head"><b>${SYS[sys].trad}</b><span>${esc(pool.name)}</span></header>
    ${main}
    <section class="sec"><h4>它提醒我关注什么</h4>${focus}</section>
    <section class="sec"><h4>给「${esc(catLabel(S.category))}」的行动提示</h4>${hint}</section>
    <details class="basis sec"><summary>查看依据与出处</summary><dl>${basis}${contrib}
      <dt>出处</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a>（取用 ${esc(src.retrieved_at)}）<br>${sys === 'jp' ? '' : esc(src.license)}</dd>
      <dt>签码</dt><dd class="code">${esc(r.code)}${r.seeded ? ' · 一事一签' : ''}</dd></dl></details>
    <footer class="slip-foot"><span class="code">${esc(rec.id)}</span>${foot}</footer>
    ${sys === 'cn' && rec.has_variant ? '<p class="vnote">＊ 本签采用台南版，其他传本有不同写法。</p>' : ''}
  </article>`;
}

function renderResult() {
  const list = ORDER.filter(k => S.results[k]).map(k => S.results[k]);
  const q = S.question.trim();
  $('#r-q').textContent = q || '（没有写问题）';
  const meta = [S.demo ? '<span class="badge">示范结果</span>' : '', esc(S.date), esc(lunarLine(S.date)), esc(baziLine()), S.name.trim() ? `为 ${esc(S.name.trim())} 所抽` : '']
    .filter(Boolean).join('　');
  $('#r-meta').innerHTML = meta;
  $('#r-cats').innerHTML = catChips(S.category, null);
  if (!list.length) {
    $('#slips').className = 'slips';
    $('#slips').innerHTML = '<p class="empty">还没有抽签。<a href="#ask">去问一个问题</a>，或回首页看一组示范。</p>';
    $('#compare').innerHTML = '';
    renderRack();
    return;
  }
  $('#slips').className = `slips${list.length === 1 ? ' one' : ''}`;
  $('#slips').innerHTML = list.map(slipHTML).join('');
  $('#compare').innerHTML = list.length > 1 ? compareHTML(list) : '';
  renderRack();
}

function compareHTML(list) {
  const what = r => r.sys === 'cn' ? `第${cnNum(r.rec.number)}签 · ${esc(r.rec.title)}` : r.sys === 'jp' ? `浅草寺第${cnNum(r.rec.number)}番` : `${esc(r.rec.name_zh)} ${esc(r.rec.name_en)}`;
  const term = r => r.sys === 'cn' ? `干支 ${esc(r.rec.stem)}；本签系不标吉凶` : r.sys === 'jp' ? `吉凶「${esc(r.rec.rank)}」` : r.orient === 'rev' ? '逆位' : '正位';
  const hint = r => { const p = S.ranker.select(r.rec, r.orient, S.category); return p ? esc(p.item.text_zh) : '—'; };
  const rows = [['抽到什么', what], ['原有术语', term], ['关注什么', r => tagsOf(r).map(esc).join('、') || '—'], ['行动提示', hint]];
  return `<h3>同一个问题，各自怎么看</h3>
    <p>三种传统各用自己的尺子：浅草寺签分大吉到凶七级，六十甲子签本身不标吉凶，以诗意、干支和卦头故事论，塔罗只分正逆位。这里并排列出，不换算成同一个分数。</p>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th></th>${list.map(r => `<th>${SYS[r.sys].trad}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([h, f]) => `<tr><th>${h}</th>${list.map(r => `<td data-l="${SYS[r.sys].trad}">${f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderRack() {
  if (!S.rack.length) { $('#rack').innerHTML = ''; return; }
  $('#rack').innerHTML = `<h3>签架</h3><div class="rope">${S.rack.map((k, i) => `<span class="knot" style="--r:${(i % 2 ? 3 : -3)}deg">第${cnNum(k.n)}番 ${esc(k.rank)}</span>`).join('')}</div>
    <p class="fine">只保存在这次浏览里，刷新后清空。</p>`;
}

// ---------------------------------------------------------------------------
// P3 · 探索
// ---------------------------------------------------------------------------
function bindExplore() {
  const track = $('#ex-track');
  const go = i => {
    S.panel = Math.max(0, Math.min(2, i));
    track.children[S.panel].scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'start' });
    syncTabs();
  };
  $$('.ex-tabs button').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.i))));
  $('#ex-prev').addEventListener('click', () => go(S.panel - 1));
  $('#ex-next').addEventListener('click', () => go(S.panel + 1));
  track.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(S.panel + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(S.panel - 1); }
  });
  let ts = 0;
  track.addEventListener('scroll', () => {
    clearTimeout(ts);
    ts = setTimeout(() => { S.panel = Math.round(track.scrollLeft / track.clientWidth); syncTabs(); }, 80);
  });
  const ex = $('.explore');
  ex.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const a = t.dataset.act;
    if (a === 'region') { S.region = t.dataset.id; renderCN(); }
    if (a === 'place') { S.place = t.dataset.id; renderJP(); }
    if (a === 'site') { const li = $(`#site-${t.dataset.id}`); li?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest' }); li?.querySelector('button, a')?.focus({ preventScroll: true }); }
    if (a === 'draw') { S.round += 1; startDraw([t.dataset.pool]); }
    if (a === 'lookup') lookupKiyo();
    if (a === 'to-variants') { S.varSel = Number(t.dataset.n) || 1; location.hash = '#variants'; }
    if (a === 'ball') { S.tarotStage = 'spread'; renderTarotPanel(); }
    if (a === 'pick') {
      S.tarotDraw = computeDraw('tarot');
      S.tarotStage = 'flipped';
      renderTarotPanel();
    }
    if (a === 'tarot-reset') { S.tarotStage = 'idle'; renderTarotPanel(); }
    if (a === 'tarot-keep') { S.results = { tarot: S.tarotDraw }; S.demo = false; location.hash = '#result'; }
  });
  ex.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.id === 'kiyo-n') { e.preventDefault(); lookupKiyo(); }
  });
}

function syncTabs() {
  $$('.ex-tabs button').forEach(b => b.setAttribute('aria-selected', String(Number(b.dataset.i) === S.panel)));
  $('#ex-prev').disabled = S.panel === 0;
  $('#ex-next').disabled = S.panel === 2;
}

async function renderExplore() {
  syncTabs();
  requestAnimationFrame(() => { const t = $('#ex-track'); t.scrollTo({ left: S.panel * t.clientWidth, behavior: 'instant' }); });
  renderCN();
  renderTarotPanel();
  $('#ex-jp').innerHTML = '<div class="info">正在载入地图…</div>';
  try {
    [S.map, S.corpora] = await Promise.all([S.map || getJSON('data/japan-map.json'), S.corpora || getJSON('data/corpora.json')]);
  } catch (e) { $('#ex-jp').innerHTML = `<div class="info">地图数据缺失：${esc(e.message)}</div>`; return; }
  renderCN();
  renderJP();
}

function corpusCount(id, fallback) {
  const c = S.corpora?.corpora.find(x => x.corpus_id === id);
  return c ? c.count : fallback;
}

// 地图标记用 HTML 按钮叠在 SVG 上：字号不随缩放变小，键盘可直接操作
const pct = (v, total) => `${(v / total * 100).toFixed(2)}%`;
function marker({ x, y, W, H, act, id, label, sel, left = false, num = null }) {
  return `<button type="button" class="mk${sel ? ' sel' : ''}${left ? ' left' : ''}${num ? ' num' : ''}" style="left:${pct(x, W)};top:${pct(y, H)}"
    data-act="${act}" data-id="${esc(id)}" aria-pressed="${!!sel}" aria-label="${esc(label)}"><span class="d">${num ?? ''}</span>${num ? '' : `<span class="l">${esc(label)}</span>`}</button>`;
}
// 让过近的编号点彼此推开到至少 min 像素
function spread(pts, min) {
  const out = pts.map(p => ({ ...p, xy: [...p.xy] }));
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i].xy, b = out[j].xy, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      if (d < min) { const m = (min - d) / 2; a[0] -= dx / d * m; a[1] -= dy / d * m; b[0] += dx / d * m; b[1] += dy / d * m; }
    }
  }
  return out;
}

function renderCN() {
  const regions = S.sites.cn;
  const sel = regions.find(r => r.id === S.region) || regions[0];
  const W = 600, H = 420;
  const pts = regions.map(r => ({ ...r, X: r.x * W, Y: r.y * H }));
  const arcs = pts.slice(1).map(p => `<path class="arc" d="M${pts[0].X},${pts[0].Y} Q${(pts[0].X + p.X) / 2},${Math.min(pts[0].Y, p.Y) - 70} ${p.X},${p.Y}"/>`).join('');
  const stars = Array.from({ length: 40 }, (_, i) => { const x = (i * 137.5) % W, y = (i * 89.3) % H; return `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${i % 5 ? .8 : 1.4}" fill="#d8c08e" opacity=".5"/>`; }).join('');
  $('#ex-cn').innerHTML = `<div class="stage">
      <h3>中国灵签与《周易》</h3>
      <div class="chart" style="aspect-ratio:${W}/${H}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${stars}${arcs}</svg>
        ${pts.map(p => marker({ x: p.X, y: p.Y, W, H, act: 'region', id: p.id, label: p.name, sel: p.id === sel.id })).join('')}
        <img class="deco-pav" src="assets/deco/pavilion.png" alt="" width="150" height="150"></div>
      <p class="fine">相对方位示意，不是地图。正式版请用自然资源部「标准地图服务」下载带审图号的底图，再叠加点位。</p>
    </div>
    <div class="info"><h3>${esc(sel.name)}</h3><p class="sub">${esc(sel.intro)}</p>
      <ul class="list">${sel.corpora.map(c => {
        const n = corpusCount(c.id, c.count);
        return `<li class="item"><h4>${esc(c.name)}<small>${esc(c.temple)}</small>${c.pool ? '<span class="kind k-draw">可抽签</span>' : '<span class="kind">已收录</span>'}</h4>
          <p>${n ? `${n} 首` : ''}${c.pool ? ' · 首发抽取池，原文与台南市民政局解析齐全' : ' · 待审校后开放抽取'}</p>
          ${c.pool ? `<button type="button" class="btn primary" data-act="draw" data-pool="${c.pool}">摇签筒</button>` : ''}</li>`;
      }).join('')}</ul>
      <p class="item src" style="border:0;padding:12px 0 0">${sel.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')}</p>
    </div>`;
}

function renderJP() {
  const M = S.map, sites = S.sites.jp;
  const byId = Object.fromEntries(sites.map(s => [s.id, s]));
  const place = M.places.find(p => p.id === S.place) || M.places[0];
  const dots = M.sites.map(s => `<circle class="pin" cx="${s.xy[0]}" cy="${s.xy[1]}" r="3"/>`).join('');
  const d = place.detail;
  const order = d.sites.map(s => s.id);
  const minis = spread(d.sites, 24).map((s, i) => marker({ x: s.xy[0], y: s.xy[1], W: d.w, H: d.h, act: 'site', id: s.id, label: byId[s.id].name_zh, num: i + 1 })).join('');
  const kmBar = d.km > 4 && d.km < 300 ? `<path d="M16 ${d.h - 14} h${d.km}" stroke="#d8c08e" stroke-width="2"/>` : '';
  const here = sites.filter(s => s.place === place.id).sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  const far = Object.fromEntries((d.far || []).map(f => [f.id, f.km]));
  const pending = sites.filter(s => s.kind === 'pending');
  $('#ex-jp').innerHTML = `<div class="stage">
      <h3>日本御神签 · 关西到关东</h3>
      <div class="chart" style="aspect-ratio:${M.w}/${M.h}"><svg viewBox="0 0 ${M.w} ${M.h}" aria-hidden="true">
        <path class="grat" d="${M.graticule}"/><path class="land" d="${M.land}"/>${dots}</svg>
        ${M.places.map(p => marker({ x: p.xy[0], y: p.xy[1], W: M.w, H: M.h, act: 'place', id: p.id, label: p.name, sel: p.id === place.id, left: p.id === 'kyoto' || p.id === 'hakone' || p.id === 'kawagoe' })).join('')}</div>
      <p class="fine">底图：Natural Earth 1:50m（公有领域）。点位坐标为约略值，发布前用国土地理院地图核对。</p>
    </div>
    <div class="info"><h3>${esc(place.name)}</h3>
      <div class="chart mini" style="aspect-ratio:${d.w}/${d.h}" role="img" aria-label="${esc(place.name)}点位放大图，编号对应下方列表">
        <svg viewBox="0 0 ${d.w} ${d.h}" aria-hidden="true">${kmBar}</svg>${minis}${kmBar ? '<span class="km">1 km</span>' : ''}</div>
      <ol class="list">${here.map(s => siteItem(s, order.indexOf(s.id) + 1, far[s.id])).join('')}</ol>
      ${pending.length ? `<p class="sub" style="margin-top:14px">待定位：${pending.map(s => `${esc(s.name_zh)}（${esc(s.ritual)}）`).join('')}</p>` : ''}
    </div>`;
}

function siteItem(s, num, farKm) {
  let act = '';
  if (s.kind === 'draw') act = `<button type="button" class="btn primary" data-act="draw" data-pool="${s.pool}">摇签 → 取签纸</button>`;
  if (s.id === 'kiyomizu') act = `<div class="lookup"><label class="fine" for="kiyo-n" style="align-self:center">查第</label><input id="kiyo-n" type="number" min="1" max="100" value="1" inputmode="numeric"><button type="button" class="btn" data-act="lookup">番</button><button type="button" class="btn" data-act="to-variants" data-n="1" id="kiyo-to">与浅草对照</button></div><div class="lookup-out" id="kiyo-out"></div>`;
  if (s.id === 'fushimi') act = `<p class="fine">已收录 ${corpusCount('fushimiinaritaisha-omikuji', 31)} 番，作阅读参考。</p>`;
  return `<li class="item" id="site-${esc(s.id)}"><h4>${num ? `<span class="no">${num}</span>` : ''}${esc(s.name_zh)}<small lang="ja">${esc(s.name_local)}</small><span class="kind k-${s.kind}">${KIND[s.kind]}</span></h4>
    ${farKm ? `<p class="fine">在放大图范围外，距东京点位中心约 ${farKm} km。</p>` : ''}<p>${esc(s.ritual)}</p>${act}
    <p class="src">${s.sources.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join('')}</p></li>`;
}

async function lookupKiyo() {
  const inp = $('#kiyo-n');
  const n = Math.max(1, Math.min(100, Number(inp.value) || 1));
  inp.value = n;
  $('#kiyo-to').dataset.n = n;
  if (!S.kiyo) S.kiyo = await getJSON('data/kiyomizu.json');
  const r = S.kiyo.records.find(x => x.number === n);
  $('#kiyo-out').innerHTML = r.lines.length
    ? `<p class="lines" lang="ja">${r.lines.map(esc).join('　')}</p><p>第 ${n} 番 · <span lang="ja">${esc(r.rank)}</span>${r.notes.length ? ` · 古注 ${r.notes.length} 条（日文原文，见异文页）` : ''}</p>`
    : `<p>第 ${n} 番源站未刊签诗。</p>`;
}

function renderTarotPanel() {
  const el = $('#ex-tarot');
  if (S.tarotStage === 'idle') {
    el.innerHTML = `<div class="tarot-stage"><h3>水晶球</h3><p class="fine">塔罗出自 15 世纪北意大利的纸牌游戏；本站用 1909 年在英国出版的 Rider–Waite–Smith 版。</p>
      <button type="button" class="ball-btn" data-act="ball" aria-label="点击水晶球，摆出三张牌"><img src="assets/deco/crystal-ball.png" alt="" width="280" height="280"></button>
      <p>点击水晶球，从三张背面朝上的牌里选一张。</p></div>`;
  } else if (S.tarotStage === 'spread') {
    el.innerHTML = `<div class="tarot-stage"><h3>选一张</h3><div class="spread">${[0, 1, 2].map(i => `<button type="button" class="back" data-act="pick" aria-label="第 ${i + 1} 张牌"></button>`).join('')}</div>
      <p class="fine">牌在你点下的那一刻才从 22 张大阿尔卡那里随机抽出，正逆位各占一半。</p></div>`;
    $('.back', el)?.focus();
  } else {
    const r = S.tarotDraw;
    el.innerHTML = `<div class="tarot-stage"><div class="tarot-result">${slipHTML(r)}</div>
      <div class="actions center"><button type="button" class="btn primary" data-act="tarot-keep">放到结果页</button><button type="button" class="btn" data-act="tarot-reset">再来一次</button></div></div>`;
  }
}

// ---------------------------------------------------------------------------
// 数字人文 · 异文对照
// ---------------------------------------------------------------------------
async function renderVariants() {
  if (!S.variants) {
    $('#var-detail').textContent = '正在载入…';
    try { [S.variants, S.kiyo] = await Promise.all([getJSON('data/variants.json'), S.kiyo || getJSON('data/kiyomizu.json')]); }
    catch (e) { $('#var-detail').textContent = `缺少数据：${e.message}`; return; }
  }
  const { summary: s, rows, method } = S.variants;
  const byN = Object.fromEntries(rows.map(r => [r.n, r]));
  $('#var-figs').innerHTML = [[s.compared, '首可比'], [s.identical_norm, '首字形归一后全同'], [s.differ, '首仍有异文'], [s.rank_diff.length, '首吉凶不同']]
    .map(([n, l]) => `<div><div class="fig-n">${n}</div><div class="fig-l">${l}</div></div>`).join('');
  $('#waffle').innerHTML = Array.from({ length: 100 }, (_, i) => {
    const n = i + 1, r = byN[n];
    const cls = !r ? 'miss' : r.ds.length || r.dk.length ? 'diff' : 'same';
    const rank = r && r.rs !== r.rk ? ' rank' : '';
    const label = !r ? '清水寺未刊诗' : cls === 'same' ? '字形归一后全同' : '有异文';
    return `<button type="button" role="gridcell" class="cell ${cls}${rank}" data-n="${n}" aria-selected="${n === S.varSel}" aria-label="第 ${n} 番，${label}${rank ? '，吉凶不同' : ''}">${n}</button>`;
  }).join('');
  $('#legend').innerHTML = `<li><i style="background:var(--celadon)"></i>字形归一后全同</li><li><i style="background:var(--gold)"></i>仍有异文</li>
    <li><i style="background:var(--seal);border-radius:50%"></i>两寺吉凶不同</li><li><i class="cell miss" style="min-height:0"></i>清水寺未刊诗</li>`;
  $('#var-method').textContent = `方法：${method} 浅草寺签文为 ludobench 四种转录的校合本；清水寺签文来自 nagomeru 的逐番转录。两份都未逐张对照实物，结论需以实物或寺方签本复核。`;
  $('#waffle').onclick = e => { const c = e.target.closest('[data-n]'); if (c) { S.varSel = Number(c.dataset.n); renderVariants(); } };
  $('#waffle').onkeydown = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 10, ArrowUp: -10 }[e.key];
    if (!step) return;
    e.preventDefault();
    S.varSel = Math.min(100, Math.max(1, S.varSel + step));
    renderVariants();
    $(`#waffle [data-n="${S.varSel}"]`)?.focus();
  };
  const n = S.varSel, r = byN[n], k = S.kiyo.records.find(x => x.number === n);
  const mark = (lines, diffs) => lines.map((l, i) => `<span>${Array.from(l).map((ch, j) => diffs.some(d => d[0] === i && d[1] === j) ? `<mark>${esc(ch)}</mark>` : esc(ch)).join('')}</span>`).join('');
  const sensoRec = S.data.pools.jp.records.find(x => x.number === n);
  const kyoCls = t => (t === '凶' ? ' kyo' : '');
  let verdict;
  if (!r) verdict = '清水寺源站第 40 番未刊签诗，无法比对。';
  else if (r.glyph_only) verdict = '两份只有新旧字形差别（如 図/圖、峯/峰），归一后完全相同。';
  else if (!r.ds.length && !r.dk.length) verdict = '两份写法完全相同。';
  else verdict = `归一字形后仍有 ${Math.max(r.ds.length, r.dk.length)} 处不同（金色标出），可能是传抄异文，也可能是转录差错，需对照实物。`;
  if (r && r.rs !== r.rk) verdict += ` 吉凶也不同：浅草寺作「${r.rs}」，清水寺作「${r.rk}」。`;
  $('#var-detail').innerHTML = `<p class="verdict"><b>第 ${n} 番</b>　${esc(verdict)}</p>
    <div class="pair">
      <div class="pair-col"><h4>浅草寺<span class="${kyoCls(sensoRec.rank)}" lang="ja">${esc(sensoRec.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.s, r.ds) : sensoRec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p></div>
      <div class="pair-col"><h4>清水寺<span class="${kyoCls(k.rank)}" lang="ja">${esc(k.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.k, r.dk) : '<span>（未刊）</span>'}</p></div>
    </div>
    ${k.notes.length ? `<details class="notes"><summary>清水寺古注（日文原文，${k.notes.length} 条）</summary><ol lang="ja">${k.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>` : ''}`;
}

// ---------------------------------------------------------------------------
// 来源与方法
// ---------------------------------------------------------------------------
async function renderSources() {
  if (!S.corpora) { try { S.corpora = await getJSON('data/corpora.json'); } catch { S.corpora = { corpora: [] }; } }
  const P = S.data.pools, im = S.intent.m, rk = S.ranker.model;
  const pool = p => `<tr><td data-l="抽取池">${esc(p.name)}</td><td data-l="条数">${p.count}</td><td data-l="来源"><a href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(p.source.title)}</a></td><td data-l="授权与说明">${esc(p.source.license)}</td></tr>`;
  $('#src-body').innerHTML = `
    <p>这个网站让同一个问题经过三种占卜传统。原文、来源解析和本项目写的短解在页面上分开标明：原文与来源解析照录并注明出处，「项目短解」由团队撰写，标注了编写依据和审校状态。</p>
    <h3>首发抽取池</h3>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th>抽取池</th><th>条数</th><th>来源</th><th>授权与说明</th></tr></thead><tbody>${ORDER.map(k => pool(P[k])).join('')}</tbody></table></div>
    <h3>本地收录的全部语料</h3>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th>语料</th><th>条数</th><th>来源</th></tr></thead><tbody>${S.corpora.corpora.map(c => `<tr><td data-l="语料">${esc(c.name_zh)}</td><td data-l="条数">${c.count ?? ''}</td><td data-l="来源">${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">${esc(new URL(c.source_url).hostname)}</a>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <h3>两个模型</h3>
    <p><b>模型一 · 问题分类。</b>字符 ${im.ngram_range[0]}–${im.ngram_range[1]} gram TF-IDF 加团队词表特征，逻辑回归，输出学业、求职、人际、感情、通用之一。训练句 ${im.trained_on.n} 条（${im.trained_on.groups} 个改写组），最高概率低于 ${im.threshold} 时按「通用」解读。分类只决定解读栏目，不改变抽中哪支签；你随时可以手动改栏目。</p>
    <p><b>模型二 · 短解排序。</b>对每条候选短解计算栏目匹配、主题重合、是否专属本签、与原文的字面相似度、吉凶语气冲突五个特征，加权求和后取最高分。当前权重${rk.trained ? `由 ${rk.trained_on?.rows} 条人工标注训练得到` : '为手设默认值，待人工标注满 60 条后重新训练'}：${Object.entries(rk.w).map(([k, v]) => `${k} ${v}`).join('，')}。每张签纸的「查看依据」里都能看到这次的打分明细。</p>
    <h3>抽签与隐私</h3>
    <p>每个抽取池均匀随机抽一条，塔罗另随机正逆位。填了昵称或生日并勾选「一事一签」时，用日期、昵称、生辰、问题和签系做种子，同样的输入当天得到同一支签；每支签被抽中的机会不变。所有输入只保存在当前页面的内存里，刷新即清空；网站运行时不请求任何外部接口。</p>
    <h3>图像与字体</h3>
    <ul><li>背景、亭台、水晶球等插画：项目团队用图像生成工具创作。</li>
      <li>塔罗牌图：1909 年 Rider–Waite–Smith 版，Wikimedia Commons 公版扫描。</li>
      <li>日本底图：Natural Earth 1:50m，公有领域。</li>
      <li>历法与八字：<a href="https://github.com/6tail/lunar-javascript" target="_blank" rel="noopener">lunar-javascript</a>（MIT），本地文件。</li>
      <li>字形归一表：由 OpenCC 的 jp2t 与 t2s 词典生成的单字对照，用于分类和异文比对。</li>
      <li>字体：使用访问者设备上的宋体与无衬线字体，不加载网络字体。</li></ul>`;
}

boot();
