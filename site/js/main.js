// 赛博占卜 · 页面逻辑。纯静态：所有数据和模型参数都从同源 JSON 读取，运行时不请求外部接口。
import { loadNormMap, norm } from './text.js';
import { IntentModel } from './intent.js';
import { Ranker } from './ranker.js';
import { draw } from './draw.js';
import { initBgm, setBgmScene, setBgmDemo, bgmTracks, bgmCredits } from './bgm.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (url, tries = 2) => {
  try {
    const r = await fetch(url, { cache: 'no-cache' }); // 每次向服务器核对，改了数据马上生效，不会用浏览器里的旧副本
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
const KIND = { draw: '可抽签', reading: '可查签', demo: '特色签' };
const VIEWS = ['ask', 'draw', 'result', 'history', 'rack', 'explore', 'variants', 'sources'];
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
// 状态。输入只在内存里；占卜记录和签架另存在这台设备的浏览器里（见「记录与签架」），昵称和生辰不存
// ---------------------------------------------------------------------------
const S = {
  data: null, intent: null, ranker: null, sites: null,
  map: null, kiyo: null, variants: null, corpora: null,
  date: todayStr(), name: '', birth: '', hour: '', seed: true,
  question: '', pred: null, category: '其他', catAuto: true,
  pending: [], drawn: null, results: {}, round: 0, demo: false, rack: [], history: [], histId: null, rackSel: null, rackFresh: null,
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
// 首页白鹤：按亮度重新着色——亮处（鹤身）保持白，暗处（羽缘、颈、喙、足）换成由深到浅的金色，丹顶保留
const GOLD_RAMP = [[0, [118, 86, 34]], [.32, [168, 128, 60]], [.58, [214, 181, 112]], [.76, [240, 226, 192]], [.86, [255, 252, 245]], [1, [255, 255, 255]]];
function gildCranes() {
  const flock = $('.flock');
  const imgs = $$('.flock .bird img');
  if (!flock || !imgs.length) return;
  const show = () => flock.classList.add('ready');
  const src = new Image();
  src.src = imgs[0].getAttribute('src');
  src.decode().then(() => {
    const c = document.createElement('canvas');
    c.width = src.naturalWidth; c.height = src.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    const ramp = L => {
      for (let i = 1; i < GOLD_RAMP.length; i++) {
        const [b, cb] = GOLD_RAMP[i];
        if (L <= b) { const [a, ca] = GOLD_RAMP[i - 1], t = (L - a) / (b - a); return ca.map((v, k) => v + (cb[k] - v) * t); }
      }
      return GOLD_RAMP[GOLD_RAMP.length - 1][1];
    };
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const r = p[i], gr = p[i + 1], b = p[i + 2];
      if (r > gr + 45 && r > b + 45) continue; // 丹顶
      const [nr, ng, nb] = ramp((0.2126 * r + 0.7152 * gr + 0.0722 * b) / 255);
      p[i] = nr; p[i + 1] = ng; p[i + 2] = nb;
    }
    g.putImageData(d, 0, 0);
    const url = c.toDataURL('image/png');
    imgs.forEach(im => { im.src = url; });
    show();
  }).catch(show);
}

// 背景里会闪的星：几十个十字星芒，多放在页面两侧；只动 opacity 和 transform，开销很小
function sprinkleStars() {
  const box = document.createElement('div');
  box.className = 'stars';
  box.setAttribute('aria-hidden', 'true');
  let x = 20261205;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 96; i++) {
    const s = document.createElement('i');
    const side = rnd();
    const left = side < .38 ? rnd() * 20 : side < .76 ? 80 + rnd() * 20 : 20 + rnd() * 60;
    const size = i % 16 === 0 ? 40 + rnd() * 22 : 8 + rnd() ** 2 * 30;
    s.style.cssText = `left:${left.toFixed(2)}%;top:${(rnd() * 100).toFixed(2)}%;--s:${size.toFixed(1)}px;--d:${(2.2 + rnd() * 4.2).toFixed(2)}s;--t:${(-rnd() * 7).toFixed(2)}s;--o:${(side >= .76 ? .5 : .65 + rnd() * .35).toFixed(2)}`;
    if (rnd() < .4) s.className = 'gold';
    box.append(s);
  }
  document.body.prepend(box);
}

async function boot() {
  sprinkleStars();
  $('#f-date').value = S.date;
  gildCranes();
  bindAsk();
  bindDraw();
  bindResult();
  bindExplore();
  bindHistory();
  bindRack();
  initBgm();
  window.addEventListener('hashchange', route);
  try {
    const [pools, , intent, ranker, sites] = await Promise.all([
      getJSON('data/draw-pools.json'), loadNormMap(), IntentModel.load(), Ranker.load(), getJSON('data/sites.json'),
    ]);
    S.data = pools; S.intent = intent; S.ranker = ranker; S.sites = sites;
    loadSaved();
  } catch (e) {
    const f = $('#fatal');
    f.hidden = false;
    f.textContent = `缺少数据文件 ${e.message}。请在仓库根目录运行 python3 tools/build_site.py --src <赛博占卜目录>，再用 python3 -m http.server 打开 site/。`;
    return;
  }
  loadLunar().then(() => { updateLunar(); renderMingpan(); const v = document.body.dataset.view; if (v === 'result') renderResult(); if (v === 'history') renderHistory(); });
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
  setBgmScene(v);
  setBgmDemo(v === 'result' && S.demo);
  placeNotes(v);
  if (!S.data) return;
  ({ draw: renderDraw, result: renderResult, history: renderHistory, rack: renderRackView, explore: renderExplore, variants: renderVariants, sources: renderSources })[v]?.();
}

// 浮动音符：首页、结果页、来源页的背景里，一枚蓝色渐变、带金光的大音符，周围小音符慢慢飘
const NOTE_VIEWS = new Set(['ask', 'result', 'sources']);
const NOTES_SVG = `<svg width="0" height="0" style="position:absolute"><defs>
    <linearGradient id="nb-blue" x1="0" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="#d6e6ff"/><stop offset=".42" stop-color="#5b8fdc"/><stop offset="1" stop-color="#16397a"/></linearGradient>
    <symbol id="nb-1" viewBox="0 0 32 40"><ellipse cx="10" cy="32" rx="6.4" ry="4.6" transform="rotate(-22 10 32)"/><rect x="14.4" y="5" width="2.2" height="27" rx="1"/><path d="M16.6 5c5.6 3.2 9.6 7.2 6.6 16.2.8-6-2.2-9.4-6.6-10.6z"/></symbol>
    <symbol id="nb-2" viewBox="0 0 40 44"><ellipse cx="8.6" cy="36" rx="6.2" ry="4.5" transform="rotate(-22 8.6 36)"/><ellipse cx="28.6" cy="32" rx="6.2" ry="4.5" transform="rotate(-22 28.6 32)"/>
      <rect x="12.9" y="9" width="2.2" height="27" rx="1"/><rect x="32.9" y="5" width="2.2" height="27" rx="1"/><path d="M12.9 9 35.1 4.4v5.6L12.9 14.6z"/></symbol></defs></svg>
  <div class="nb-cluster"><span class="nb-halo"></span>
    <svg class="nb-big" viewBox="0 0 40 44"><use href="#nb-2" fill="url(#nb-blue)"/></svg>
    ${[[1, 8, 18, 22, 0], [2, 74, 10, 30, 2.4], [1, 86, 58, 18, 4.8], [1, 14, 70, 20, 1.6], [2, 52, 82, 24, 6], [1, 30, 2, 14, 3.4], [1, 92, 30, 13, 7.2], [2, 4, 44, 16, 5.4]]
      .map(([k, x, y, w, dl], i) => `<svg class="nb-s ${i % 3 ? 'gold' : 'pearl'}" style="left:${x}%;top:${y}%;width:${w}px;animation-delay:-${dl}s" viewBox="0 0 ${k === 1 ? '32 40' : '40 44'}"><use href="#nb-${k}"/></svg>`).join('')}
  </div>`;
let notesEl = null;
function placeNotes(v) {
  if (!notesEl) {
    notesEl = document.createElement('div');
    notesEl.className = 'notes-bg';
    notesEl.setAttribute('aria-hidden', 'true');
    notesEl.innerHTML = NOTES_SVG;
  }
  if (!NOTE_VIEWS.has(v)) { notesEl.remove(); return; }
  // 首页的星图在 .ask 自己的层里，音符要放进去才不会被盖住
  const host = v === 'ask' ? $('.view.ask') : document.body;
  if (notesEl.parentNode !== host) host.append(notesEl);
}

// ---------------------------------------------------------------------------
// P2 · 输入页
// ---------------------------------------------------------------------------
function updateLunar() {
  $('#lunar').textContent = lunarLine(S.date);
  // 今日黄历：节气、值宿、宜忌
  const al = $('#almanac');
  if (!window.Solar || !S.date) { al.innerHTML = ''; return; }
  const { y, m, d } = ymd(S.date);
  const l = window.Solar.fromYmd(y, m, d).getLunar();
  const jq = l.getJieQi() || l.getPrevJieQi().getName();
  const list = a => a.slice(0, 4).map(esc).join('　');
  al.innerHTML = `<span class="alm-k">节气·${esc(jq)}</span><span class="alm-k">值宿·${esc(l.getXiu() + l.getZheng() + l.getAnimal())}</span>
    <span class="alm yi"><i>宜</i>${list(l.getDayYi())}</span><span class="alm ji"><i>忌</i>${list(l.getDayJi())}</span>`;
}

// 生辰命盘：依节气排四柱（立春换岁、交节换月），附纳音与日主五行
const WX = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水', 寅: '木', 卯: '木', 巳: '火', 午: '火', 申: '金', 酉: '金', 亥: '水', 子: '水', 辰: '土', 戌: '土', 丑: '土', 未: '土' };
const WXC = { 木: 'mu', 火: 'huo', 土: 'tu', 金: 'jin', 水: 'shui' };
function renderMingpan() {
  const el = $('#mingpan');
  if (!S.birth || !window.Solar) { el.hidden = true; el.innerHTML = ''; return; }
  const { y, m, d } = ymd(S.birth);
  const hasHour = S.hour !== '';
  const l = window.Solar.fromYmdHms(y, m, d, hasHour ? Number(S.hour) : 12, 0, 0).getLunar();
  const ec = l.getEightChar();
  const cols = [['年柱', ec.getYear(), ec.getYearNaYin()], ['月柱', ec.getMonth(), ec.getMonthNaYin()], ['日柱', ec.getDay(), ec.getDayNaYin()],
    ['时柱', hasHour ? ec.getTime() : '', hasHour ? ec.getTimeNaYin() : '未填时辰']];
  const ch = c => `<b class="wx-${WXC[WX[c]]}" title="${c} · ${WX[c]}">${c}</b>`;
  const dg = ec.getDayGan();
  el.innerHTML = `<p class="mp-head"><span>农历 ${l.getYearInChinese()}年 ${l.getMonthInChinese()}月${l.getDayInChinese()}${hasHour ? ` · ${l.getTimeZhi()}时` : ''}</span>
      <span>生肖${l.getYearShengXiaoByLiChun()} · 日主 ${dg}${WX[dg]}</span></p>
    <div class="mp-cols">${cols.map(([lab, gz, ny]) => `<div class="mp-col${gz ? '' : ' empty'}"><span class="mp-lab">${lab}</span>${gz ? ch(gz[0]) + ch(gz[1]) : '<b>？</b><b>？</b>'}<span class="mp-ny">${ny}</span></div>`).join('')}</div>
    <p class="mp-foot">依节气排盘 · 立春换岁</p>`;
  el.hidden = false;
  el.classList.remove('reveal'); void el.offsetWidth; el.classList.add('reveal');
}

let tq = 0;
function bindAsk() {
  const f = $('#ask-form');
  $('#f-date').addEventListener('change', e => { S.date = e.target.value || todayStr(); updateLunar(); });
  $('#f-q').addEventListener('input', e => { S.question = e.target.value; clearTimeout(tq); tq = setTimeout(classify, 120); });
  $('#f-name').addEventListener('input', e => { S.name = e.target.value; });
  $('#f-birth').addEventListener('change', e => { S.birth = e.target.value; loadLunar().then(renderMingpan); });
  $('#f-hour').addEventListener('change', e => { S.hour = e.target.value; renderMingpan(); });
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
  $('#b-demo').addEventListener('click', showDemo);
}

function classify() {
  if (!S.intent) return;
  S.pred = S.intent.predict(S.question);
  if (S.catAuto) S.category = S.pred.label;
}

function catChips(selected) {
  return CATS.map(c => `<button type="button" class="chip" data-cat="${c}" aria-pressed="${c === selected}">${catLabel(c)}</button>`).join('');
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
    return `<div class="rite ${SYS[k].rite}" data-sys="${k}" data-bgm="${k}">
      <div class="rite-obj">${RITE_SVG[SYS[k].rite]}</div>
      <div class="rite-cap">${SYS[k].trad}<small>${esc(pool.name)} · <span class="nw">${pool.count} ${k === 'tarot' ? '张' : '首'}</span></small></div>
      <div class="rite-out" aria-live="polite"></div>
    </div>`;
  }).join('');
  $('#b-shake').hidden = false; $('#b-shake').disabled = false;
  $('#b-open').hidden = true;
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
    addHistory(S.results);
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
  S.demo = true; S.histId = null;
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
    const h = S.history.find(x => x.id === S.histId);
    if (h) { h.cat = S.category; saveHistory(); }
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
      tie(r.rec);
      t.disabled = true; t.textContent = '已系上签架';
      renderRackLine();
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
  const tagLine = `<p class="tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</p>`;
  let main, focus, basis;

  if (sys === 'cn') {
    const star = rec.has_variant ? '<sup>＊</sup>' : '';
    main = `<div class="slip-main"><div class="seal">第${cnNum(rec.number)}签${star}</div>
      <div class="poem-wrap"><p class="poem" lang="zh-Hant">${rec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p>
      <div class="facts"><span class="big" style="font-size:24px">${esc(rec.stem)}</span><span class="story" lang="zh-Hant">${esc(rec.title)}</span><span>本签系不标吉凶</span></div></div></div>`;
    focus = `${tagLine}<p lang="zh-Hant">${esc(rec.reading_src[0] || '')}</p><p class="cite">台南市民政局解析</p>`;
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
      <dt>清水寺同号</dt><dd><button type="button" class="link" data-act="variant" data-n="${rec.number}">看第 ${rec.number} 番的两寺异文对照</button></dd>`;
  } else {
    const rev = r.orient === 'rev';
    main = `<div class="slip-main" style="grid-template-columns:1fr"><div class="tarot-fig">
      <img src="${esc(rec.image)}" alt="${esc(rec.name_zh)}（${rev ? '逆位' : '正位'}）" class="${rev ? 'rev' : ''}" width="132" height="222" loading="lazy">
      <div><div class="tarot-name">${roman(rec.number)} · ${esc(rec.name_zh)}<small>${esc(rec.name_en)}</small></div>
      <span class="orient">${rev ? '逆位' : '正位'}</span></div></div></div>`;
    focus = `${tagLine}${note ? `<p>${esc(note.text_zh)}</p>` : ''}`;
    const corr = rec.correspondence || {};
    basis = `<dt>Waite 牌义（${rev ? 'Reversed' : 'Upright'}，${esc(rec.section || 'Part III')}）</dt><dd lang="en">${esc(rev ? rec.meaning_rev : rec.meaning_up)}</dd>
      ${corr.title ? `<dt>金色黎明对应</dt><dd lang="en">${esc([corr.title, corr.hebrew_letter, corr.planet, corr.zodiac].filter(Boolean).join(' · '))}</dd>` : ''}
      <dt>牌图</dt><dd>1909 年 Rider–Waite–Smith 版，公版扫描。<a href="${esc(rec.image_src_url)}" target="_blank" rel="noopener">Commons 文件页</a></dd>`;
  }

  const hint = pick ? `<p class="hint-text">${sentence(pick.item.text_zh)}</p>` : '<p>参考上面的签意即可。</p>';
  const src = pool.source;
  const foot = sys === 'jp'
    ? `<button type="button" class="btn ink" data-act="tie" data-sys="jp"${S.rack.some(x => x.id === rec.id) ? ' disabled' : ''}>${S.rack.some(x => x.id === rec.id) ? '已系上签架' : rec.rank_key === 'kyo' ? '把凶签系到签架' : '系到签架'}</button>`
    : '';
  return `<article class="slip slip-${sys}" data-bgm="${sys}">
    <header class="slip-head"><b>${SYS[sys].trad}</b><span>${esc(pool.name)}</span></header>
    ${main}
    <section class="sec"><h4>它提醒我关注什么</h4>${focus}</section>
    <section class="sec"><h4>给「${esc(catLabel(S.category))}」的行动提示</h4>${hint}</section>
    <details class="basis sec"><summary>原文与出处</summary><dl>${basis}
      <dt>出处</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a></dd></dl></details>
    ${foot ? `<footer class="slip-foot">${foot}</footer>` : ''}
    ${sys === 'cn' && rec.has_variant ? '<p class="vnote">＊ 本签采用台南版，其他传本有不同写法。</p>' : ''}
  </article>`;
}

function renderResult() {
  const list = ORDER.filter(k => S.results[k]).map(k => S.results[k]);
  const q = S.question.trim();
  $('#r-q').textContent = q || '（没有写问题）';
  const meta = [S.demo ? '<span class="badge">示例</span>' : '', esc(S.date), esc(lunarLine(S.date)), esc(baziLine()), S.name.trim() ? `为 ${esc(S.name.trim())} 所抽` : '']
    .filter(Boolean).join('　');
  $('#r-meta').innerHTML = meta;
  $('#r-cats').innerHTML = catChips(S.category);
  if (!list.length) {
    $('#slips').className = 'slips';
    $('#slips').innerHTML = '<p class="empty">还没有抽签。<a href="#ask">去问一个问题</a>，或回首页看一组示范。</p>';
    $('#compare').innerHTML = '';
    renderRackLine();
    return;
  }
  $('#slips').className = `slips${list.length === 1 ? ' one' : ''}`;
  $('#slips').innerHTML = list.map(slipHTML).join('');
  $('#compare').innerHTML = list.length > 1 ? compareHTML(list) : '';
  renderRackLine();
}

function compareHTML(list) {
  const what = r => r.sys === 'cn' ? `第${cnNum(r.rec.number)}签 · ${esc(r.rec.title)}` : r.sys === 'jp' ? `浅草寺第${cnNum(r.rec.number)}番` : `${esc(r.rec.name_zh)} ${esc(r.rec.name_en)}`;
  const term = r => r.sys === 'cn' ? `干支 ${esc(r.rec.stem)}；本签系不标吉凶` : r.sys === 'jp' ? `吉凶「${esc(r.rec.rank)}」` : r.orient === 'rev' ? '逆位' : '正位';
  const hint = r => { const p = S.ranker.select(r.rec, r.orient, S.category); return p ? esc(p.item.text_zh) : '—'; };
  const rows = [['抽到什么', what], ['原有术语', term], ['关注什么', r => tagsOf(r).map(esc).join('、') || '—'], ['行动提示', hint]];
  return `<h3>同一个问题，各自怎么看</h3>
    <p>三种传统各有各的尺子：浅草寺签分七级吉凶，六十甲子签不标吉凶、以诗意和典故论，塔罗只看正逆位。</p>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th></th>${list.map(r => `<th>${SYS[r.sys].trad}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([h, f]) => `<tr><th>${h}</th>${list.map(r => `<td data-l="${SYS[r.sys].trad}">${f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderRackLine() {
  const n = S.rack.length;
  $('#r-rack').innerHTML = n ? `<a href="#rack">签架上已有 ${n} 支签，去看看 →</a>` : '';
}

// ---------------------------------------------------------------------------
// 记录与签架：存在这台设备的浏览器里（localStorage），不上传；昵称和生辰不存
// ---------------------------------------------------------------------------
const STORE = { hist: 'cyberdiv.history.v1', rack: 'cyberdiv.rack.v1' };
const HIST_MAX = 300;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 浏览器禁用存储时，只在本次打开期间有效 */ } },
};
const saveHistory = () => store.set(STORE.hist, S.history);
const saveRack = () => store.set(STORE.rack, S.rack);
const recById = (sys, id) => S.data.pools[sys]?.records.find(r => r.id === id);

function loadSaved() {
  const h = store.get(STORE.hist, []);
  S.history = Array.isArray(h) ? h.filter(x => x && x.id && x.res) : [];
  const r = store.get(STORE.rack, []);
  S.rack = Array.isArray(r) ? r.filter(x => x && recById('jp', x.id)) : [];
}

function addHistory(results) {
  const res = {};
  for (const [k, r] of Object.entries(results)) res[k] = r.orient ? { id: r.rec.id, o: r.orient } : { id: r.rec.id };
  const h = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), date: S.date, q: S.question.trim(), cat: S.category, res };
  S.history.unshift(h);
  if (S.history.length > HIST_MAX) S.history.length = HIST_MAX;
  S.histId = h.id;
  saveHistory();
}

function resultsOf(h) {
  const out = {};
  for (const [k, v] of Object.entries(h.res)) {
    const rec = recById(k, v.id);
    if (rec) out[k] = { sys: k, rec, orient: v.o || null };
  }
  return out;
}

function tie(rec) {
  if (S.rack.some(x => x.id === rec.id)) return;
  S.rack.push({ id: rec.id, at: new Date().toISOString() });
  if (S.rack.length > RACK.slots) S.rack.shift(); // 挂满了，最早的一支取下
  S.rackFresh = rec.id;
  saveRack();
}

const WEEK = '日一二三四五六';
const dayKey = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hhmm = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function dayLabel(key) {
  const { y, m, d } = ymd(key);
  const now = new Date(), wd = WEEK[new Date(y, m - 1, d).getDay()];
  const lunar = window.Solar ? window.Solar.fromYmd(y, m, d).getLunar() : null;
  return `${y === now.getFullYear() ? '' : `${y}年`}${m}月${d}日 周${wd}${lunar ? `<small>农历${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}</small>` : ''}`;
}
const kyoCls = rank => (rank === '凶' ? ' kyo' : '');

// ---------------------------------------------------------------------------
// 占卜记录
// ---------------------------------------------------------------------------
function histItem(h) {
  const R = resultsOf(h);
  const tile = k => {
    const r = R[k];
    if (!r) return '';
    if (k === 'cn') return `<div class="hr"><b>中国灵签</b><span>第${cnNum(r.rec.number)}签</span><small lang="zh-Hant">${esc(r.rec.stem)} · ${esc(r.rec.title)}</small></div>`;
    if (k === 'jp') return `<div class="hr"><b>日本御神签</b><span>第${cnNum(r.rec.number)}番 <em class="rank${kyoCls(r.rec.rank)}" lang="ja">${esc(r.rec.rank)}</em></span><small lang="ja">${esc(r.rec.lines[0])}……</small></div>`;
    return `<div class="hr hr-tarot"><img src="${esc(r.rec.image)}" alt="" class="${r.orient === 'rev' ? 'rev' : ''}" width="36" height="60" loading="lazy"><div><b>塔罗</b><span>${esc(r.rec.name_zh)} · ${r.orient === 'rev' ? '逆位' : '正位'}</span><small>${esc(r.rec.name_en)}</small></div></div>`;
  };
  const asked = h.date && h.date !== dayKey(h.at) ? `<span class="hi-for">问的是 ${Number(h.date.slice(5, 7))}月${Number(h.date.slice(8))}日</span>` : '';
  const jp = R.jp && !S.rack.some(x => x.id === R.jp.rec.id);
  return `<article class="hist-item" data-id="${esc(h.id)}">
    <div class="hi-top"><time datetime="${esc(h.at)}">${hhmm(h.at)}</time><span class="chip-s">${esc(catLabel(h.cat))}</span>${asked}</div>
    <p class="hi-q">${h.q ? esc(h.q) : '<span class="muted">（没有写问题）</span>'}</p>
    <div class="hi-res">${ORDER.map(tile).join('')}</div>
    <div class="hi-act"><button type="button" class="btn sm-text primary" data-act="open">查看</button>${jp ? '<button type="button" class="btn sm-text" data-act="tie">系到签架</button>' : ''}<button type="button" class="link muted" data-act="del">删除</button></div>
  </article>`;
}

function renderHistory() {
  const H = S.history;
  $('#hist-clear').hidden = !H.length;
  if (!H.length) {
    $('#hist-sub').textContent = '';
    $('#hist-list').innerHTML = '<div class="hist-empty"><p>还没有记录。抽过的签会按时间留在这里。</p><a class="btn primary" href="#ask">去抽一支签</a></div>';
    return;
  }
  const ranks = {};
  for (const h of H) { const r = h.res.jp && recById('jp', h.res.jp.id); if (r) ranks[r.rank] = (ranks[r.rank] || 0) + 1; }
  const order = ['大吉', '吉', '半吉', '小吉', '末吉', '末小吉', '凶'];
  const rankLine = order.filter(k => ranks[k]).map(k => `<span class="rk-chip${kyoCls(k)}" lang="ja">${k} ${ranks[k]}</span>`).join('');
  $('#hist-sub').innerHTML = `共 ${H.length} 次${rankLine ? `<span class="hist-ranks">御神签 ${rankLine}</span>` : ''}<span class="hist-note">只保存在这台设备的浏览器里</span>`;
  const days = [];
  for (const h of H) { const k = dayKey(h.at); if (!days.length || days[days.length - 1].k !== k) days.push({ k, items: [] }); days[days.length - 1].items.push(h); }
  $('#hist-list').innerHTML = days.map(d => `<section class="hist-day"><h3>${dayLabel(d.k)}</h3>${d.items.map(histItem).join('')}</section>`).join('');
}

function bindHistory() {
  $('#hist-list').addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    const item = e.target.closest('.hist-item');
    if (!t || !item) return;
    const h = S.history.find(x => x.id === item.dataset.id);
    if (!h) return;
    if (t.dataset.act === 'open') {
      S.results = resultsOf(h); S.demo = false; S.histId = h.id;
      S.question = h.q; $('#f-q').value = h.q;
      S.category = h.cat; S.catAuto = false;
      if (h.date) { S.date = h.date; $('#f-date').value = h.date; updateLunar(); }
      location.hash = '#result';
    }
    if (t.dataset.act === 'tie') { const r = resultsOf(h).jp; if (r) { tie(r.rec); renderHistory(); } }
    if (t.dataset.act === 'del') { S.history = S.history.filter(x => x !== h); saveHistory(); renderHistory(); }
  });
  $('#hist-clear').addEventListener('click', () => {
    if (!confirm('清空全部占卜记录？清空后无法恢复。')) return;
    S.history = []; saveHistory(); renderHistory();
  });
}

// ---------------------------------------------------------------------------
// 签架：四道绳，每道十六个位置；新系上的签按固定的乱序落位，看起来像真的签架
// ---------------------------------------------------------------------------
const RACK = { w: 1000, h: 640, ropes: [190, 300, 410, 520], x0: 78, x1: 922, sag: 18, per: 16 };
RACK.slots = RACK.ropes.length * RACK.per;
const SLOT_ORDER = (() => {
  const a = Array.from({ length: RACK.slots }, (_, i) => i);
  let x = 20261205;
  for (let i = a.length - 1; i > 0; i--) { x = (x * 1103515245 + 12345) % 2147483648; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
})();
const hashOf = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
function slotXY(slot, id) {
  const rope = Math.floor(slot / RACK.per), j = slot % RACK.per, u = hashOf(id);
  const x = RACK.x0 + 26 + (RACK.x1 - RACK.x0 - 52) * (j + .5) / RACK.per + (u - .5) * 14;
  const t = (x - RACK.x0) / (RACK.x1 - RACK.x0);
  return { x, y: RACK.ropes[rope] + 4 * t * (1 - t) * RACK.sag, r: (u - .5) * 22 };
}

function rackFrameSVG() {
  const { w, h, x0, x1, sag } = RACK;
  const ropes = RACK.ropes.map(y => `<path d="M${x0} ${y} Q${w / 2} ${y + 2 * sag} ${x1} ${y}"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><linearGradient id="rk-wood" x1="0" x2="1"><stop offset="0" stop-color="#8d6a48"/><stop offset=".45" stop-color="#a98460"/><stop offset="1" stop-color="#6f5137"/></linearGradient>
    <linearGradient id="rk-beam" x2="0" y2="1"><stop offset="0" stop-color="#a98460"/><stop offset="1" stop-color="#7b5a3d"/></linearGradient>
    <linearGradient id="rk-roof" x2="0" y2="1"><stop offset="0" stop-color="#9cc0b2"/><stop offset="1" stop-color="#6f978a"/></linearGradient></defs>
    <path d="M4 112 Q500 60 996 112 L996 128 Q500 80 4 128 Z" fill="url(#rk-roof)"/><path d="M4 126 Q500 78 996 126 L996 132 Q500 86 4 132 Z" fill="#e9e3d2"/>
    <rect x="34" y="122" width="44" height="${h - 122}" fill="url(#rk-wood)"/><rect x="${w - 78}" y="122" width="44" height="${h - 122}" fill="url(#rk-wood)"/>
    <rect x="22" y="128" width="${w - 44}" height="26" rx="3" fill="url(#rk-beam)"/>
    <rect x="22" y="${h - 46}" width="${w - 44}" height="18" rx="3" fill="url(#rk-beam)" opacity=".9"/>
    <g fill="none" stroke-linecap="round"><g stroke="#cdb57a" stroke-width="7">${ropes}</g><g stroke="#9d8150" stroke-width="7" stroke-dasharray="3 7" opacity=".55">${ropes}</g></g>
  </svg>`;
}

function renderRackView() {
  const n = S.rack.length;
  $('#rk-sub').textContent = n ? `已系上 ${n} 支` : '抽到的御神签可以系在这里';
  $('#rk-clear').hidden = !n;
  const knots = S.rack.map((k, i) => {
    const rec = recById('jp', k.id);
    const { x, y, r } = slotXY(SLOT_ORDER[i], k.id);
    const label = `第${cnNum(rec.number)}番 ${rec.rank}`;
    return `<button type="button" class="knot${k.id === S.rackSel ? ' sel' : ''}${k.id === S.rackFresh ? ' fresh' : ''}" data-id="${esc(k.id)}"
      style="left:${pct(x, RACK.w)};top:${pct(y, RACK.h)};--r:${r.toFixed(1)}deg" aria-pressed="${k.id === S.rackSel}" aria-label="${esc(label)}">
      <i class="k-up"></i><i class="k-band"></i><span class="k-tail${kyoCls(rec.rank)}" lang="ja">${esc(rec.rank)}</span></button>`;
  }).join('');
  $('#rk-frame').style.setProperty('--ar', RACK.w / RACK.h);
  $('#rk-frame').innerHTML = rackFrameSVG() + knots;
  S.rackFresh = null;
  renderRackDetail();
}

function renderRackDetail() {
  const el = $('#rk-detail');
  const k = S.rack.find(x => x.id === S.rackSel);
  if (!k) {
    el.innerHTML = S.rack.length
      ? `<h3>点一支签看看</h3><p class="muted">签架上的签会一直留着，挂满 ${RACK.slots} 支后，最早的一支会被取下。</p>`
      : '<h3>签架还空着</h3><p class="muted">在日本御神签的签纸下面点「系到签架」，签就会挂到这里。抽到凶签，按习俗把它系上，把坏运气留在寺里。</p>';
    return;
  }
  const rec = recById('jp', k.id);
  const d = new Date(k.at);
  el.innerHTML = `<div class="rkd-head"><span class="seal">第${cnNum(rec.number)}番</span><span class="rkd-rank${kyoCls(rec.rank)}" lang="ja">${esc(rec.rank)}</span></div>
    <p class="poem" lang="ja">${rec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p>
    <p class="muted">${d.getMonth() + 1}月${d.getDate()}日 ${hhmm(k.at)} 系上</p>
    <div class="actions"><button type="button" class="btn sm-text" data-act="variant" data-n="${rec.number}">看两寺异文</button><button type="button" class="link muted" data-act="untie">解下</button></div>`;
}

function bindRack() {
  $('#rk-frame').addEventListener('click', e => {
    const k = e.target.closest('.knot');
    if (!k) return;
    S.rackSel = S.rackSel === k.dataset.id ? null : k.dataset.id;
    $$('#rk-frame .knot').forEach(b => { const on = b.dataset.id === S.rackSel; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
    renderRackDetail();
  });
  $('#rk-detail').addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    if (t.dataset.act === 'variant') { S.varSel = Number(t.dataset.n); location.hash = '#variants'; }
    if (t.dataset.act === 'untie') { S.rack = S.rack.filter(x => x.id !== S.rackSel); S.rackSel = null; saveRack(); renderRackView(); }
  });
  $('#rk-draw').addEventListener('click', () => { S.round += 1; startDraw(['jp']); });
  $('#rk-clear').addEventListener('click', () => {
    if (!confirm('把签架上的签全部取下？')) return;
    S.rack = []; S.rackSel = null; saveRack(); renderRackView();
  });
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
    if (a === 'tarot-keep') { S.results = { tarot: S.tarotDraw }; S.demo = false; addHistory(S.results); location.hash = '#result'; }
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

// 中国底图：自然资源部标准地图（审图号 GS(2016)2923号），整幅显示、不裁切不改动，点位用按钮叠在上面
const CN_MAP = { src: 'assets/map/china-gs2016-2923.jpg', w: 2000, h: 1414 };
function renderCN() {
  const regions = S.sites.cn;
  const sel = regions.find(r => r.id === S.region) || regions[0];
  const { w: W, h: H } = CN_MAP;
  $('#ex-cn').innerHTML = `<div class="stage">
      <h3>中国灵签与《周易》</h3>
      <div class="chart-box"><div class="chart cn-map" style="--ar:${W / H}">
        <img src="${CN_MAP.src}" alt="中国地图（自然资源部标准地图，审图号 GS(2016)2923号）" width="${W}" height="${H}" decoding="async">
        ${regions.map(p => marker({ x: p.x * W, y: p.y * H, W, H, act: 'region', id: p.id, label: p.name, sel: p.id === sel.id, left: p.id === 'hongkong' })).join('')}
      </div></div>
    </div>
    <div class="info"><h3>${esc(sel.name)}</h3><p class="sub">${esc(sel.intro)}</p>
      <ul class="list">${sel.corpora.map(c => {
        const n = corpusCount(c.id, c.count);
        return `<li class="item"><h4>${esc(c.name)}<small>${esc(c.temple)}</small>${c.pool ? '<span class="kind k-draw">可抽签</span>' : '<span class="kind">已收录</span>'}</h4>
          <p>${n ? `${n} 首` : ''}${c.pool ? ' · 原文与白话解析' : ''}</p>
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
  $('#ex-jp').innerHTML = `<div class="stage">
      <h3>日本御神签 · 关西到关东</h3>
      <div class="chart-box"><div class="chart" style="--ar:${M.w / M.h}"><svg viewBox="0 0 ${M.w} ${M.h}" aria-hidden="true">
        <defs><linearGradient id="jp-fx"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".06" stop-color="#fff"/><stop offset=".94" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <linearGradient id="jp-fy" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".2" stop-color="#fff"/><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <mask id="jp-mx"><rect width="${M.w}" height="${M.h}" fill="url(#jp-fx)"/></mask><mask id="jp-my"><rect width="${M.w}" height="${M.h}" fill="url(#jp-fy)"/></mask></defs>
        <g mask="url(#jp-mx)"><g mask="url(#jp-my)"><path class="grat" d="${M.graticule}"/><path class="land" d="${M.land}"/></g></g>${dots}</svg>
        ${M.places.map(p => marker({ x: p.xy[0], y: p.xy[1], W: M.w, H: M.h, act: 'place', id: p.id, label: p.name, sel: p.id === place.id, left: p.id === 'kyoto' || p.id === 'hakone' || p.id === 'kawagoe' })).join('')}</div></div>
    </div>
    <div class="info"><div class="info-head"><h3>${esc(place.name)}</h3>
      <div class="chart mini" style="--ar:${d.w / d.h}" role="img" aria-label="${esc(place.name)}点位放大图，编号对应下方列表">
        <svg viewBox="0 0 ${d.w} ${d.h}" aria-hidden="true">${kmBar}</svg>${minis}${kmBar ? '<span class="km">1 km</span>' : ''}</div></div>
      <ol class="list">${here.map(s => siteItem(s, order.indexOf(s.id) + 1, far[s.id])).join('')}</ol>
    </div>`;
}

function siteItem(s, num, farKm) {
  let act = '';
  if (s.kind === 'draw') act = `<button type="button" class="btn primary" data-act="draw" data-pool="${s.pool}">摇签 → 取签纸</button>`;
  if (s.id === 'kiyomizu') act = `<div class="lookup"><label class="fine" for="kiyo-n" style="align-self:center">查第</label><input id="kiyo-n" type="number" min="1" max="100" value="1" inputmode="numeric"><button type="button" class="btn" data-act="lookup">番</button><button type="button" class="btn" data-act="to-variants" data-n="1" id="kiyo-to">与浅草对照</button></div><div class="lookup-out" id="kiyo-out"></div>`;
  if (s.id === 'fushimi') act = `<p class="fine">收录 ${corpusCount('fushimiinaritaisha-omikuji', 31)} 番。</p>`;
  return `<li class="item" id="site-${esc(s.id)}"><h4>${num ? `<span class="no">${num}</span>` : ''}${esc(s.name_zh)}<small lang="ja">${esc(s.name_local)}</small>${KIND[s.kind] ? `<span class="kind k-${s.kind}">${KIND[s.kind]}</span>` : ''}</h4>
    ${farKm ? `<p class="fine">在放大图之外，约 ${farKm} km。</p>` : ''}<p>${esc(s.ritual)}</p>${act}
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
    ? `<p class="lines" lang="ja">${r.lines.map(esc).join('　')}</p><p>第 ${n} 番 · <span lang="ja">${esc(r.rank)}</span>${r.notes.length ? ` · 古注 ${r.notes.length} 条` : ''}</p>`
    : `<p>清水寺缺第 ${n} 番的签诗。</p>`;
}

function renderTarotPanel() {
  const el = $('#ex-tarot');
  if (S.tarotStage === 'idle') {
    el.innerHTML = `<div class="tarot-stage"><h3>水晶球</h3><p class="fine">Rider–Waite–Smith · 1909</p>
      <button type="button" class="ball-btn" data-act="ball" aria-label="点击水晶球，摆出三张牌"><img src="assets/deco/crystal-ball.png" alt="" width="280" height="280"></button>
      <p>点击水晶球，抽一张牌。</p>
      <p class="motto" lang="la">Per aspera ad astra.<span lang="zh-CN">循此苦旅，以达天际</span></p></div>`;
  } else if (S.tarotStage === 'spread') {
    el.innerHTML = `<div class="tarot-stage"><h3>选一张</h3><div class="spread">${[0, 1, 2].map(i => `<button type="button" class="back" data-act="pick" aria-label="第 ${i + 1} 张牌"></button>`).join('')}</div>
      <p class="motto" lang="la">Per aspera ad astra.<span lang="zh-CN">循此苦旅，以达天际</span></p></div>`;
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
  const { summary: s, rows } = S.variants;
  const byN = Object.fromEntries(rows.map(r => [r.n, r]));
  $('#var-figs').innerHTML = [[s.compared, '首可对照'], [s.identical_norm, '首文字相同'], [s.differ, '首有异文'], [s.rank_diff.length, '首吉凶不同']]
    .map(([n, l]) => `<div><div class="fig-n">${n}</div><div class="fig-l">${l}</div></div>`).join('');
  $('#waffle').innerHTML = Array.from({ length: 100 }, (_, i) => {
    const n = i + 1, r = byN[n];
    const cls = !r ? 'miss' : r.ds.length || r.dk.length ? 'diff' : 'same';
    const rank = r && r.rs !== r.rk ? ' rank' : '';
    const label = !r ? '清水寺缺诗' : cls === 'same' ? '文字相同' : '有异文';
    return `<button type="button" role="gridcell" class="cell ${cls}${rank}" data-n="${n}" aria-selected="${n === S.varSel}" aria-label="第 ${n} 番，${label}${rank ? '，吉凶不同' : ''}">${n}</button>`;
  }).join('');
  $('#legend').innerHTML = `<li><i class="cell same"></i>文字相同</li><li><i class="cell diff"></i>有异文</li>
    <li><i style="background:var(--seal);border-radius:50%"></i>吉凶不同</li><li><i class="cell miss"></i>清水寺缺诗</li>`;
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
  let verdict;
  if (!r) verdict = '清水寺缺这一番的签诗。';
  else if (r.glyph_only) verdict = '文字相同，只有新旧字形之别。';
  else if (!r.ds.length && !r.dk.length) verdict = '两寺写法完全相同。';
  else verdict = `有 ${Math.max(r.ds.length, r.dk.length)} 处异文。`;
  if (r && r.rs !== r.rk) verdict += `吉凶不同：浅草寺「${r.rs}」，清水寺「${r.rk}」。`;
  $('#var-detail').innerHTML = `<p class="verdict"><b>第 ${n} 番</b>　${esc(verdict)}</p>
    <div class="pair">
      <div class="pair-col"><h4>浅草寺<span class="${kyoCls(sensoRec.rank)}" lang="ja">${esc(sensoRec.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.s, r.ds) : sensoRec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p></div>
      <div class="pair-col"><h4>清水寺<span class="${kyoCls(k.rank)}" lang="ja">${esc(k.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.k, r.dk) : '<span>（未刊）</span>'}</p></div>
    </div>
    ${k.notes.length ? `<details class="notes"><summary>清水寺古注 · ${k.notes.length} 条</summary><ol lang="ja">${k.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>` : ''}`;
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
    <p><b>模型二 · 短解排序。</b>对每条候选短解计算栏目匹配、主题重合、是否专属本签、与原文的字面相似度、吉凶语气冲突五个特征，加权求和后取最高分。当前权重${rk.trained ? `由 ${rk.trained_on?.rows} 条人工标注训练得到` : '为手设默认值，待人工标注满 60 条后重新训练'}：${Object.entries(rk.w).map(([k, v]) => `${k} ${v}`).join('，')}。</p>
    <h3>抽签</h3>
    <p>每个抽取池均匀随机抽一条，塔罗另随机正逆位。勾选「一事一签」时，用日期、昵称、生辰、问题和签系做种子，同日同问抽到同一支签，每支签被抽中的机会不变。</p>
    <h3>图像与字体</h3>
    <ul><li>首页星图、飞鹤、水晶球：项目团队用图像生成工具创作；全站底图是代码生成的原创矢量图（tools/make_sky.py）。</li>
      <li>塔罗牌图：1909 年 Rider–Waite–Smith 版，Wikimedia Commons 公版扫描。</li>
      <li>中国底图：自然资源部标准地图，审图号 GS(2016)2923号，整幅使用，未作修改。</li>
      <li>日本底图：Natural Earth 1:50m，公有领域。日本板块背景画是代码生成的原创矢量画（tools/make_shrine.py）。</li>
      <li>历法与八字：<a href="https://github.com/6tail/lunar-javascript" target="_blank" rel="noopener">lunar-javascript</a>（MIT），本地文件。</li>
      <li>字形归一表：由 OpenCC 的 jp2t 与 t2s 词典生成的单字对照，用于分类和异文比对。</li>
      <li>字体：拉丁标题用 Cormorant Garamond（SIL OFL 1.1，字体文件随网站发布）；中文用访问者设备上的宋体与无衬线字体。</li>
      <li>背景音乐：「星夜」「签堂」由本站用 Web Audio 在浏览器里实时生成，原创，无版权限制；默认不播放。${bgmTracks().filter(t => !t.group).map(t => `<br>${esc(t.title)}${t.artist ? ` · ${esc(t.artist)}` : ''}${t.license ? `（${esc(t.license)}）` : ''}${t.url ? ` <a href="${esc(t.url)}" target="_blank" rel="noopener">来源</a>` : ''}`).join('')}</li>
      ${bgmCredits().length ? `<li>中式、日式、塔罗三类背景音乐选自以下曲目，均来自 <a href="https://pixabay.com/music/" target="_blank" rel="noopener">Pixabay</a>，按 Pixabay Content License 使用：<ul class="credits">${bgmCredits().map(c => `<li>${esc(c.title)}${c.artist ? ` · ${esc(c.artist)}` : ''}${c.id ? `（Pixabay #${esc(c.id)}）` : ''}</li>`).join('')}</ul></li>` : ''}</ul>`;
}

boot();
