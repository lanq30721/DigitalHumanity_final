import {isGardenName, gardenPools, showGarden} from './garden.js';
import {prepareOracle,showOracle,reflectFace} from './oracle.js?v=16';
import { initBgm, setBgmScene } from './bgm.js?v=19';
import { mapPins, bindAtlas, shelf, suitFrame, bindSuits } from './atlas.js?v=2';
import { culture, rules } from './culture.js?v=21';
import { renderDivMap, leaveDivMap } from './divmap.js?v=19';
import { createStarlight } from './starlight.js?v=16';
const starlight = createStarlight(document.querySelector('.starlight'));
// 赛博占卜 · 页面逻辑。纯静态：所有数据和模型参数都从同源 JSON 读取，运行时不请求外部接口。
import { loadNormMap, norm } from './text.js';
import { IntentModel } from './intent.js';
import { Ranker } from './ranker.js';
import { draw } from './draw.js';
import { compareBooks, setReading, stopReading, japaneseRanks, renderFortune } from './fortune.js?v=29';
// 刚抽出的签才弹吉凶彩蛋；从记录里重开不弹
let freshResult = null;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (url, tries = 2) => {
  try {
    const r = await fetch(url, { cache: 'no-cache' }); // 每次向服务器核对，改了数据马上生效，不会用浏览器里的旧副本
    if (!r.ok) throw new Error(`${url}（${r.status}）`);
    const data = await r.json();
    // 手机包把签库字段名只存一次、默认签谱不重复存，这里还原
    if (url === 'data/draw-pools.json' && data.pools?.cn?.sets?.guanyin) data.pools.cn.records ??= data.pools.cn.sets.guanyin.records;
    if (url === 'data/archive.json' && data.fields) {
      data.items = data.items.map(row => Object.fromEntries(row.map((v, i) => [data.fields[i], v])));
      delete data.fields;
    }
    return data;
  } catch (e) {
    if (tries > 1) { await new Promise(res => setTimeout(res, 400)); return getJSON(url, tries - 1); }
    throw e;
  }
};
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ORDER = ['cn', 'jp', 'tarot'];
const TAROT_EXHIBITS = [1, 17, 18];

const SYS = {
  cn: { trad: '灵签', rite: 'tube' },
  jp: { trad: '御神签', rite: 'box' },
  tarot: { trad: '塔罗牌', rite: 'deck' },
};
// 中国灵签可切换的签系（观音默认，另有关帝、黄大仙）
const hasResult = () => ORDER.some(k => S.results && S.results[k]);
const cnSets = () => S.data?.pools.cn.sets || {};
const cnRule = () => ({guanyin:'gy',guandi:'gd',wongtaisin:'wt'})[S.cnSet];
const cnPool = () => cnSets()[S.cnSet] || S.data?.pools.cn;
// 签系选择器：收起时显示当前签系，展开时三个签系横向排列
function cnPicker() {
  return `<details class="cn-pick">
    <summary aria-label="切换签系，当前为${esc(cnPool().name)}"><span>${esc(cnPool().name)}</span></summary>
    <div class="cn-pick-menu" role="group" aria-label="中国灵签签系">
      ${Object.entries(cnSets()).map(([key, set]) => `<button type="button" data-set="${key}" class="cn-opt" aria-pressed="${key === S.cnSet}">${esc(set.name.replace(/灵签$/, ''))}</button>`).join('')}
    </div>
  </details>`;
}
const CATS = ['学业', '求职', '人际', '感情', '其他'];
const catLabel = c => (c === '其他' ? '通用' : c);
const KIND = { draw: '可抽签', reading: '可查签', demo: '特色签' };
const VIEWS = ['ask', 'draw', 'result', 'history', 'explore'];
const PANELS = { deeds: 3, explore: 0, 'explore-jp': 1, 'explore-tarot': 2, 'explore-ball': 2, 'explore-culture': 3, 'explore-variant': 3, variants: 3, 'explore-atlas': 0 };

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
// 状态。占卜记录和签架另存在这台设备的浏览器里（见「记录与签架」）
// ---------------------------------------------------------------------------
const S = {
  data: null, intent: null, ranker: null, sites: null,
  map: null, kiyo: null, variants: null, corpora: null,
  date: todayStr(), name: '', birth: '', hour: '', seed: true,
  question: '', pred: null, category: '其他', catAuto: true,
  ritualStarted: false, drawn: null, results: {}, round: 0, demo: false, rack: [], history: [], histId: null, fromHist: false, histScroll: null, rackSel: null, rackFresh: null,
  varSel: 33, place: 'tokyo', region: 'ganzhou', panel: 0, cnView: 'sign', jpView: 'sign', tarotStage: 'idle', tarotExhibit: null, cnSet: 'guanyin',
  lotWords: null,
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
// 背景里会闪的星：几十个十字星芒，多放在页面两侧；只动 opacity 和 transform，开销很小
function sprinkleStars() {
  if(matchMedia('(max-width:900px)').matches) return;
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
  // 首页原画会盖住全局星光，在首页背景上方另放一层星光。
  document.querySelector(".sky-art").after(box.cloneNode(true));
}

async function boot() {
  sprinkleStars();
  $('#f-date').value = S.date;
  bindAsk();
  bindDraw();
  bindResult();
  bindExplore();
  bindHistory();
  bindRack();
  initBgm();
  window.addEventListener('hashchange', route);
  bindHeader();
  // 已有签文时，点「问签」回到结果页，不打断这一问；左上角站标总回问签首页，下次起签前可点「回到签文」
  document.addEventListener('click', e => {
    const a = e.target.closest('.top nav a[href="#ask"]');
    if (!a) return;
    if (S.fromHist) { S.fromHist = false; return; } // 刚从谶录看旧签，点「问签」就回问签页
    if (hasResult()) { e.preventDefault(); location.hash = '#result'; }
  });
  $('#crystal-return').addEventListener('click', () => { location.hash = '#result'; });
  try {
    const [pools, , intent, ranker, sites, lotWords] = await Promise.all([
      getJSON('data/draw-pools.json'), loadNormMap(), IntentModel.load(), Ranker.load(), getJSON('data/sites.json'),
      getJSON('data/lot-interpretations.json').catch(() => null),
    ]);
    S.data = pools; S.intent = intent; S.ranker = ranker; S.sites = sites; S.lotWords = lotWords;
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

// 顶栏透明，往下滚时会压在正文上：往下滚就收起，往上滚一点就出来
function bindHeader() {
  let last = window.scrollY, run = 0;
  window.addEventListener('scroll', () => {
    const y = Math.max(0, window.scrollY), dy = y - last;
    last = y;
    if (y < 48) { run = 0; document.body.classList.remove('hdr-off'); return; }
    if (!dy) return;
    if (Math.sign(dy) !== Math.sign(run)) run = 0;
    run += dy;
    if (run > 28) document.body.classList.add('hdr-off');
    else if (run < -10) document.body.classList.remove('hdr-off');
  }, { passive: true });
  // 键盘移到顶栏里时也要看得见
  $('.top').addEventListener('focusin', () => document.body.classList.remove('hdr-off'));
}

function route() {
  let v = location.hash.slice(1) || 'ask';
  if (v !== 'result') document.querySelector('#garden')?.close();
  if (v === 'demo' && S.data) { showDemo(); return; } // 可直接打开的示范：…/#demo
  // 旧的「签库」页已并进勘文，一起叫签库
  if (v === 'sources' || v === 'archive') { history.replaceState(null, '', '#explore'); v = 'explore'; }
  if (v in PANELS) { S.panel = PANELS[v]; v = 'explore'; }
  const toRack = v === 'rack';
  if (toRack && matchMedia('(max-width:849px)').matches) { location.replace('#history'); return; } // 手机不设签架
  if (toRack) v = 'history';
  if (!VIEWS.includes(v)) v = 'ask';
  if (v === 'draw' && !S.ritualStarted) { location.replace('#ask'); return; }
  if (v === 'ask') {
    S.question = $('#f-q').value;
    S.catAuto = true;
    classify();
  }
  const previous = document.body.dataset.view;
  document.body.dataset.view = v;
  setBgmScene(v, v==='result'?0:S.panel);
  if (v !== 'result' && v !== 'history') S.fromHist = false;
  if (v !== 'result') { stopReading(); delete document.body.dataset.reading; const egg = $('#fortune-egg'); if (egg.open) egg.close(); }
  $('#crystal-return').hidden = !hasResult() || v === 'result' || v === 'draw';
  starlight.show(v);
  $$('.view').forEach(el => el.classList.toggle('on', el.dataset.view === v));
  $$('.top nav a').forEach(a => {
    const home = v === 'result' && S.fromHist ? '#history' : '#ask'; // 从谶录「查看」进来的结果仍算谶录
    const cur = a.getAttribute('href') === `#${v}` || (v === 'draw' || v === 'result') && a.getAttribute('href') === home;
    a.setAttribute('aria-current', cur ? 'page' : 'false');
  });
  window.scrollTo(0, 0);
  document.body.classList.remove('hdr-off');

  placeNotes(v);

  if (!S.data) return;
  ({ draw: renderDraw, result: renderResult, history: () => renderJournal(toRack), explore: renderExplore })[v]?.();
  $('#b-hist').hidden = !(v === 'result' && S.fromHist);
  if (v === 'history' && S.histScroll != null) { const y = S.histScroll; S.histScroll = null; requestAnimationFrame(() => window.scrollTo(0, y)); }
  if (v === 'result' && previous !== v && !reduced() && !matchMedia('(max-width:849px)').matches) {
    $$('#slips .slip').forEach((card, i) => card.animate([
      { opacity: .15, transform: 'translateY(18px)' },
      { opacity: 1, transform: 'none' },
    ], { delay: i * 145, duration: 690, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' }));
  }
}

// 浮动音符：首页与来源页的背景里，一枚蓝色渐变、带金光的大音符，周围小音符慢慢飘
const NOTE_VIEWS = new Set(['ask', 'sources']);
let notesEl = null;
function placeNotes(v) {
  if (!notesEl) {
    notesEl = document.createElement('div');
    notesEl.className = 'notes-bg';

    notesEl.innerHTML = '<button type="button" class="nb-big" aria-label="播放背景音乐" aria-pressed="false"></button>';
    notesEl.querySelector('.nb-big').onclick = () => $('#bgm').click();
  }
  if (!NOTE_VIEWS.has(v)) { notesEl.remove(); return; }
  // 首页的星图在 .ask 自己的层里，音符要放进去才不会被盖住
  const host = v === 'ask' ? $('.view.ask') : document.body;
  if (notesEl.parentNode !== host) host.append(notesEl);
  const note = notesEl.querySelector('.nb-big');
  note.setAttribute('aria-pressed', $('#bgm').getAttribute('aria-pressed'));
  note.setAttribute('aria-label', $('#bgm').getAttribute('aria-label'));
}

// ---------------------------------------------------------------------------
// P2 · 输入页
// ---------------------------------------------------------------------------
function updateLunar() {
  $('#lunar').textContent = lunarLine(S.date);
  const jqEl = $('#jq'), ydEl = $('#yd');
  if (!window.Solar || !S.date) { jqEl.textContent = ''; ydEl.innerHTML = ''; return; }
  const { y, m, d } = ymd(S.date);
  const l = window.Solar.fromYmd(y, m, d).getLunar();
  const jq = l.getJieQi() || l.getPrevJieQi().getName();
  const list = a => a.slice(0, 4).map(esc).join('　');
  jqEl.textContent = `节气·${jq}　值宿·${l.getXiu() + l.getZheng() + l.getAnimal()}`;
  ydEl.innerHTML = `<span class="alm yi"><i>宜</i>${list(l.getDayYi())}</span><span class="alm ji"><i>忌</i>${list(l.getDayJi())}</span>`;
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
  const profile = store.get(STORE.profile, {});
  const keys = ['name','birth','hour'];
  for(const key of keys){
    const el = $('#f-'+key);
    el.value = typeof profile[key]==='string' ? profile[key].slice(0,24) : '';
    S[key]=el.value;
    el.addEventListener(key==='name'?'input':'change',()=>{
      S[key]=el.value;
      store.set(STORE.profile,{name:S.name,birth:S.birth,hour:S.hour});
      if(key!=='name') loadLunar().then(renderMingpan);
    });
  }
  $('#clear-profile').onclick=()=>{
    for(const key of keys) S[key]=$('#f-'+key).value='';
    store.set(STORE.profile,{});
    renderMingpan();
  };


  $('#f-seed').addEventListener('change', e => { S.seed = e.target.checked; });
  f.addEventListener('submit', e => { e.preventDefault(); startDraw(); });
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
function computeDraw(sys, eligible) {
  const pool = sys === 'cn' ? cnPool() : S.data.pools[sys];
  const personal = S.seed && (S.name.trim() || S.birth);
  const seedParts = personal ? [S.date, S.name.trim(), S.birth, S.hour, norm(S.question.trim()), sys, S.cnSet, S.round] : null;
  const records = eligible?.[sys] ?? pool.records;
  const d = draw(records.length, { seedParts, withOrientation: sys === 'tarot' });
  return { sys, rec: records[d.index], orient: d.orient, code: d.code, seeded: !!seedParts };
}

function drawTrio() {
  const eligible = isGardenName(S.name) ? gardenPools(S.data.pools) : null;
  const results = Object.fromEntries(ORDER.map(k => [k, computeDraw(k, eligible)]));
  if (eligible) results.cn.garden = true;
  return results;
}

function startDraw() {
  if (!S.data) return;
  S.ritualStarted = true;
  S.drawn = null;
  S.demo = false; S.fromHist = false;
  if (location.hash === '#draw') route(); else location.hash = '#draw';
}

const DECK_LAYOUT = [
  [-57, 15, -39], [57, 15, 39], [-41, 3, -26], [41, 3, 26],
  [-22, -4, -13], [22, -4, 13], [0, -7, 0],
];
const TAROT_DECK = `<span class="tarot-deck" aria-hidden="true">${DECK_LAYOUT.map(([x, y, a], i) =>
  `<span class="reveal-face reveal-back deck-card" style="--deck-x:${x};--deck-y:${y};--deck-angle:${a}deg;--deck-i:${i}"><span>✦</span></span>`).join('')}</span>`;

const RITE_ART = {
  tube: `<img class="nanmu-lots" src="assets/deco/nanmu-lots.webp?v=2" alt="">`,
  box: `<span class="omikuji-case" aria-hidden="true"><img src="assets/deco/omikuji-lacquer.webp" alt=""><i class="omikuji-stick"></i></span>`,
  deck: TAROT_DECK,
};

function renderDraw() {
  prepareOracle();
  S.drawn = null;
  const dq = $('#draw-q');
  dq.textContent = S.question.trim() ? `「${S.question.trim()}」` : '无言的叩问 · 不落一字，也可起签。';
  dq.classList.toggle('q-empty', !S.question.trim());
  $('#draw-title').textContent='签筒已启';
  $('#altar').classList.remove('skipped');
  $('#altar').innerHTML = ORDER.map((k, i) => {
    const pool = k === 'cn' ? cnPool() : S.data.pools[k];
    const special = isGardenName(S.name);
    const cap = special && k !== 'tarot' ? SYS[k].trad : k === 'tarot' ? `${SYS[k].trad}
      <small class="rite-source">${pool.name.split(' ').map(part=>`<span>${esc(part)}</span>`).join(' ')}</small>` : `${esc(pool.name)}
      <small class="rite-count">${pool.count} ${k === 'tarot' ? '张' : '首'}</small>`;
    return `<div class="rite ${SYS[k].rite}" data-sys="${k}">
      <div class="rite-stage" data-light="${i}">
        <div class="scene-art" aria-hidden="true">${Array.from({length:k==='cn'?3:12},(_,n)=>`<i style="--n:${n}"></i>`).join('')}</div>
        <div class="rite-obj">${RITE_ART[SYS[k].rite]}</div>
        ${k === 'jp' ? '<img class="rite-ginkgo" src="assets/deco/rite-ginkgo.webp" alt="">' : ''}
        ${k === 'cn' && !special ? cnPicker() : ''}
        <div class="reveal-card" aria-hidden="true"></div>
      </div>
      <div class="rite-cap">${cap}</div>
      <div class="rite-out" aria-live="polite"></div>
    </div>`;
  }).join('');
  $('#b-shake').hidden = false; $('#b-shake').disabled = false;
  $('#b-open').hidden = true;
}

function jpVerdict(rec) {
  return `<span class="jp-verdict">第${cnNum(rec.number)}番<i>·</i>${esc(rec.rank)}</span>`;
}

function outLabel(r) {
  const { rec } = r;
  // 等级与签号同排，和右边「第N番·吉」对齐，便于直接对比
  if (r.sys === 'cn') return `<span class="jp-verdict">第${cnNum(rec.number)}签${rec.grade ? `<i>·</i>${esc(rec.grade)}` : ''}</span><small>${esc(rec.title)}</small>`;
  if (r.sys === 'jp') return `${jpVerdict(rec)}<small lang="ja">${esc(rec.lines[0])}</small>`;
  return `${roman(rec.number)} · ${esc(rec.name_zh)}<small>${r.orient === 'rev' ? '逆位' : '正位'} · ${esc(rec.name_en)}</small>`;
}

// 取本次 RWS 扫描的真实比例，使同场两张签纸跟随它，牌名保留在原图内。
function alignScan(root) {
  root.style.removeProperty('--ratio');
  const img = root.querySelector('.reveal-front img, .tarot-fig img');
  if (!img) return;
  const sync = () => {
    if (root.contains(img) && img.naturalHeight)
      root.style.setProperty('--ratio', String(img.naturalWidth / img.naturalHeight));
  };
  if (img.complete) sync();
  else img.addEventListener('load', sync, { once:true });
}

function paperFace(sys, rec) {
  const jp = sys === 'jp';
  // Four lines, read from right to left. Five- and seven-character verses
  // both finish in 1.99s. Keep live text sharp while the ink settles.
  const lines = rec.lines.map((line, col) => {
    const chars = Array.from(line);
    return '<span>'+chars.map((char,i) => {
      const at = col*430 + Math.round(360*i/Math.max(1,chars.length-1));
      return '<i style="--ink-at:'+at+'ms">'+esc(char)+'</i>';
    }).join('')+'</span>';
  });
  return `<div class="paper paper-${sys}">
    <b>第${cnNum(rec.number)}${jp?'番':'簽'}</b>
    <p lang="${jp?'ja':'zh-Hant'}">${lines.join('')}</p>
    ${jp?`<strong lang="ja">${esc(rec.rank)}</strong>`:''}</div>`;
}

function revealFaces({ sys, rec, orient }) {
  if (sys !== 'tarot') return paperFace(sys, rec);
  return `<div class="reveal-turn"><div class="reveal-face reveal-back"></div>
    <div class="reveal-face reveal-front"><img src="${esc(rec.image)}" alt="" class="${orient === 'rev' ? 'rev' : ''}"></div></div>`;
}

function bindDraw() {
  const altar = $('#altar');
  altar.addEventListener('click', e => {
    if(e.target.closest('.rite-obj') && !$('#b-shake').hidden && !$('.cn-pick[open]',altar)) {
      $('#b-shake').click();
      return;
    }
    const option = e.target.closest('.cn-opt');
    if (!option) return;
    S.cnSet = option.dataset.set;
    renderDraw();
    $('.cn-pick summary', altar).focus({preventScroll:true});
  });
  altar.addEventListener('keydown', e => {
    const picker = e.target.closest('.cn-pick[open]');
    if (picker && e.key === 'Escape') {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  document.addEventListener('click', e => {
    const picker = $('.cn-pick[open]', altar);
    if (picker && !picker.contains(e.target)) picker.open = false;
  });
  $('#b-shake').addEventListener('click', async () => {
    const btn = $('#b-shake');
    btn.disabled = true;
    const drawn = drawTrio();
    if (drawn.cn.garden) {
      const book = Object.values(cnSets()).find(set => set.records.includes(drawn.cn.rec));
      $('#altar [data-sys="cn"] .rite-cap').textContent = book.name;
      $('#altar [data-sys="jp"] .rite-cap').textContent = S.data.pools.jp.name;
    }
    // 摇签即定签。动画和展阅都可能被导航打断。
    S.drawn = drawn;
    S.results = drawn;
    freshResult = drawn;
    addHistory(drawn);
    $('.cn-pick', altar)?.remove();
    const rites = $$('#altar .rite');
    const isCurrent = () => document.body.dataset.view === 'draw' && S.drawn === drawn;
    btn.hidden=true;
    for (const el of rites) {
      $('.reveal-card', el).innerHTML = revealFaces(drawn[el.dataset.sys]);
    }
    alignScan(altar);
    starlight.show('');
    try {
      await showOracle(isCurrent,rites,drawn.tarot.orient==='rev');
    } catch (error) {
      console.warn('彩绘加载失败，直接揭签', error);
    }
    if(!isCurrent()) return;
    starlight.show('draw');
    altar.classList.add('skipped');
    for (const el of rites) {
      el.classList.add('dealing','done');
      $('.rite-out', el).innerHTML = outLabel(drawn[el.dataset.sys]);
    }
    const open = $('#b-open');
    open.hidden = false;
    $('#draw-title').textContent='三签已定';
    open.focus({preventScroll:true});
  });
  $('#b-open').addEventListener('click', e => {
    if (!S.drawn || e.currentTarget.hidden) return;
    S.drawn = null;
    location.hash = '#result';
  });
}

function showDemo() {
  const P = S.data.pools;
  S.cnSet = 'guanyin';
  S.question = '眼下这一步，宜进还是宜守？';
  S.catAuto = true;
  classify();
  S.results = {
    cn: { sys: 'cn', rec: P.cn.records.find(r => r.number === 29), orient: null, code: 'DEMO29' },
    jp: { sys: 'jp', rec: P.jp.records.find(r => r.number === 1), orient: null, code: 'DEMO01' },
    tarot: { sys: 'tarot', rec: P.tarot.records.find(r => r.number === 1), orient: 'up', code: 'DEMO-I' },
  };
  S.demo = true; S.histId = null; S.fromHist = false;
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
  $('#b-hist').addEventListener('click', () => { location.hash = '#history'; });
  $('#b-again').addEventListener('click', () => {
    S.round += 1;
    startDraw();
  });
  // 只有「另立一问」把问签页还原到初始
  $('#b-new').addEventListener('click', () => {
    S.results = {}; S.demo = false; S.histId = null; S.fromHist = false;
    $('#f-q').value = ''; S.question = '';
    location.hash = '#ask';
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
    if (t.dataset.act === 'variant') { openVariant(t.dataset.n); }
    if (t.dataset.act === 'open-basis') {
      const details = t.closest('article').querySelector('details.basis');
      if (details) { details.open = true; details.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    }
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

// A phone shows the three readings at different times. Animate each only on first sight.
let revealObserver;
function revealSlips(host) {
  revealObserver?.disconnect();
  if (reduced() || !window.IntersectionObserver) return;
  const faces = host.querySelectorAll('.slip-main');
  // 揭开之前先藏着，免得字先出现再闪一下
  faces.forEach(el => el.closest('.slip').classList.add('waiting'));
  // 吉凶彩蛋盖在上面时，等它关了再揭
  const egg = $('#fortune-egg');
  if (egg?.open) {
    egg.addEventListener('close', () => { if (document.body.dataset.view === 'result') revealSlips(host); }, { once: true });
    return;
  }
  host.querySelectorAll('.water-card').forEach(reflectFace);
  revealObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) if (entry.intersectionRatio >= .15) {
      const slip = entry.target.closest('.slip');
      slip.classList.remove('waiting');
      slip.classList.add('revealing');
      observer.unobserve(entry.target);
    }
  }, { threshold: .15 });
  faces.forEach(el => revealObserver.observe(el));
}

function slipHTML(r) {
  const { rec, sys } = r;
  const pool = sys === 'cn' ? cnPool() : S.data.pools[sys];
  const pick = S.ranker.select(rec, r.orient, S.category);
  const note = S.ranker.note(rec, r.orient);
  const w = S.lotWords?.by_id?.[rec.id] || null;
  const tags = tagsOf(r);
  const tagLine = `<p class="tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</p>`;
  let main, focus, basis;

  if (sys === 'cn') {
    const star = rec.has_variant ? '<sup>＊</sup>' : '';
    const grade = rec.grade ? `<span class="grade">${esc(rec.grade)}</span>` : '';
    main = `<div class="slip-main">${paperFace(sys, rec)}<div class="facts">第${cnNum(rec.number)}签${star} ${grade}<small>${esc(rec.title)}</small></div></div>`;
    focus = `${tagLine}${w?.解语
      ? `<p lang="zh-Hant">${esc(w.解语)}</p>`
      : `<p lang="zh-Hant">${esc(rec.reading_src[0] || '')}</p><p class="cite">项目短解</p>`}`;
    const ann = (rec.full_reading || []).map(a => `<dt>${esc(a.label)}</dt><dd lang="zh-Hant">${esc(a.text)}</dd>`).join('');
    const vnote = rec.variant?.note ? `<dt>校勘／异文</dt><dd lang="zh-Hant">${esc(rec.variant.note)}</dd>` : '';
    basis = `<dt>原诗</dt><dd class="orig" lang="zh-Hant">${rec.lines.map(esc).join('<br>')}</dd>
      ${rec.story?.length ? `<dt>典故</dt><dd lang="zh-Hant">${rec.story.map(esc).join('；')}</dd>` : ''}
      ${ann}${vnote}`;
  } else if (sys === 'jp') {
    const kyo = rec.rank_key === 'kyo';
    main = `<div class="slip-main">${paperFace(sys, rec)}<div class="facts">${jpVerdict(rec)}</div></div>`;
    focus = `${tagLine}${w?.解语 ? `<p lang="zh-Hant">${esc(w.解语)}</p>` : ''}${kyo ? '<p>浅草寺允许把凶签系在指定的签架上。</p>' : ''}`;
    basis = `<dt>签诗（校合本）</dt><dd class="orig" lang="ja">${rec.lines.map(esc).join('<br>')}</dd>
      <dt>清水寺同号</dt><dd><button type="button" class="link" data-act="variant" data-n="${rec.number}">看第 ${rec.number} 番的两寺异文对照</button></dd>`;
  } else {
    const rev = r.orient === 'rev';
    main = `<div class="slip-main" style="grid-template-columns:1fr"><div class="tarot-fig">
      <span class="water-card"><span class="water-window"><img src="${esc(rec.image)}" alt="${esc(rec.name_zh)}（${rev ? '逆位' : '正位'}）" class="${rev ? 'rev' : ''}" width="132" height="222"></span></span>
      <div><div class="tarot-name">${roman(rec.number)} · ${esc(rec.name_zh)} · ${rev ? '逆位' : '正位'}<small>${esc(rec.name_en)}</small></div></div></div></div>`;
    const tw = w ? (rev ? w['逆位'] : w['正位']) : null;
    const flip = w ? (rev ? w['正位'] : w['逆位']) : null;
    const flipText = flip?.迷津 || flip?.解语 || '';
    focus = `${tagLine}${tw ? `<p lang="zh-Hant">${esc(tw.解语)}</p>` : note ? `<p>${esc(note.text_zh)}</p>` : ''}${flipText ? `<p class="flip-read"><b>${rev ? '若为正位' : '若为逆位'}</b>${esc(flipText)}</p>` : ''}`;
    const corr = rec.correspondence || {};
    basis = `<dt>Waite 牌义（${rev ? 'Reversed' : 'Upright'}，${esc(rec.section || 'Part III')}）</dt><dd lang="en">${esc(rev ? rec.meaning_rev : rec.meaning_up)}</dd>
      ${corr.title ? `<dt>金色黎明对应</dt><dd lang="en">${esc([corr.title, corr.hebrew_letter, corr.planet, corr.zodiac].filter(Boolean).join(' · '))}</dd>` : ''}
      <dt>牌图</dt><dd>1909 年 Rider–Waite–Smith 版，公版扫描。<a href="${esc(rec.image_src_url)}" target="_blank" rel="noopener">Commons 文件页</a></dd>`;
  }

  const mj = lotMijin(r);
  const hint = mj ? `<p class="hint-text">${esc(mj)}</p>` : (pick ? `<p class="hint-text">${sentence(pick.item.text_zh)}</p>` : '');
  const src = pool.source;
  const foot = sys === 'jp'
    ? `<button type="button" class="btn ink" data-act="tie" data-sys="jp"${S.rack.some(x => x.id === rec.id) ? ' disabled' : ''}>${S.rack.some(x => x.id === rec.id) ? '已系上签架' : rec.rank_key === 'kyo' ? '把凶签系到签架' : '系到签架'}</button>`
    : '';
  return `<article class="slip slip-${sys}" data-music="${sys}">
    <header class="slip-head">${sys === 'tarot' ? `<b>${SYS[sys].trad}</b><span>${esc(pool.name)}</span>` : `<b>${esc(pool.name)}</b>`}</header>
    ${main}
    <section class="sec"><h4>${{'cn':'签中指要','jp':'签言解语','tarot':'牌面释读'}[sys] || '指要'}</h4>${focus}</section>
    ${hint ? `<section class="sec"><h4>迷津一点</h4>${hint}</section>` : ''}
    <details class="basis sec"><summary>原文与出处</summary><dl>${basis}
      <dt>出处</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a></dd></dl></details>
    ${foot ? `<footer class="slip-foot">${foot}</footer>` : ''}
    ${sys === 'cn' && rec.has_variant ? '<p class="vnote">＊ 异文见<button type="button" class="link" data-act="open-basis">「原文与出处」</button>。</p>' : ''}
  </article>`;
}

function renderResult() {
  // 历史记录可能来自另一部签谱。
  const book = Object.entries(cnSets()).find(([,pool])=>pool.records.some(r=>r.id===S.results.cn?.rec.id));
  if(book) S.cnSet=book[0];
  const reading = () => setReading(i=>setBgmScene('result',i));
  const list = ORDER.filter(k => S.results[k]).map(k => S.results[k]);
  const q = S.question.trim();
  $('#r-q').textContent = q;
  $('#r-q').hidden = !q;
  const meta = [S.demo ? '<span class="badge">示例</span>' : '', esc(S.date), esc(lunarLine(S.date)), esc(baziLine()), S.name.trim() ? `为 ${esc(S.name.trim())} 所抽` : '']
    .filter(Boolean).map(part => `<span>${part}</span>`).join('');
  $('#r-meta').innerHTML = meta;
  $('#r-cats').innerHTML = catChips(S.category);
  const celebrate = freshResult === S.results;
  freshResult = null;
  const garden = S.results.cn?.garden;
  renderFortune(S.results, celebrate && !garden);
  if (celebrate && garden) showGarden(S.results, cnPool().name);
  if (!list.length) {
    $('#slips').className = 'slips';
    $('#slips').innerHTML = '<p class="empty">尚未起签。<a href="#ask">先立一问</a>，或回首页试观一例。</p>';
    $('#compare').innerHTML = '';
    reading();
    renderRackLine();
    return;
  }
  $('#slips').className = `slips${list.length === 1 ? ' one' : ''}`;
  $('#slips').innerHTML = list.map(slipHTML).join('');
  alignScan($('#slips'));
  revealSlips($('#slips'));
  const compare = $('#compare');
  compare.replaceChildren();
  const {cn,jp,tarot} = S.results;
  // 只有观音灵签与浅草寺观音百签同源，才做中日对读
  if(cn && jp && S.cnSet==='guanyin') compareBooks(compare,[
    {pool:cnPool(),rule:cnRule(),rec:cn.rec},
    {pool:S.data.pools.jp,rule:'ss',rec:jp.rec}
  ],rules);
  reading();
  renderRackLine();
}

// 解签语料里每签（塔罗分正逆位）专属的「迷津一点」；没有时退回分类器挑的短句
function lotMijin(r) {
  const w = S.lotWords?.by_id?.[r.rec.id];
  if (!w) return null;
  return (r.sys === 'tarot' ? w[r.orient === 'rev' ? '逆位' : '正位']?.迷津 : w.迷津) || null;
}

function renderRackLine() {
  const n = S.rack.length;
  $('#r-rack').innerHTML = n ? `<a href="#rack">签架已悬 ${n} 支 →</a>` : '';
}

// ---------------------------------------------------------------------------
// 记录与签架：存在这台设备的浏览器里（localStorage），不上传
// ---------------------------------------------------------------------------
const STORE = { profile:'cyberdiv.profile.v1', hist: 'cyberdiv.history.v1', rack: 'cyberdiv.rack.v1' };
const HIST_MAX = 300;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 浏览器禁用存储时，只在本次打开期间有效 */ } },
};
const saveHistory = () => store.set(STORE.hist, S.history);
const saveRack = () => store.set(STORE.rack, S.rack);
const recById = (sys, id) => {
  if (sys === 'cn') {
    for (const s of Object.values(cnSets())) {
      const r = s.records.find(r => r.id === id);
      if (r) return r;
    }
    return S.data.pools.cn?.records.find(r => r.id === id);
  }
  return S.data.pools[sys]?.records.find(r => r.id === id);
};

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
    if (k === 'cn') return `<div class="hr" data-music="${k}"><b>灵签</b><span>第${cnNum(r.rec.number)}签</span><small lang="zh-Hant">${r.rec.grade ? esc(r.rec.grade) + ' · ' : ''}${esc(r.rec.title)}</small></div>`;
    if (k === 'jp') return `<div class="hr" data-music="${k}"><b>御神签</b><span>第${cnNum(r.rec.number)}番 · <em class="rank${kyoCls(r.rec.rank)}" lang="ja">${esc(r.rec.rank)}</em></span><small lang="ja">${esc(r.rec.lines[0])}……</small></div>`;
    return `<div class="hr hr-tarot" data-music="${k}"><img src="${esc(r.rec.image)}" alt="" class="${r.orient === 'rev' ? 'rev' : ''}" width="36" height="60" loading="lazy"><div><b>塔罗牌</b><span>${esc(r.rec.name_zh)} · ${r.orient === 'rev' ? '逆位' : '正位'}</span><small>${esc(r.rec.name_en)}</small></div></div>`;
  };
  const asked = h.date && h.date !== dayKey(h.at) ? `<span class="hi-for">问的是 ${Number(h.date.slice(5, 7))}月${Number(h.date.slice(8))}日</span>` : '';
  const jp = R.jp && !S.rack.some(x => x.id === R.jp.rec.id);
  return `<article class="hist-item" data-id="${esc(h.id)}">
    <div class="hi-top"><time datetime="${esc(h.at)}">${hhmm(h.at)}</time><span class="chip-s">${esc(catLabel(h.cat))}</span>${asked}</div>
    <p class="hi-q">${h.q ? esc(h.q) : '<span class="muted">无言之问</span>'}</p>
    <div class="hi-res">${ORDER.map(tile).join('')}</div>
    <div class="hi-act"><button type="button" class="btn sm-text primary" data-act="open">查看</button>${jp ? '<button type="button" class="btn sm-text" data-act="tie">系到签架</button>' : ''}<button type="button" class="link muted" data-act="del">删除</button></div>
  </article>`;
}

function renderJournal(toRack) {
  document.body.dataset.journal = toRack ? 'rack' : 'list';
  $('#history-panel').hidden = toRack;
  $('#rack-panel').hidden = !toRack;
  for (const link of $$('.hist-switch a')) {
    link.setAttribute('aria-current',link.hash===(toRack?'#rack':'#history')?'page':'false');
  }
  if (toRack) renderRackView();
  else renderHistory();
}

function renderHistory() {
  const H = S.history;
  $('#hist-clear').hidden = !H.length;
  if (!H.length) {
    $('#hist-sub').textContent = '';
    $('#hist-list').innerHTML = '<div class="hist-empty"><p>还没有抽签记录。</p><a class="btn primary" href="#ask">立问起签</a></div>';
    return;
  }
  const ranks = {};
  for (const h of H) { const r = h.res.jp && recById('jp', h.res.jp.id); if (r) ranks[r.rank] = (ranks[r.rank] || 0) + 1; }
  const order = [...japaneseRanks].reverse();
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
      S.fromHist = true; S.histScroll = window.scrollY;
      S.question = h.q;
      S.category = h.cat; S.catAuto = false;
      if (h.date) { S.date = h.date; $('#f-date').value = h.date; updateLunar(); }
      location.hash = '#result';
    }
    if (t.dataset.act === 'tie') { const r = resultsOf(h).jp; if (r) { tie(r.rec); renderHistory(); } }
    if (t.dataset.act === 'del') { S.history = S.history.filter(x => x !== h); saveHistory(); renderHistory(); }
  });
  $('#hist-clear').addEventListener('click', () => {
    if (!confirm('清空全部谶录？清空后无法恢复。')) return;
    S.history = []; saveHistory(); renderHistory();
  });
}

// ---------------------------------------------------------------------------
// 签架：四道绳，每道十六个位置；新系上的签按固定的乱序落位，看起来像真的签架
// ---------------------------------------------------------------------------
const RACK = { w: 1000, h: 666.667, ropes: [313, 400, 487, 574], x0: 103, x1: 895, sag: 10, per: 16 };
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
  const x = RACK.x0 + 26 + (RACK.x1 - RACK.x0 - 52) * (j + .5) / RACK.per + (u - .5) * 8;
  const t = (x - RACK.x0) / (RACK.x1 - RACK.x0);
  return { x, y: RACK.ropes[rope] + 4 * t * (1 - t) * RACK.sag, r: (hashOf(id + ':angle') - .5) * 16 };
}

function rackFrameSVG() {
  const { w, h, x0, x1, sag } = RACK;
  const ropes = RACK.ropes.map(y => `<path d="M${x0} ${y} Q${w / 2} ${y + 2 * sag} ${x1} ${y}"/>`).join('');
  const bindings = RACK.ropes.map(y => [x0, x1].map(x =>
    `<rect x="${x - 23}" y="${y - 7}" width="46" height="14" rx="3" fill="url(#rk-twine)"/>`
  ).join('')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">
    <defs><pattern id="rk-twine" width="4" height="5" patternUnits="userSpaceOnUse">
      <rect width="4" height="5" fill="#967048"/><path d="M0 1H4" stroke="#ecd2a2" stroke-width="2"/>
    </pattern></defs>
    <g fill="none" stroke-linecap="round">
      <g stroke="#794636" stroke-width="5">${ropes}</g>
      <g stroke="#c68b58" stroke-width="3.6">${ropes}</g>
      <g stroke="#ffdfaa" stroke-width="1.8" stroke-dasharray=".7 4">${ropes}</g>
    </g>${bindings}
  </svg>`;
}

function renderRackView() {
  const n = S.rack.length;
  $('#rk-sub').innerHTML = n ? `已系上 <b class="rk-n">${n}</b> 支` : '御神签可系于此';
  $('#rk-clear').hidden = !n;
  const knots = S.rack.map((k, i) => {
    const rec = recById('jp', k.id);
    const { x, y, r } = slotXY(SLOT_ORDER[i], k.id);
    const label = `第${cnNum(rec.number)}番 ${rec.rank}`;
    // 迎风：风从左往右吹，越靠右越晚摆起；每支签的快慢、摆幅各自不同
    const u = hashOf(k.id + ':wind');
    const sway = `--sw-d:${(4.6 + u * 2.2).toFixed(2)}s;--sw-f:${(2.2 + hashOf(k.id + ':flut') * 1.1).toFixed(2)}s;--sw-a:${(2.2 + u * 2).toFixed(1)}deg;--sw-del:${(-(x / RACK.w) * 2.4 - u * 1.5).toFixed(2)}s`;
    return `<button type="button" class="knot${k.id === S.rackSel ? ' sel' : ''}${k.id === S.rackFresh ? ' fresh' : ''}" data-id="${esc(k.id)}"
      style="left:${pct(x, RACK.w)};top:${pct(y, RACK.h)};--r:${r.toFixed(1)}deg;--length:${(.9 + hashOf(k.id + 'fold') * .13).toFixed(2)};${sway}" aria-pressed="${k.id === S.rackSel}" aria-label="${esc(label)}">
      <span class="k-tail${kyoCls(rec.rank)}" lang="ja">${esc(rec.rank)}</span></button>`;
  }).join('');
  $('#rk-frame').style.setProperty('--ar', RACK.w / RACK.h);
  $('#rk-frame').innerHTML = rackFrameSVG() + knots;
  S.rackFresh = null;
  renderRackDetail();
}

function renderRackDetail() {
  const el = $('#rk-detail');
  const k = S.rack.find(x => x.id === S.rackSel);
  el.dataset.state = k ? 'sel' : S.rack.length ? 'idle' : 'empty';
  if (!k) {
    el.innerHTML = S.rack.length
      ? `<h3>择一签细阅</h3><p class="muted">架上之签留作纪念；满 ${RACK.slots} 支后，新签至则最早一支先让位。</p>`
      : '<h3>签架尚空</h3><p class="muted">抽得御神签后，于签纸下点「系到签架」，签即悬于此。逢凶签，依浅草旧俗系于架上，留厄于寺。</p>';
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
    if (!k && !S.rackSel) return;
    S.rackSel = !k || S.rackSel === k.dataset.id ? null : k.dataset.id;
    $$('#rk-frame .knot').forEach(b => { const on = b.dataset.id === S.rackSel; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
    renderRackDetail();
  });
  $('#rk-detail').addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    if (t.dataset.act === 'variant') { openVariant(t.dataset.n); }
    if (t.dataset.act === 'untie') { S.rack = S.rack.filter(x => x.id !== S.rackSel); S.rackSel = null; saveRack(); renderRackView(); }
  });
  $('#rk-clear').addEventListener('click', () => {
    if (!confirm('把签架上的签全部取下？')) return;
    S.rack = []; S.rackSel = null; saveRack(); renderRackView();
  });
}

// ---------------------------------------------------------------------------
// P3 · 探索
// ---------------------------------------------------------------------------
function openVariant(n) {
  S.varSel = Number(n) || 1;
  if (location.hash === '#explore-variant') route();
  else location.hash = '#explore-variant';
}

function bindExplore() {
  const track = $('#ex-track');
  const go = i => {
    S.panel = Math.max(0, Math.min(3, i));
    if (S.panel === 3) culture(getJSON, showPair);
    history.replaceState(null,'','#'+['explore','explore-jp','explore-tarot','explore-culture'][S.panel]);
    track.scrollTo({left:S.panel*track.clientWidth,behavior:'instant'});
    syncTabs();
  };
  $$('.ex-tabs button').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.i))));
  $('#ex-prev').addEventListener('click', () => go(S.panel - 1));
  $('#ex-next').addEventListener('click', () => go(S.panel + 1));
  track.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(S.panel + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(S.panel - 1); }
  });
  let ts = 0;
  track.addEventListener('scroll', () => {
    clearTimeout(ts);
    ts = setTimeout(() => {
      if(!track.clientWidth) return;
      const i=Math.max(0,Math.min(3,Math.round(track.scrollLeft/track.clientWidth)));
      if(i!==S.panel){
        S.panel=i;
        history.replaceState(null,'','#'+['explore','explore-jp','explore-tarot','explore-culture'][i]);
        syncTabs();
      }
    }, 80);
  });
  document.addEventListener('dh-goto', () => go(3));
  document.addEventListener('dm-sign', e => { S.cnView = 'sign'; S.region = e.detail; renderCN(); go(0); });
  const ex = $('.explore');
  ex.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const a = t.dataset.act;
    if (a === 'region') {
      S.region = t.dataset.id;
      libPin('cn', t.dataset.id);
      renderCN();
      $('#ex-cn .atlas-pin[aria-pressed="true"]')?.focus({preventScroll:true});
    }
    if (a === 'place') { S.place = t.dataset.id; libPin('jp', t.dataset.id); renderJP(); }
    if (a === 'exview') {
      if (t.dataset.k === 'cn') { S.cnView = t.dataset.v; renderCN(); } else { S.jpView = t.dataset.v; renderJP(); }
      $(`#ex-${t.dataset.k} [data-act="exview"][aria-selected="true"]`)?.focus({ preventScroll: true });
    }
    if (a === 'site') { const li = $(`#site-${t.dataset.id}`); li?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest' }); li?.querySelector('button, a')?.focus({ preventScroll: true }); }
    if (a === 'lookup') lookupKiyo();
    if (a === 'to-variants') { openVariant(t.dataset.n); }
    if (a === 'show-deck') { S.tarotStage = 'spread'; renderTarotPanel(); }
    if (a === 'show-card') {
      S.tarotExhibit = S.data.pools.tarot.records.find(rec => rec.number === Number(t.dataset.number));
      S.tarotStage = 'flipped';
      renderTarotPanel();
    }
    if (a === 'tarot-next') stepTarot(1);
    if (a === 'tarot-dot') stepTarot(Number(t.dataset.i) - TAROT_EXHIBITS.indexOf(S.tarotExhibit.number));
  });
  ex.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.id === 'kiyo-n') { e.preventDefault(); lookupKiyo(); }
    if (e.key === 'Escape' && e.target.matches('.lib-q') && e.target.value) { e.preventDefault(); e.target.value = ''; libType(e.target); }
  });
  ex.addEventListener('click', libClick);
  ex.addEventListener('input', e => { if (e.target.matches('.lib-q')) libType(e.target); });
  // 古籍别卷里收进签库的两部，直接在签库里翻
  ex.addEventListener('lib-open', e => libOpen('cn', e.detail.set, 'shelf'));
  $('#ex-cred').addEventListener('toggle', e => { if (e.target.open) renderCredits(); });
}

function syncTabs() {
  $$('.ex-panel').forEach((panel,i)=>{
    panel.classList.toggle('current',i===S.panel);
    panel.inert=i!==S.panel;
  });
  if(document.body.dataset.view==='explore') setBgmScene('explore', S.panel);

  $$('.ex-tabs button').forEach(b => b.setAttribute('aria-selected', String(Number(b.dataset.i) === S.panel)));
  $('#ex-prev').disabled = S.panel === 0;
  $('#ex-next').disabled = S.panel === 3;
}

async function renderExplore() {
  syncTabs();
  loadArchive().then(() => ORDER.forEach(k => k !== 'tarot' || LIB.tarot.open ? libRender(k) : null)).catch(() => {});
  requestAnimationFrame(() => { const t = $('#ex-track'); t.scrollTo({ left: S.panel * t.clientWidth, behavior: 'instant' }); });
  renderCN();
  renderTarotPanel();
  culture(getJSON, showPair, ['#explore-variant','#variants'].includes(location.hash));
  renderVariants();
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
// 中国、日本两块面板各有两种看法：原来的签谱地图，和「占卜地图」（各地卜法，每处一支签）
const VIEWS_OF = { cn: [['sign', '灵签源流'], ['atlas', '占卜地图']], jp: [['sign', '关西到关东'], ['atlas', '占卜地图']] };
function viewSwitch(k) {
  const cur = k === 'cn' ? S.cnView : S.jpView;
  return `<div class="ex-switch" role="tablist" aria-label="切换地图">${VIEWS_OF[k].map(([v, l]) =>
    `<button type="button" role="tab" data-act="exview" data-k="${k}" data-v="${v}" aria-selected="${v === cur}">${l}</button>`).join('')}</div>`;
}
function renderAtlasView(k) {
  const el = $(k === 'cn' ? '#ex-cn' : '#ex-jp');
  el.classList.add('is-atlas', 'dm-host');
  const title = k === 'cn' ? '中国 · 占卜地图' : '日本 · 占卜地图';
  const sub = k === 'cn' ? '34 个省级行政区 · 点签看当地卜法' : '47 个都道府县 · 点地区放大，点签看卜法';
  renderDivMap(el, k, getJSON, esc, `<div class="ex-head"><h3>${title}</h3>${viewSwitch(k)}</div><p class="dm-sub">${sub}</p>`);
}
function leaveAtlasView(el) {
  if (!el.classList.contains('is-atlas')) return;
  leaveDivMap(el);
  el.classList.remove('is-atlas', 'dm-host');
}

function renderCN() {
  if (S.cnView === 'atlas') return renderAtlasView('cn');
  leaveAtlasView($('#ex-cn'));
  const regions = S.sites.cn;
  const sel = regions.find(r => r.id === S.region) || regions[0];
  const { w: W, h: H } = CN_MAP;
  $('#ex-cn').innerHTML = `<div class="stage">
      <div class="ex-head"><h3>中国灵签与《周易》</h3>${viewSwitch('cn')}</div>
      <div class="chart-box"><div class="chart cn-map" style="--ar:${W / H}">
        <img src="${CN_MAP.src}" alt="中国地图（自然资源部标准地图，审图号 GS(2016)2923号）" width="${W}" height="${H}" decoding="async">
        ${mapPins(regions, sel.id, esc)}
      </div></div>
      ${shelf()}
    </div>
    ${libHostHTML('cn')}`;
  libRender('cn');
}

// 中国地点卡：当地有哪些签谱，每套都能直接翻签诗
function cnPlaceHTML(sel) {
  return `<h3>${esc(sel.name)}<small>${esc(sel.role || "文化地标")}</small></h3><p class="sub">${esc(sel.intro)}</p>
      <ul class="list">${sel.corpora.map(c => {
        const n = corpusCount(c.id, c.count), set = arSet(c.id);
        return `<li class="item"><h4>${esc(c.name)}<small>${esc(c.temple)}</small>${c.pool ? '<span class="kind k-draw">可抽签</span>' : '<span class="kind">已收录</span>'}</h4>
          <p>${n ? `${n} ${c.id==="yijing-64"?"卦":c.id.startsWith("tainan-")?"条":"首"}` : ''}${c.pool ? ' · 原文与白话解析' : ''}</p>
          <div class="lib-acts">${set ? `<button type="button" class="btn lib-open" data-lib="open" data-set="${esc(set.id)}">翻阅签诗<small>${set.count}</small></button>` : ''}
          ${c.pool ? `<button type="button" class="btn primary" data-lib="draw" data-set="${esc(LIB_ALIAS[c.id] || c.id)}">往此问签</button>` : ''}</div></li>`;
      }).join('')}</ul>
      <p class="item src" style="border:0;padding:12px 0 0">${sel.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')}</p>`;
}

function renderJP() {
  if (S.jpView === 'atlas') return renderAtlasView('jp');
  leaveAtlasView($('#ex-jp'));
  const M = S.map;
  const place = M.places.find(p => p.id === S.place) || M.places[0];
  const dots = M.sites.map(s => `<circle class="pin" cx="${s.xy[0]}" cy="${s.xy[1]}" r="3"/>`).join('');
  $('#ex-jp').innerHTML = `<div class="stage">
      <div class="ex-head"><h3>日本御神签 · 关西到关东</h3>${viewSwitch('jp')}</div>
      <div class="chart-box"><div class="chart" style="--ar:${M.w / M.h}"><svg viewBox="0 0 ${M.w} ${M.h}" aria-hidden="true">
        <defs><linearGradient id="jp-fx"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".06" stop-color="#fff"/><stop offset=".94" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <linearGradient id="jp-fy" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".2" stop-color="#fff"/><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <mask id="jp-mx"><rect width="${M.w}" height="${M.h}" fill="url(#jp-fx)"/></mask><mask id="jp-my"><rect width="${M.w}" height="${M.h}" fill="url(#jp-fy)"/></mask></defs>
        <g mask="url(#jp-mx)"><g mask="url(#jp-my)"><path class="grat" d="${M.graticule}"/><path class="land" d="${M.land}"/></g></g>${dots}</svg>
        ${M.places.map(p => marker({ x: p.xy[0], y: p.xy[1], W: M.w, H: M.h, act: 'place', id: p.id, label: p.name, sel: p.id === place.id, left: p.id === 'kyoto' || p.id === 'hakone' || p.id === 'kawagoe' })).join('')}</div></div>
    </div>
    ${libHostHTML('jp')}`;
  libRender('jp');
}

// 日本地点卡：放大图与各处卜法；收了签谱的寺社可以直接翻签诗
function jpPlaceHTML() {
  const M = S.map, sites = S.sites.jp;
  const byId = Object.fromEntries(sites.map(s => [s.id, s]));
  const place = M.places.find(p => p.id === S.place) || M.places[0];
  const d = place.detail;
  const order = d.sites.map(s => s.id);
  const minis = spread(d.sites, 24).map((s, i) => marker({ x: s.xy[0], y: s.xy[1], W: d.w, H: d.h, act: 'site', id: s.id, label: byId[s.id].name_zh, num: i + 1 })).join('');
  const kmBar = d.km > 4 && d.km < 300 ? `<path d="M16 ${d.h - 14} h${d.km}" stroke="#d8c08e" stroke-width="2"/>` : '';
  const here = sites.filter(s => s.place === place.id).sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  const far = Object.fromEntries((d.far || []).map(f => [f.id, f.km]));
  return `<div class="info-head"><h3>${esc(place.name)}</h3>
      <div class="chart mini" style="--ar:${d.w / d.h}" role="img" aria-label="${esc(place.name)}点位放大图，编号对应下方列表">
        <svg viewBox="0 0 ${d.w} ${d.h}" aria-hidden="true">${kmBar}</svg>${minis}${kmBar ? '<span class="km">1 km</span>' : ''}</div></div>
      <ol class="list">${here.map(s => siteItem(s, order.indexOf(s.id) + 1, far[s.id])).join('')}</ol>`;
}

function siteItem(s, num, farKm) {
  const set = arSet(s.id);
  const read = set ? `<button type="button" class="btn lib-open" data-lib="open" data-set="${esc(set.id)}">翻阅签诗<small>${set.count}</small></button>` : '';
  let act = '';
  if (s.kind === 'draw') act = `<button type="button" class="btn primary" data-lib="draw" data-set="${esc(s.id)}">往此问签</button>`;
  // 清水寺：签诗在签库里逐番可查，另可跳到与浅草寺的逐番对读
  if (s.id === 'kiyomizu') act = `<button type="button" class="btn" data-act="to-variants" data-n="1">与浅草对照</button>`;
  const acts = read || act ? `<div class="lib-acts">${read}${act}</div>` : '';
  const note = s.id === 'fushimi' && !set ? `<p class="fine">收录 ${corpusCount('fushimiinaritaisha-omikuji', 31)} 番。</p>` : '';
  return `<li class="item" id="site-${esc(s.id)}"><h4>${num ? `<span class="no">${num}</span>` : ''}${esc(s.name_zh)}${KIND[s.kind] ? `<span class="kind k-${s.kind}">${KIND[s.kind]}</span>` : ''}</h4>
    ${farKm ? `<p class="fine">在放大图之外，约 ${farKm} km。</p>` : ''}<p>${esc(s.ritual)}${s.ritual_mobile ? `<span class="mobile-only">${esc(s.ritual_mobile)}</span>` : ''}</p>${acts}${note}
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
    el.innerHTML = `<div class="tarot-stage"><h3>塔罗牌</h3><p class="fine">Rider–Waite–Smith · 1909</p>
      <button type="button" class="deck-btn" data-act="show-deck" aria-label="打开牌堆，查看塔罗样牌">${TAROT_DECK}</button>
      ${suitFrame()}
      <p class="suit-note" aria-live="polite">打开中央牌堆翻看样牌，或点选四张王牌。</p>
      <small class="suit-credit">大阿尔卡那 22 张　·　小阿尔卡那 4 组 × 14 张</small>
      <p class="motto" lang="la">Per aspera ad astra.<span lang="zh-CN">循此苦旅，以达天际</span></p></div>`;
    bindSuits(el);
  } else if (S.tarotStage === 'spread') {
    el.innerHTML = `<div class="tarot-stage"><h3>翻看样牌</h3><div class="spread">${TAROT_EXHIBITS.map((number, i) => `<button type="button" class="back" data-act="show-card" data-number="${number}" aria-label="翻看第 ${i + 1} 张样牌"></button>`).join('')}</div>
      <p class="motto" lang="la">Per aspera ad astra.<span lang="zh-CN">循此苦旅，以达天际</span></p></div>`;
    $('.back', el)?.focus();
  } else {
    const r = { sys: 'tarot', rec: S.tarotExhibit, orient: 'up' };
    const at = TAROT_EXHIBITS.indexOf(S.tarotExhibit.number);
    const dots = TAROT_EXHIBITS.map((n, i) => `<button type="button" class="tarot-dot${i === at ? ' on' : ''}" data-act="tarot-dot" data-i="${i}" aria-label="第 ${i + 1} 张样签"${i === at ? ' aria-current="true"' : ''}></button>`).join('');
    el.innerHTML = `<div class="tarot-stage"><div class="tarot-result${S.tarotSlide ? ` slide-${S.tarotSlide}` : ''}">${slipHTML(r)}</div>
      <div class="tarot-dots" role="group" aria-label="样签">${dots}</div>
      <div class="actions center"><button type="button" class="btn" data-act="tarot-next">切换样签</button><button type="button" class="btn" data-lib="card" data-n="${S.tarotExhibit.number}">查这张的牌义</button><a class="btn primary" href="#ask">往此问签</a></div></div>`;
    S.tarotSlide = null;
    revealSlips(el);
  }
  el.insertAdjacentHTML('beforeend', `<button type="button" class="lib-toggle" data-lib="toggle" aria-expanded="${LIB.tarot.open}" aria-controls="tarot-lib">牌义库<small>78</small></button>${libHostHTML('tarot')}`);
  if (LIB.tarot.open) libRender('tarot');
  bindTarotSwipe(el);
}

// 样签左右切换：按钮、圆点、左右滑动都走这里，循环翻看
function stepTarot(d) {
  if (!d) return;
  const list = TAROT_EXHIBITS, at = list.indexOf(S.tarotExhibit.number);
  const n = list[(at + d + list.length * 4) % list.length];
  S.tarotExhibit = S.data.pools.tarot.records.find(rec => rec.number === n);
  S.tarotSlide = d > 0 ? 'next' : 'prev';
  renderTarotPanel();
}
// 牌面上横向滑动换样签；起手在牌面上时，横滑不再带动整个勘文页翻面板
function bindTarotSwipe(el) {
  const card = $('.tarot-result', el);
  if (!card) return;
  let x0 = null, y0 = 0;
  card.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { x0 = e.clientX; y0 = e.clientY; } });
  card.addEventListener('pointercancel', () => { x0 = null; });
  card.addEventListener('pointerup', e => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) stepTarot(dx < 0 ? 1 : -1);
  });
}

// ---------------------------------------------------------------------------
// 数字人文 · 异文对照
// ---------------------------------------------------------------------------
async function showPair(n) {
  S.varSel=n;
  await renderVariants();
  const detail=$('#var-detail');
  if (S.varSel===n && detail.getClientRects().length) {
    detail.scrollIntoView({block:'start',inline:'nearest'});
  }
}

async function renderVariants() {
  if (!S.variants) {
    $('#var-detail').textContent = '正在载入…';
    try { [S.variants, S.kiyo] = await Promise.all([getJSON('data/variants.json'), S.kiyo || getJSON('data/kiyomizu.json')]); }
    catch (e) { $('#var-detail').textContent = `缺少数据：${e.message}`; return; }
  }
  const { summary: s, rows } = S.variants;
  const different = r => r && r.rk !== '不明' && r.rs !== r.rk;
  const byN = Object.fromEntries(rows.map(r => [r.n, r]));
  $('#var-figs').innerHTML = [[s.compared, '首可对照'], [s.identical_norm, '首文字相同'], [s.differ, '首有异文'], [rows.filter(different).length, '对等级不同']]
    .map(([n, l]) => `<div><div class="fig-n">${n}</div><div class="fig-l">${l}</div></div>`).join('');
  $('#waffle').innerHTML = Array.from({ length: 100 }, (_, i) => {
    const n = i + 1, r = byN[n];
    const cls = !r ? 'miss' : r.ds.length || r.dk.length ? 'diff' : 'same';
    const rank = different(r) ? ' rank' : '';
    const label = !r ? '清水寺缺诗' : cls === 'same' ? '文字相同' : '有异文';
    return `<button type="button" role="gridcell" class="cell ${cls}${rank}" data-n="${n}" aria-selected="${n === S.varSel}" aria-label="第 ${n} 番，${label}${rank ? '，等级不同' : ''}">${n}</button>`;
  }).join('');
  $('#legend').innerHTML = `<li><i class="cell same"></i>文字相同</li><li><i class="cell diff"></i>有异文</li>
    <li><i style="background:var(--seal);border-radius:50%"></i>等级不同</li><li><i class="cell miss"></i>清水寺缺诗</li>`;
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
  if (different(r)) verdict += `等级不同：浅草寺「${r.rs}」，清水寺「${r.rk}」。`;
  $('#var-detail').innerHTML = `<p class="verdict"><b>第 ${n} 番</b>　${esc(verdict)}</p>
    <div class="pair">
      <div class="pair-col"><h4>浅草寺<span class="${kyoCls(sensoRec.rank)}" lang="ja">${esc(sensoRec.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.s, r.ds) : sensoRec.lines.map(l => `<span>${esc(l)}</span>`).join('')}</p></div>
      <div class="pair-col"><h4>清水寺<span class="${kyoCls(k.rank)}" lang="ja">${esc(k.rank)}</span></h4><p class="poem" lang="ja">${r ? mark(r.k, r.dk) : '<span>（未刊）</span>'}</p></div>
    </div>
    ${k.notes.length ? `<details class="notes"><summary>清水寺古注 · ${k.notes.length} 条</summary><ol lang="ja">${k.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>` : ''}`;
  renderVariantClasses();
  renderVariantEntries();
}

async function renderVariantEntries() {
  const el = $('#var-more');
  if (!el || el.dataset.done) return;
  el.dataset.done = '1';
  let gv, jz, gj;
  try {
    [gv, jz, gj] = await Promise.all([
      getJSON('data/guanyin-variants.json'),
      getJSON('data/jiazi-variants.json'),
      getJSON('data/guandi-jiangdong-variants.json'),
    ]);
  } catch (e) { el.innerHTML = `<p class="fine">缺少数据：${esc(e.message)}</p>`; return; }

  const c2 = gv.meta.counts;
  const card2 = `<section class="ve-card"><h3>条目二 · 观音灵签　三源互校<small>buyiju × zgjmorg，zhouyi 仲裁</small></h3>
    <p class="ve-sub">${esc(gv.meta.note)}</p>
    <ul class="ve-kv"><li><b>签诗异文</b>${c2.poem_variants} 首</li><li><b>buyiju 自注</b>${c2.self_notes} 条（${c2.self_note_lots} 签）</li><li><b>等级冲突</b>${c2.grade_diff} 处</li><li><b>人工裁定</b>${c2.special} 处</li></ul>
    <details class="ve-d"><summary>签诗异文 ${c2.poem_variants} 首（展开）</summary><ul class="ve-list">${gv.poem_variants.map(v => `<li><b>第${v.number}签</b>${v.diffs.map(d => `<span class="ve-pair">第${d.line}句　〔${esc(d.buyiju)}〕／〔${esc(d.zgjmorg)}〕</span>`).join('')}</li>`).join('')}</ul></details>
    <details class="ve-d"><summary>等级冲突 ${c2.grade_diff} 处与裁定 ${c2.special} 处</summary><ul class="ve-list">${gv.grade_diff.map(x => `<li><b>第${x.number}签</b>buyiju「${esc(x.buyiju)}」／zgjmorg「${esc(x.zgjmorg)}」</li>`).join('')}${gv.special.map(x => `<li class="ve-sp"><b>裁定 · 第${x.number}签</b>${x.grade ? `「${esc(x.grade)}」` : ''} ${esc(x.note)}</li>`).join('')}</ul></details>
    <details class="ve-d"><summary>buyiju 文本自注 ${c2.self_notes} 条</summary><ul class="ve-list">${gv.buyiju_self_notes.map(x => `<li><b>第${x.number}签</b>${x.notes.map(esc).join('；')}</li>`).join('')}</ul></details></section>`;

  const card3 = `<section class="ve-card"><h3>条目三 · 六十甲子签　两本对照<small>台南民政局 × 维基文库《天上聖母六十甲子籤》</small></h3>
    <p class="ve-sub">${esc(jz.meta.note)}</p>
    <ul class="ve-list">${jz.lots.map(l => `<li><b>第${l.number}签${l.stem ? ' · ' + esc(l.stem) : ''}</b>${l.diffs.map(d => `<span class="ve-pair">第${d.line}句　〔${esc(d.tainan)}〕／〔${esc(d.wikisource)}〕</span>`).join('')}</li>`).join('')}</ul></section>`;

  const s4 = gj.meta.stats;
  const difflots = gj.lots.filter(l => l.diffs && l.diffs.length);
  const card4 = `<section class="ve-card"><h3>条目四 · 关帝灵签 × 江东王灵签　渊源对照<small>清刊本 × 《正统道藏》</small></h3>
    <p class="ve-sub">${esc(gj.meta.note)}</p>
    <ul class="ve-kv"><li><b>可对照</b>${s4.compared} / 100</li><li><b>文字全同</b>${s4.identical} 首</li><li><b>有异文</b>${s4.differ} 首</li></ul>
    <details class="ve-d"><summary>异文 ${s4.differ} 首（展开）</summary><ul class="ve-list">${difflots.map(l => `<li><b>第${l.number}签</b>${l.diffs.map(d => `${d.line}句:${d.guandi}/${d.jiangdong}`).join('、')}</li>`).join('')}</ul></details></section>`;

  el.innerHTML = card2 + card3 + card4;
}

async function renderVariantClasses() {
  const el = $('#var-class');
  if (!el || el.childElementCount) return;
  if (!S.vcls) {
    try { S.vcls = await getJSON('data/variants-classification.json'); }
    catch { el.innerHTML = ''; return; }
  }

  const { meta: { counts }, groups } = S.vcls;
  const names = { 字形: '同字异形', 通假: '同音借用', 形近: '疑为形讹', 传本: '两读皆通' };
  el.innerHTML = `<h3>异文分级一览<span class="fine">共 69 处 · 人工校勘</span></h3>
    <div class="vc-grid">${['字形', '通假', '形近', '传本'].map(k => `
      <details class="vc-group vc-${k}" ${matchMedia("(min-width:901px)").matches ? "open" : ""}>
        <summary>${k} · ${counts[k]} 处　<small>${names[k]}</small></summary>
        <ul>${groups[k].map(g => `<li><b>第${cnNum(g.n)}番</b><span class="vc-lines"><i class="s">浅草　${esc(g.ctx_s)}</i><i class="k">清水　${esc(g.ctx_k)}</i></span><em>${esc(g.note)}</em></li>`).join('')}</ul>
      </details>`).join('')}</div>`;
}

// ---------------------------------------------------------------------------
// 签库：地图、牌堆和签谱放在一处。点地点看当地签谱，点签谱翻签诗；
// 查字句时地图上同步标出各处命中多少条，看图和查找互不打断。
// ---------------------------------------------------------------------------
const LIB_REGIONS = { cn: ['中国大陆', '香港', '台湾'], jp: ['日本'], tarot: ['—'] };
// 地图点位用的签谱 id 与签库略有出入
const LIB_ALIAS = { 'wongtaisin-lingqian': 'wongtaisin', 'yijing-64': 'yijing', 'guanyin-lingqian': 'guanyin', 'guandi-lingqian': 'guandi' };
const SHELF_SETS = { wen: 'wenwang-jinqianke', jiazi: 'tianshang-shengmu' };
// 能直接去抽的签谱
const LIB_DRAW = { guanyin: 'cn', guandi: 'cn', wongtaisin: 'cn', sensoji: 'jp', tarot: 'tarot' };
const LIB = {
  cn: { mode: 'place', set: '', q: '', band: '', focus: '', back: 'place' },
  jp: { mode: 'place', set: '', q: '', band: '', focus: '', back: 'place' },
  tarot: { mode: 'book', set: 'tarot', q: '', band: '', focus: '', back: '', open: false },
};
const arRegion = r => (r === '—' ? '西洋' : r);
const arSet = id => S.archive?.sets.find(s => s.id === (LIB_ALIAS[id] || id));
const libSets = k => (S.archive?.sets || []).filter(s => LIB_REGIONS[k].includes(s.region));

let archiveLoading = null;
function loadArchive() {
  archiveLoading ||= getJSON('data/archive.json').then(A => {
    S.archive = A;
    S.arBy = {};
    for (const i of A.items) (S.arBy[i.set] ||= []).push(i);
    return A;
  }).catch(e => { archiveLoading = null; throw e; });
  return archiveLoading;
}

// 繁简、新旧字形都按同一字查：「风云」能找到「風雲」
function hay(i) {
  if (i._h == null) {
    const m = i.meaning;
    i._h = norm([i.title, i.story, i.grade, ...i.lines, ...(m ? [m.brief, m.wiki_zh, m.waite_up, m.waite_rev, ...m.keywords, ...m.key, ...m.reversal, ...m.commentary] : [])].join('\n'));
  }
  return i._h;
}
// 签题、牌名里有这几个字的排在前面
const libRank = (list, q) => (q && !/^\d+$/.test(q) ? list.map((i, n) => [norm(i.title).includes(norm(q)) ? 0 : 1, n, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]) : list);
// 只输数字就按签号找
const libMatch = (i, q) => (/^\d+$/.test(q) ? i.n === Number(q) : hay(i).includes(norm(q)));
function markText(text, q) {
  const chars = Array.from(String(text ?? ''));
  const nq = q && !/^\d+$/.test(q) ? norm(q) : '';
  if (!nq) return esc(text);
  const parts = chars.map(c => norm(c));
  const flat = parts.join('');
  const starts = [];
  let off = 0;
  for (const p of parts) { starts.push(off); off += p.length; }
  const hit = new Array(chars.length).fill(false);
  for (let at = flat.indexOf(nq); at !== -1; at = flat.indexOf(nq, at + nq.length)) {
    const end = at + nq.length;
    for (let c = 0; c < chars.length; c++) if (starts[c] < end && starts[c] + parts[c].length > at) hit[c] = true;
  }
  let out = '', open = false;
  chars.forEach((c, i) => { if (hit[i] !== open) { out += hit[i] ? '<mark>' : '</mark>'; open = hit[i]; } out += esc(c); });
  return open ? out + '</mark>' : out;
}

// 地图上的一处对应哪几套签谱
function libPlaceSets(k, id) {
  if (k === 'cn') {
    if (SHELF_SETS[id]) return [SHELF_SETS[id]];
    const r = S.sites.cn.find(x => x.id === id);
    return r ? [...new Set(r.corpora.map(c => LIB_ALIAS[c.id] || c.id))] : [];
  }
  if (k === 'jp') return S.sites.jp.filter(s => s.place === id && arSet(s.id)).map(s => s.id);
  return ['tarot'];
}
function libPlaceName(k, id) {
  if (k === 'cn') return S.sites.cn.find(r => r.id === id)?.name || '';
  if (k === 'jp') return S.map?.places.find(p => p.id === id)?.name || '';
  return '';
}

// 古籍别卷补上签库没收的字句：文王金钱课的诗曰、断曰，六十甲子签的干支签头
const LIB_EXTRA = {
  'wenwang-jinqianke': b => b.wen.map(r => r.slice(2)),
  'tianshang-shengmu': b => b.jiazi.map(r => [r[0].replace(/^\d+\.\s*/, '').replace(/【|】/g, ' ').trim()]),
};
async function libExtra(id) {
  if (!LIB_EXTRA[id]) return null;
  S.atlasBooks ||= await getJSON('data/atlas-books.json').catch(() => null);
  return S.atlasBooks ? LIB_EXTRA[id](S.atlasBooks) : null;
}

function libHostHTML(k) {
  const drawer = k === 'tarot';
  return `<${drawer ? 'aside' : 'div'} class="info lib-host${drawer ? ' lib-drawer' : ''}" data-k="${k}"${drawer ? ` id="tarot-lib" aria-label="塔罗牌义库"${LIB.tarot.open ? '' : ' hidden'}` : ''}>
    <div class="lib-bar"><label class="lib-find"><span class="sr">查找</span><input type="search" class="lib-q" enterkeyhint="search" autocomplete="off" value="${esc(LIB[k].q)}"></label>${drawer ? '<button type="button" class="lib-x" data-lib="toggle">收起</button>' : ''}</div>
    <div class="lib-body" aria-live="polite"></div>
  </${drawer ? 'aside' : 'div'}>`;
}

function libItem(set, i, q, extra) {
  return `<li class="ar-item${i.lines.length || extra ? '' : ' bare'}">
    <div class="ar-n">${arNum(set, i.n)}</div>
    <div class="ar-main">
      <p class="ar-t">${i.title ? `<span>${markText(i.title, q)}</span>` : ''}${i.grade ? `<span class="ar-g b-${esc(i.band || 'x')}">${esc(i.grade)}</span>` : ''}${i.variant ? '<span class="ar-v" title="别的传本里这支签字句不同">有异文</span>' : ''}</p>
      ${i.lines.length ? `<p class="ar-poem">${i.lines.map(l => `<span>${markText(l, q)}</span>`).join('')}</p>` : ''}
      ${extra ? extra.map(l => `<p class="ar-story">${esc(l)}</p>`).join('') : ''}
      ${i.story && i.story !== i.title ? `<p class="ar-story">典故　${markText(i.story, q)}</p>` : ''}
      ${i.meaning ? arMeaning(i.meaning, q, markText) : ''}
      ${i.tags.length ? `<p class="ar-tags">${i.tags.map(t => `<i>${esc(t)}</i>`).join('')}</p>` : ''}
      ${set.id === 'sensoji' || set.id === 'kiyomizu' ? `<button type="button" class="ar-jump" data-act="to-variants" data-n="${i.n}">浅草·清水逐番对读 ›</button>` : ''}
    </div></li>`;
}

function libBookHTML(k) {
  const L = LIB[k], set = arSet(L.set);
  const all = S.arBy[set.id] || [];
  const bands = ['上', '中', '下'].filter(b => all.some(i => i.band === b));
  const links = set.url.split(/\s*;\s*/).filter(Boolean);
  const host = u => { try { return new URL(u).hostname; } catch { return u; } };
  const back = { search: '‹ 回到查找结果', shelf: '‹ 回到地图', place: `‹ ${libPlaceName(k, k === 'cn' ? S.region : S.place)}` }[L.back];
  return `<div class="lib-book">
    ${back ? `<button type="button" class="lib-back" data-lib="back">${esc(back)}</button>` : ''}
    <header class="ar-head"><div><h3>${esc(set.name)}</h3><p class="ar-meta">${esc(arRegion(set.region))} · ${esc(set.type)} · ${set.count} 条</p>${set.grades.length ? `<p class="ar-meta">等级：${set.grades.map(esc).join('、')}</p>` : ''}</div>
      ${LIB_DRAW[set.id] ? `<button type="button" class="btn primary" data-lib="draw" data-set="${esc(set.id)}">往此问签</button>` : ''}</header>
    <details class="ar-src-box"><summary>出处</summary><p class="ar-src">${esc(set.source)}　${links.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(host(u))} ↗</a>`).join('　')}</p>
    ${set.note ? `<p class="ar-note">${esc(set.note)}</p>` : ''}</details>
    <div class="ar-tools">${bands.length ? `<div class="ar-bands" role="group" aria-label="按吉凶筛选">${['', ...bands].map(b => `<button type="button" data-lib="band" data-band="${b}" aria-pressed="${L.band === b}">${b || '全部'}</button>`).join('')}</div>` : ''}<span class="ar-count"></span></div>
    <ol class="ar-list"></ol>
  </div>`;
}
async function libFillBook(k, body) {
  const L = LIB[k], set = arSet(L.set);
  const all = S.arBy[set.id] || [], q = L.q.trim();
  const hit = libRank(all.filter(i => (!L.band || i.band === L.band) && (!q || libMatch(i, q))), q);
  $('.ar-count', body).textContent = hit.length === all.length ? `共 ${all.length} 条` : `${hit.length} / ${all.length} 条`;
  const list = $('.ar-list', body);
  const draw = extra => { list.innerHTML = hit.map(i => libItem(set, i, q, extra?.[i.n - 1])).join('') || '<li class="ar-empty">没有找到。</li>'; };
  draw(null);
  const extra = await libExtra(set.id);
  if (extra && list.isConnected && LIB[k].set === set.id) draw(extra);
}

// 查找范围：本面板全部签谱；点了地图上的某处，就只看那里
function libScope(k) {
  const L = LIB[k];
  const sets = libSets(k);
  if (!L.focus) return sets;
  const ids = libPlaceSets(k, L.focus);
  return sets.filter(s => ids.includes(s.id));
}
function libSearchHTML(k) {
  const L = LIB[k], q = L.q.trim();
  const groups = libScope(k).map(set => ({ set, hits: libRank((S.arBy[set.id] || []).filter(i => libMatch(i, q)), q) })).filter(g => g.hits.length);
  const total = groups.reduce((a, g) => a + g.hits.length, 0);
  const where = L.focus ? `<button type="button" class="lib-chip" data-lib="unfocus" aria-label="不限地点">${esc(libPlaceName(k, L.focus))}<i aria-hidden="true">×</i></button>` : '';
  return `<div class="lib-search">
    <p class="lib-sum">${where}${total ? `「${esc(q)}」见于 ${groups.length} 套签谱，共 ${total} 条` : `没有找到「${esc(q)}」`}${!L.focus && total ? '<small>地图上的数字是各处命中条数，点地点只看那里</small>' : ''}</p>
    ${groups.map(({ set, hits }) => `<section class="lib-grp">
      <h4><button type="button" data-lib="open" data-set="${esc(set.id)}">${esc(set.name)}<small>${hits.length} 条 ›</small></button></h4>
      <ol class="ar-list">${hits.slice(0, 3).map(i => libItem(set, i, q)).join('')}</ol>
      ${hits.length > 3 ? `<button type="button" class="lib-more" data-lib="open" data-set="${esc(set.id)}">看全部 ${hits.length} 条 ›</button>` : ''}
    </section>`).join('')}
  </div>`;
}

// 地图上每处命中多少条；没命中的点淡下去
function libBadges(k) {
  const host = $(k === 'cn' ? '#ex-cn' : '#ex-jp');
  if (!host || host.classList.contains('is-atlas')) return;
  const L = LIB[k], q = L.mode === 'search' ? L.q.trim() : '';
  host.classList.toggle('lib-searching', !!q);
  const pins = k === 'cn' ? $$('.atlas-pin, .atlas-shelf [data-book]', host) : $$('.stage .mk[data-act="place"]', host);
  for (const p of pins) {
    const id = p.dataset.id || p.dataset.book;
    if (!q) { delete p.dataset.hits; continue; }
    p.dataset.hits = libPlaceSets(k, id).reduce((a, sid) => a + (S.arBy[sid] || []).filter(i => libMatch(i, q)).length, 0);
  }
}

function libRender(k) {
  const host = $(`.lib-host[data-k="${k}"]`);
  if (!host) return;
  const L = LIB[k], body = $('.lib-body', host), inp = $('.lib-q', host);
  if (L.mode !== 'place' && !S.archive) {
    body.innerHTML = '<p class="ar-empty">正在翻开签库…</p>';
    loadArchive().then(() => libRender(k)).catch(e => { body.innerHTML = `<p class="ar-empty">签库数据没有载入（${esc(e.message)}）。</p>`; });
    return;
  }
  const set = L.mode === 'book' ? arSet(L.set) : null;
  if (L.mode === 'book' && !set) { L.mode = 'place'; return libRender(k); }
  const scope = k === 'tarot' ? '查牌名、牌义' : S.archive ? `查字句 · ${k === 'cn' ? '中国' : '日本'} ${libSets(k).length} 套签谱` : '查字句';
  inp.placeholder = set && k !== 'tarot' ? `在《${set.name}》里查` : scope;
  inp.setAttribute('aria-label', inp.placeholder);
  if (inp.value !== L.q) inp.value = L.q;
  if (set) { body.innerHTML = libBookHTML(k); libFillBook(k, body); }
  else if (L.mode === 'search') body.innerHTML = libSearchHTML(k);
  else if (k === 'cn') {
    const sel = S.sites.cn.find(r => r.id === S.region) || S.sites.cn[0];
    body.innerHTML = cnPlaceHTML(sel);
    const map = $('#ex-cn .cn-map');
    map?.classList.remove('atlas-reading');
    $$('#ex-cn .atlas-pin').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === sel.id));
    $$('#ex-cn .atlas-shelf [data-book]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    bindAtlas($('#ex-cn'), sel, getJSON, esc);
  } else if (k === 'jp') body.innerHTML = jpPlaceHTML();
  if (k === 'cn' && L.mode !== 'place') bindAtlas($('#ex-cn'), null, getJSON, esc);
  if (k !== 'tarot' && S.archive) libBadges(k);
}

// 打开一套签谱；从查找结果打开时带着查找的字，只列命中的条目
function libOpen(k, id, from) {
  const L = LIB[k];
  if (!arSet(id) && S.archive) return;
  L.back = from || (L.mode === 'search' ? 'search' : 'place');
  if (L.back !== 'search') L.q = '';
  L.mode = 'book'; L.set = LIB_ALIAS[id] || id; L.band = '';
  libRender(k);
  libTop(k);
}
function libTop(k) {
  const host = $(`.lib-host[data-k="${k}"]`);
  if (!host) return;
  host.scrollTop = 0;
  // 手机上地图在上、签谱在下：翻开后把签谱带到眼前
  if (matchMedia('(max-width:900px)').matches) host.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
}
function libType(inp) {
  const k = inp.closest('.lib-host').dataset.k, L = LIB[k];
  L.q = inp.value;
  clearTimeout(L.timer);
  L.timer = setTimeout(() => {
    const q = L.q.trim();
    if (L.mode === 'book') {
      const body = $(`.lib-host[data-k="${k}"] .lib-body`);
      if (S.archive && body.querySelector('.ar-list')) return libFillBook(k, body);
    } else {
      L.mode = q ? 'search' : 'place';
      if (!q) L.focus = '';
    }
    libRender(k);
  }, 140);
}
// 查找时点地图上的一处：只看那里的命中
function libPin(k, id) {
  const L = LIB[k];
  if (L.mode === 'search' && L.q.trim()) L.focus = id;
  else if (L.mode === 'book') { L.mode = 'place'; L.q = ''; L.focus = ''; }
}
function libClick(e) {
  const t = e.target.closest('[data-lib]');
  if (!t) return;
  const host = t.closest('.lib-host,.ex-panel');
  const k = t.closest('.lib-host')?.dataset.k || (host?.classList.contains('ex-tarot') ? 'tarot' : host?.classList.contains('ex-jp') ? 'jp' : 'cn');
  const L = LIB[k], a = t.dataset.lib;
  if (a === 'open') libOpen(k, t.dataset.set);
  if (a === 'back') {
    L.mode = L.back === 'search' && L.q.trim() ? 'search' : 'place';
    if (L.mode === 'place') { L.q = ''; L.focus = ''; }
    libRender(k);
    libTop(k);
  }
  if (a === 'band') {
    L.band = t.dataset.band;
    $$('[data-lib="band"]', t.parentElement).forEach(b => b.setAttribute('aria-pressed', b === t));
    libFillBook(k, t.closest('.lib-body'));
  }
  if (a === 'unfocus') { L.focus = ''; libRender(k); }
  if (a === 'draw') {
    const id = t.dataset.set;
    if (LIB_DRAW[id] === 'cn' && cnSets()[id]) S.cnSet = id;
    location.hash = '#ask';
  }
  if (a === 'toggle' || a === 'card') {
    L.open = a === 'card' ? true : !L.open;
    if (a === 'card') { L.q = t.dataset.n; L.band = ''; }
    const drawer = $('#tarot-lib');
    drawer.hidden = !L.open;
    $$('[data-lib="toggle"][aria-expanded]').forEach(b => b.setAttribute('aria-expanded', L.open));
    if (L.open) { libRender('tarot'); drawer.scrollTop = 0; $('.lib-q', drawer).focus({ preventScroll: true }); if (matchMedia('(max-width:900px)').matches) drawer.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); }
    else $('.lib-toggle')?.focus({ preventScroll: true });
  }
}

// 签库页头的「版本与出处」：抽签所用版本、图像字体音乐
function renderCredits() {
  const box = $('#ex-cred-body');
  if (!box || box.dataset.done) return;
  box.dataset.done = '1';
  box.innerHTML = `<p>同样说“吉”，签诗还要求人做什么？<a href="#deeds">读签诗里的劝诫</a></p>
    <h4>抽签所用版本</h4>
    <div class="tbl-wrap"><table class="stack"><thead><tr><th>抽取池</th><th>条数</th><th>来源</th><th>授权与说明</th></tr></thead><tbody>${drawPoolRows()}</tbody></table></div>
    <h4>图像、字体与音乐</h4><ul id="src-credits">${creditItems({})}</ul>`;
  getJSON('data/music.json').then(m => { const ul = $('#src-credits'); if (ul) ul.innerHTML = creditItems(m); }).catch(() => {});
}

function drawPoolRows() {
  const P = S.data.pools;
  const pools = ORDER.flatMap(k => k === 'cn' ? Object.values(P.cn.sets || {}).map(s => ({ ...s, name: '中国灵签 · ' + s.name })) : [P[k]]);
  return pools.map(p => `<tr><td data-l="抽取池">${esc(p.name)}</td><td data-l="条数">${p.count}</td><td data-l="来源"><a href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(p.source.title)}</a></td><td data-l="授权与说明">${esc(p.source.license)}</td></tr>`).join('');
}

function creditItems(music) {
  return `
    <li>塔罗牌图：1909 年 Rider–Waite–Smith 版，Wikimedia Commons 公版扫描。</li>
    <li>中国底图：自然资源部标准地图，审图号 GS(2016)2923号，整幅使用，未作修改。日本底图：Natural Earth 1:50m（公有领域）；占卜地图所用都道府县界为「地球地図日本」（国土地理院）经 dataofjapan/land 整理，注记出典。各占卜点位的官网与资料来源链接见地图卡片。</li>
    <li>历法与八字：<a href="https://github.com/6tail/lunar-javascript" target="_blank" rel="noopener">lunar-javascript</a>（MIT），本地文件。</li>
    <li>字体：Cormorant Garamond、UnifrakturMaguntia；签文与正文用佑字·祝（Yuji Syuku），简体补字用马善政毛笔楷书，繁体补字用霞鹜文楷 TC（均为 SIL OFL 1.1，按网站用字裁剪后随网站发布）。</li>
    ${music.credits?.length ? `<li>背景音乐：中式配乐三首选自 <a href="https://pixabay.com/music/" target="_blank" rel="noopener">Pixabay</a>（Pixabay Content License）与 <a href="https://booth.pm/ja/items/9084005" target="_blank" rel="noopener">BOOTH「無料BGM音楽堂」</a>（免费商用，署名可选）；日式、塔罗配乐选自 Pixabay（Pixabay Content License）。<ul class="credits">${music.credits.map(c => `<li>${esc(c.title)}${c.artist ? ` · ${esc(c.artist)}` : ''}${c.source === 'BOOTH' ? '（BOOTH）' : c.id ? `（Pixabay #${esc(c.id)}）` : ''}</li>`).join('')}</ul></li>` : ''}`;
}

function arNum(set, n) {
  if (set.type === '塔罗') return String(n);
  if (set.type === '卦') return `第${cnNum(n)}卦`;
  return `第${cnNum(n)}${set.region === '日本' ? '番' : '签'}`;
}

function arMeaning(m, q, mark) {
  const join = a => a.map(x => mark(x, q)).join('、');
  const row = (k, a) => a.length ? `<p><b>${k}</b>${join(a)}</p>` : '';
  const waite = [['正位', m.waite_up], ['逆位', m.waite_rev], ['正位又作', m.waite_up_more], ['逆位又作', m.waite_rev_more]].filter(x => x[1]);
  const life = [['感情', m.love], ['事业', m.career], ['学业', m.study]].filter(x => x[1].length);
  const link = (u, t) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t} ↗</a>` : '';
  return `<div class="ar-mean">
    ${m.keywords.length ? `<p class="ar-kw">${m.nature ? `<i class="nat">${esc(m.nature)}</i>` : ''}${m.keywords.map(k => `<i>${mark(k, q)}</i>`).join('')}</p>` : ''}
    ${row('关键意义', m.key)}
    ${m.brief ? `<p>${mark(m.brief, q)}</p>` : ''}
    ${m.reversal.map(r => `<p><b>逆位</b>${mark(r, q)}</p>`).join('')}
    ${m.commentary.length || life.length ? `<details><summary>详解</summary>
      ${m.commentary.map(c => `<p>${mark(c, q)}</p>`).join('')}
      ${row('正面', m.positive)}${row('负面', m.negative)}${row('感觉', m.feelings)}${row('其他意义', m.alt)}
      ${life.map(([k, rows]) => `<p class="ar-life"><b>${k}</b>${rows.map(([l, a]) => `<span><em>${esc(l)}</em>${join(a)}</span>`).join('')}</p>`).join('')}
      ${row('思考', m.reflections)}
      <p class="ar-gd">${esc(m.credit)}　${link(m.src, "Nes' Tarot 原页")}</p>
    </details>` : ''}
    ${waite.length || m.wiki_zh ? `<details><summary>维基与 Waite 1911 原书</summary>
      ${m.wiki_zh ? `<p>${mark(m.wiki_zh, q)}</p><p class="ar-gd">${link(m.wiki_zh_url, '中文维基')}</p>` : ''}
      ${waite.map(([k, v]) => `<p><b>${k}</b>${mark(v, q)}</p>`).join('')}
      <p class="ar-gd">${m.gd ? `金色黎明对应　${esc(m.gd)}　` : ''}${link(m.wiki_en_url, 'Wikipedia')}</p>
    </details>` : ''}
  </div>`;
}

boot();
