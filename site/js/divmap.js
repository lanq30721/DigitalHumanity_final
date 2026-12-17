// 占卜地图：中国 34 个省级行政区、日本 47 个都道府县，每处一支「签」。
// 分别嵌在「探索」的中国灵签、日本御神签两块面板里，每块只画本国一张图。
// 鼠标划到哪里，右侧签纸就换成那里的占卜方式、宫庙神社、签文样例和文化讲解；点一下固定，再点或按 Esc 取消。
// 只读本地 JSON（tools/build_divmap.py 生成）；中国底图为自然资源部标准地图 GS(2016)2923 号，整幅使用。
let D = null, loading = null;
const STATE = new WeakMap();
const esc0 = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('zh-CN');
const CN_W = 2000, CN_H = 1414;
const short = n => n.replace(/(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/, '').replace(/(都|府|県|县)$/, '');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// 让标记互不重叠：以椭圆距离（宽 rx、高 ry）把过近的标记推开，返回每个标记的显示位置
function spread(pts, rx, ry, rounds = 40) {
  const p = pts.map(q => ({ ...q, dx: q.x, dy: q.y }));
  for (let k = 0; k < rounds; k++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const a = p[i], b = p[j];
      const ux = (b.dx - a.dx) / rx, uy = (b.dy - a.dy) / ry, d = Math.hypot(ux, uy);
      if (d < 1) {
        const m = (1 - d) / 2 + .01, nx = d ? ux / d : 1, ny = d ? uy / d : 0;
        a.dx -= nx * m * rx; a.dy -= ny * m * ry; b.dx += nx * m * rx; b.dy += ny * m * ry; moved = true;
      }
    }
    if (!moved) break;
  }
  return p;
}

// 解析 SVG 路径里的坐标，求外包框
function bbox(d) {
  const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
  return { x0, y0, x1, y1 };
}

// ---------- 几何 ----------
function cnGeometry(cn) {
  const pts = cn.regions.map(r => ({ id: String(r.id), x: r.x * CN_W, y: r.y * CN_H }));
  return { w: CN_W, h: CN_H, vb: { x: 0, y: 0, w: CN_W, h: CN_H }, pts: spread(pts, 42, 74) };
}
function jpGeometry(M, jp) {
  // 主图只框本州、北海道、四国、九州；冲绳移进左上角的插框，小笠原等远岛不显示
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const boxes = {};
  for (const p of M.prefectures) {
    const b = bbox(p.d); boxes[p.id] = b;
    if (p.id === 47 || p.id === 13) continue;
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  const vb = { x: x0 - 14, y: y0 - 14, w: x1 - x0 + 28, h: y1 - y0 + 28 };
  const ok = boxes[47];
  const shift = [vb.x + 18 - ok.x0, vb.y + 34 - ok.y0];
  const inset = { x: vb.x + 8, y: vb.y + 8, w: ok.x1 - ok.x0 + 22, h: ok.y1 - ok.y0 + 40, shift };
  const pts = jp.regions.map(r => {
    let [x, y] = r.xy;
    if (r.id === 47) { x += shift[0]; y += shift[1]; }
    return { id: String(r.id), x, y };
  });
  return { vb, inset, boxes, pts: spread(pts, 13, 24) };
}

// 手机上点地图放大的分区（按都道府县编号）
const JP_ZONES = [
  ['北海道',[1]],['东北',[2,3,4,5,6,7]],['关东',[8,9,10,11,12,13,14]],['中部',[15,16,17,18,19,20,21,22,23]],
  ['近畿',[24,25,26,27,28,29,30]],['中国',[31,32,33,34,35]],['四国',[36,37,38,39]],['九州',[40,41,42,43,44,45,46]],['冲绳',[47]]
];
const zoomable = () => matchMedia('(max-width:849px)').matches;


const CN_POINTS = [
  `<li><b>签无定文。</b>四组同签异本逐首对齐：浅草×清水 99 首里 51 首有异文，关帝×江东王 100 首里 74 首，两个观音整理本 57 首，六十甲子两本 11 首。另有 38 处词句跨签系重出，如「事到头来」同见于观音签与关帝签。
          <span class="dm-evs"><button type="button" class="dm-ev" data-dh="page" data-v="5">版本校勘 →</button><button type="button" class="dm-ev" data-dh="page" data-v="3">跨本寻句 →</button></span></li>`,
  `<li><b>吉凶从分项收成总评。</b>南宋刊《天竺灵签》的吉凶写在求官、求财、婚姻等分项里；《正统道藏》江东王本 100 首也不设总等级；到清刊关帝本，每签才配上干支和「大吉」「下下」这样的一个总等级。浅草、清水第 9、33 番诗句相同，吉凶却不同：等级可以离开诗句单独改。
          <span class="dm-evs"><button type="button" class="dm-ev" data-sign="ganzhou">灵签源流 · 赣州 →</button></span></li>`,
  `<li><b>签谱换了神。</b>江东王灵签与关帝灵签按号对齐，2800 字里 94% 相同，26 首一字不差，其余多只差一两字。台南祀典武庙的雷雨师百签与关帝签同号相同的有 68 首：同一套签从赣州的地方神移到关帝名下，又随关帝庙到了台湾。
          <span class="dm-evs"><button type="button" class="dm-ev" data-sign="ganzhou">灵签源流 · 赣州 →</button></span></li>`
];
const JP_POINTS = [
  `<li><b>讹字是流传的指纹。</b>两寺 69 处异文里，形近之误 25 处（閑／開、射／財、蟾／贍），音近通假只有 4 处；关帝与江东王 158 处异文里，形近 83、通假 9。错在字形不在读音，是照着写本、刻本抄出来的。观音签整理本里还留着 49 条「本作／有作」自注。
          <span class="dm-evs"><button type="button" class="dm-ev" data-dh="page" data-v="5">版本校勘 →</button></span></li>`,
  `<li><b>同奉观音，两种分配。</b>浅草、清水的观音百签一般认为源自南宋杭州上天竺的《天竺灵签》，与中国观音签、关帝签共用 13 处词句。中国观音、关帝、黄大仙三套签都把约一半放在中段（47%–69%），日本两寺只留 18%，吉 52%、凶 30%。同国不同神的签分不出差别（p = 0.71），同神不同国的签差别显著（p &lt; 0.001）。
          <span class="dm-evs"><button type="button" class="dm-ev" data-dh="page" data-v="0">判词分布 →</button></span></li>`,
  `<li><b>吉凶不随诗走。</b>两寺 3 处吉凶不同，2 处诗句一字不差（第 9、33 番），唯一诗句与吉凶都变的是第 87 番：抄写改动的是诗，吉凶由寺院另行判定。
          <span class="dm-evs"><button type="button" class="dm-ev" data-dh="page" data-v="5">版本校勘 →</button></span></li>`
];

async function load(getJSON) {
  const [cn, jp, jpmap, lots] = await Promise.all(['divmap-cn', 'divmap-jp', 'japan-full-map', 'divmap-lots'].map(f => getJSON(`data/${f}.json`)));
  return { cn, jp, jpmap, lots, geo: { cn: cnGeometry(cn), jp: jpGeometry(jpmap, jp) } };
}

// el：面板容器；mode：'cn' 或 'jp'；head：面板自己的标题与视图切换
export async function renderDivMap(el, mode, getJSON, esc = esc0, head = '') {
  if (!el) return;
  if (!D) {
    el.innerHTML = '<div class="dm-wait">正在铺开占卜地图…</div>';
    try { D = await (loading ||= load(getJSON)); }
    catch (e) { loading = null; el.innerHTML = `<div class="dm-wait">占卜地图数据缺失：${esc(e.message)}</div>`; return; }
  }
  let S = STATE.get(el);
  if (!S) {
    S = { ...D, mode, active: { cn: null, jp: null }, pinned: false, filter: null, pick: {} };
    // 深链接：?dm=cn:fujian 或 ?dm=jp:26 直接打开某地并固定签纸（汇报时可用）
    const q = new URLSearchParams(location.search).get('dm');
    if (q) {
      const [m, id] = q.split(':');
      if (m === mode && D[m].regions.some(r => String(r.id) === id)) { S.active[m] = id; S.pinned = true; }
    }
    STATE.set(el, S);
  }

  // ---------- 渲染 ----------
  const data = () => (S.mode === 'cn' ? S.cn : S.jp);
  const region = id => data().regions.find(r => String(r.id) === String(id));
  const iconOf = r => {
    const e = (S.filter && r.entries.find(x => x.icon === S.filter)) || r.entries[0];
    return e.icon;
  };
  const glyph = icon => (data().legend.find(l => l.icon === icon) || {}).glyph || '签';

  function render() {
    const isCN = S.mode === 'cn';
    el.innerHTML = `<div class="dm ${isCN ? 'is-cn' : 'is-jp'}">
      <section class="dm-stage">
        <header class="dm-bar">${head}</header>
        <select class="map-method" aria-label="筛选卜法">
          <option value="">全部卜法</option>
          ${data().legend.map(l=>`<option value="${esc(l.icon)}" ${S.filter===l.icon?'selected':''}>${esc(l.label)} · ${l.count}</option>`).join('')}
        </select>
        <div class="dm-legend" role="group" aria-label="按占卜方式筛选">${legendHTML()}</div>
        <div class="dm-mapbox"><div class="dm-map" style="--ar:${isCN ? `${CN_W}/${CN_H}` : `${S.geo.jp.vb.w}/${S.geo.jp.vb.h}`}">${isCN ? cnMapHTML() : jpMapHTML()}</div></div>
        <div class="map-controls">
          <select class="map-select" aria-label="选择地区">
            <option value="">选择地区</option>
            ${data().regions.filter(r=>!S.filter || r.entries.some(e=>e.icon===S.filter))
              .map(r=>`<option value="${esc(String(r.id))}">${esc(r.zh || r.region)}</option>`).join('')}
          </select>
        </div>
      </section>
      <aside class="dm-slip" id="dm-slip-${S.mode}" aria-live="polite"></aside>
    </div>`;
    el.querySelector('.map-method').onchange=e=>filterBy(e.target.value || null);
    paintSlip();
    syncMarks();
  }

  function filterBy(icon){
    S.filter=icon;
    const current=S.active[S.mode];
    if(current && icon && !region(current).entries.some(e=>e.icon===icon)){
      S.active[S.mode]=null;
      S.pinned=false;
    }
    render();
  }

  function legendHTML() {
    return data().legend.map(l => `<button type="button" class="dm-chip${S.filter === l.icon ? ' on' : ''}" data-filter="${esc(l.icon)}" aria-pressed="${S.filter === l.icon}">
      <span class="dm-g" aria-hidden="true">${esc(l.glyph)}</span>${esc(l.label)}<b>${l.count}</b></button>`).join('');
  }

  function marksHTML(geo, W, H) {
    const lines = geo.pts.filter(p => Math.hypot(p.dx - p.x, p.dy - p.y) > 4)
      .map(p => `<line x1="${p.x}" y1="${p.y}" x2="${p.dx}" y2="${p.dy}"/>`).join('');
    const dots = geo.pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${S.mode === 'cn' ? 5 : 2.6}"/>`).join('');
    const svg = `<svg class="dm-leads" viewBox="${geo.vb.x} ${geo.vb.y} ${W} ${H}" aria-hidden="true">${lines}${dots}</svg>`;
    const marks = geo.pts.map(p => {
      const r = region(p.id);
      return `<button type="button" class="dm-mk" data-r="${esc(p.id)}" data-icon="${esc(iconOf(r))}"
        style="left:${((p.dx - geo.vb.x) / W * 100).toFixed(2)}%;top:${((p.dy - geo.vb.y) / H * 100).toFixed(2)}%"
        aria-label="${esc(r.zh || r.region)}：${esc(r.entries.map(e => e.method || e.type).join('、'))}">
        <span class="dm-qian"><i>${esc(glyph(iconOf(r)))}</i></span><span class="dm-lb">${esc(short(r.zh || r.region))}</span></button>`;
    }).join('');
    return svg + marks;
  }

  function cnMapHTML() {
    return `<img src="assets/map/china-gs2016-2923.jpg" alt="中国地图（自然资源部标准地图，审图号 GS(2016)2923号）" width="${CN_W}" height="${CN_H}" decoding="async">
      ${marksHTML(S.geo.cn, CN_W, CN_H)}`;
  }

  function jpMapHTML() {
    const M = S.jpmap, g = S.geo.jp, vb = g.vb, ins = g.inset;
    const count = Object.fromEntries(S.jp.regions.map(r => [String(r.id), r.entries.length]));
    const pref = p => `<path class="pref${count[p.id] > 1 ? ' p2' : ''}" data-pref="${p.id}" d="${p.d}" fill-rule="evenodd"/>`;
    const ok = M.prefectures.find(p => p.id === 47);
    return `<svg class="dm-jp" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" role="img" aria-label="日本都道府县">
        <path class="grat" d="${M.graticule}"/>
        ${M.prefectures.filter(p => p.id !== 47).map(pref).join('')}
        <rect class="inset" data-pref="47" x="${ins.x}" y="${ins.y}" width="${ins.w}" height="${ins.h}" rx="10"/>
        <text class="inset-t" x="${ins.x + 12}" y="${ins.y + 22}">冲绳县</text>
        <g transform="translate(${ins.shift[0]} ${ins.shift[1]})">${pref(ok)}</g>
      </svg>${marksHTML(g, vb.w, vb.h)}`;
  }

  // ---------- 放大框（手机）：点哪块地区，左上角放大这一块 ----------
  function zoneBox(ids) {
    const g = S.geo.jp;
    if (ids.includes(47)) {   // 冲绳县域含大东诸岛，海面太大：以签点所在的本岛一带为中心放大
      const i = g.inset, q = g.pts.find(p => +p.id === 47) || { x: i.x + i.w / 2, y: i.y + i.h / 2 };
      const w = i.w * .2, h = w * .9;
      return { x0: q.x - w / 2, y0: q.y - h * .55, x1: q.x + w / 2, y1: q.y + h * .45 };
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of ids) {
      if (id === 13 && ids.length > 1) continue;   // 东京含小笠原等远岛，外框按邻县取
      const b = g.boxes[id]; x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    }
    let w = x1 - x0, h = y1 - y0; const px = w * .08, py = h * .08;
    x0 -= px; x1 += px; y0 -= py; y1 += py; w = x1 - x0; h = y1 - y0;
    if (h > w * 1.25) { const d = (h / 1.25 - w) / 2; x0 -= d; x1 += d; }
    else if (w > h * 1.5) { const d = (w / 1.5 - h) / 2; y0 -= d; y1 += d; }
    return { x0, y0, x1, y1 };
  }
  function zoomHTML(zi) {
    const [name, ids] = JP_ZONES[zi], b = zoneBox(ids), g = S.geo.jp, M = S.jpmap;
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const count = Object.fromEntries(S.jp.regions.map(r => [String(r.id), r.entries.length]));
    const pref = p => `<path class="pref${count[p.id] > 1 ? ' p2' : ''}" data-pref="${p.id}" d="${p.d}" fill-rule="evenodd"/>`;
    const ok = M.prefectures.find(p => p.id === 47);
    const shapes = ids.includes(47)
      ? `<g transform="translate(${g.inset.shift[0]} ${g.inset.shift[1]})">${pref(ok)}</g>`
      : M.prefectures.filter(p => p.id !== 47).map(pref).join('');
    const scale = w / g.vb.w / .66;
    const inside = g.pts.filter(p => ids.includes(+p.id)).map(p => ({ id: p.id, x: p.x, y: p.y }));
    const pts = spread(inside, 13 * scale, 24 * scale);
    const marks = pts.map(p => {
      const r = region(p.id);
      return `<button type="button" class="dm-mk" data-r="${esc(p.id)}" data-icon="${esc(iconOf(r))}" style="left:${((p.dx - b.x0) / w * 100).toFixed(2)}%;top:${((p.dy - b.y0) / h * 100).toFixed(2)}%"
        aria-label="${esc(r.zh || r.region)}"><span class="dm-qian"><i>${esc(glyph(iconOf(r)))}</i></span><span class="dm-lb">${esc(short(r.zh || r.region))}</span></button>`;
    }).join('');
    return `<div class="dm-zoom" data-zone="${zi}"><header><b>${esc(name)}</b><button type="button" class="dm-zoom-x" data-zoom-close aria-label="收起放大图">×</button></header>
      <div class="dm-zoom-map" style="padding-top:${(h / w * 100).toFixed(2)}%">
        <svg class="dm-jp" viewBox="${b.x0} ${b.y0} ${w} ${h}" aria-hidden="true">${shapes}</svg>${marks}</div></div>`;
  }
  function openZoom(prefId) {
    const zi = JP_ZONES.findIndex(z => z[1].includes(+prefId));
    if (zi < 0) return;
    el.querySelector('.dm-zoom')?.remove();
    el.querySelector('.dm-map').insertAdjacentHTML('beforeend', zoomHTML(zi));
    syncMarks();
  }

  // ---------- 右侧签纸 ----------
  function paintSlip() {
    const box = el.querySelector('.dm-slip');
    if (!box) return;
    const id = S.active[S.mode];
    box.innerHTML = id ? regionHTML(region(id)) : ledgerHTML();
    box.scrollTop = 0;
    const select=el.querySelector('.map-select');
    select.value=id || '';
    select.onchange=()=>activate(select.value || null,!!select.value);
  }

  function lotHTML(e, key) {
    if (!e.lots) return '';
    const c = S.lots[e.lots.corpus];
    if (!c) return '';
    const i = S.pick[key] ?? 0, it = c.items[i];
    const vertical = it.l.every(x => x.length <= 9);
    return `<figure class="dm-lot">
      <figcaption><span>${esc(c.name)} · 第 ${it.n} ${c.lang === 'ja' ? '番' : e.lots.corpus === 'yijing' ? '卦' : '签'}${it.t ? ` · ${esc(it.t)}` : ''}${it.g ? ` · <b>${esc(it.g)}</b>` : ''}</span>
        <button type="button" class="dm-shake" data-shake="${esc(key)}" title="从这套 ${c.count} ${e.lots.corpus === 'yijing' ? '卦' : '首'}里随机摇一支">摇一支</button></figcaption>
      <p class="dm-poem${vertical ? ' v' : ''}" lang="${esc(c.lang)}">${it.l.map(x => `<span>${esc(x)}</span>`).join('')}</p>
      <p class="dm-rel">${esc(e.lots.relation.replace(/（.*?）/g, ''))} · ${esc(c.source)}</p>
    </figure>`;
  }

  function entryHTML(e, i, r) {
    const key = `${S.mode}:${r.id}:${i}`;
    const title = e.method || e.type;
    const site = S.mode === 'cn' ? `${esc(e.site)}${e.city ? ` · ${esc(e.city)}` : ''}`
      : `${esc(e.site)}${e.site_local && e.site_local !== e.site ? ` <span lang="ja">${esc(e.site_local)}</span>` : ''}`;
    const text = e.culture || e.note;
    const body = text ? `<p class="dm-text">${esc(text)}</p>`
      : e.note_ja ? `<p class="dm-text" lang="ja">${esc(e.note_ja)}</p>` : '';
    return `<article class="dm-entry${S.filter && e.icon !== S.filter ? ' dim' : ''}">
      <header><span class="dm-seal" aria-hidden="true">${esc(glyph(e.icon))}</span>
        <div><h4>${esc(title)}</h4><p class="dm-site">${site}</p></div></header>
      ${body}${lotHTML(e, key)}
      ${e.url || (e.sources && e.sources.length) ? `<footer>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${e.official ? '官网详情' : '资料来源'}</a>` : ''}${(e.sources || []).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">资料来源</a>`).join('')}</footer>` : ''}
    </article>`;
  }

  function regionHTML(r) {
    return `<div class="dm-slip-in">
      <header class="dm-slip-h">
        <div><p class="dm-kicker">${S.mode === 'cn' ? '中国' : '日本'}${r.city ? ` · ${esc(r.city)}` : ''}</p>
          <h3>${esc(r.zh || r.region)}${r.zh && r.zh !== r.region ? ` <small lang="ja">${esc(r.region)}</small>` : ''}</h3></div>
        <div class="dm-acts"><button type="button" class="dm-back" data-back>← 数据札记</button>
          <button type="button" class="dm-pin${S.pinned ? ' on' : ''}" data-pin aria-pressed="${S.pinned}" title="${S.pinned ? '取消固定' : '固定这张签纸'}">${S.pinned ? '已固定 ✕' : '固定'}</button></div>
      </header>
      ${r.marker_note ? `<p class="dm-note">${esc(r.marker_note)}</p>` : ''}
      ${r.entries.map((e, i) => entryHTML(e, i, r)).join('')}
    </div>`;
  }

  function ledgerHTML() {
    const isCN = S.mode === 'cn', d = data(), st = d.stats;
    const n = d.regions.reduce((s, r) => s + r.entries.length, 0);
    const per = (pop, t) => (t ? fmt(Math.round(pop / t)) : '—');
    const src = (label, v, u) => v == null ? '' : `<p>${label} <b>${fmt(v)}</b> 座${u ? ` <a class="dm-src" href="${esc(u)}" target="_blank" rel="noopener">资料来源</a>` : ''}</p>`;
    const base = isCN
      ? '底图为自然资源部标准地图（审图号 GS(2016)2923号），整幅使用；签位按经纬度落在制图投影上。'
      : '底图为国土地理院「地球地図日本」，经 dataofjapan/land 整理；冲绳县移入左上框内。';
    const total = isCN ? (st.buddhist_temples || 0) + (st.taoist_temples || 0) : (st.shrines || 0) + (st.temples || 0);
    const temples = isCN
      ? src('佛教寺院', st.buddhist_temples, st.buddhist_temples_url) + src('道教宫观', st.taoist_temples, st.taoist_temples_url)
      : src('神社', st.shrines, st.shrines_url) + src('寺院', st.temples, st.temples_url);
    return `<div class="dm-slip-in dm-ledger">
      <p class="dm-kicker">数据札记</p>
      <h3>一方水土，一种问法</h3>
      <p class="dm-lede">点地图上的签，读当地的卜法和签文。上方图例可以筛选。</p>
      <section class="dm-stat"><p><b>${d.regions.length}</b> 个${isCN ? '省级行政区' : '都道府县'} · <b>${n}</b> 处 · <b>${d.legend.length}</b> 种${isCN ? '卜法' : '签'}</p>
        ${temples}<p>约每 <b>${per(st.population, total)}</b> 人一座</p></section>
      <h4 class="dm-h">签诗看点</h4>
      <ol class="dm-points">
${(isCN ? CN_POINTS : JP_POINTS).join('')}
      </ol>
      <p class="dm-base">${base}</p>
    </div>`;
  }

  // ---------- 交互 ----------
  function syncMarks() {
    const id = S.active[S.mode];
    el.querySelectorAll('.dm-mk').forEach(b => {
      const r = region(b.dataset.r);
      b.classList.toggle('on', b.dataset.r === String(id));
      b.classList.toggle('dim', !!S.filter && !r.entries.some(e => e.icon === S.filter));
      b.setAttribute('aria-pressed', String(b.dataset.r === String(id) && S.pinned));
    });
    el.querySelectorAll('.pref').forEach(p => p.classList.toggle('on', p.dataset.pref === String(id)));
  }

  function activate(id, pin) {
    if (pin !== undefined) S.pinned = pin;
    if (S.active[S.mode] === id && pin === undefined) return;
    S.active[S.mode] = id;
    paintSlip();
    syncMarks();
  }

  let timer = 0, want = null;
  const nearest = (ev, max) => {
    const map = el.querySelector('.dm-map');
    const rc = map.getBoundingClientRect();
    let best = null, bd = max;
    for (const b of el.querySelectorAll('.dm-mk')) {
      if (b.classList.contains('dim')) continue;
      const q = b.getBoundingClientRect();
      const d = Math.hypot(ev.clientX - (q.left + q.width / 2), ev.clientY - (q.bottom - 4));
      if (d < bd) { bd = d; best = b.dataset.r; }
    }
    return rc.width ? best : null;
  };

  el.onpointermove = ev => {
    if (ev.pointerType==='touch' || S.pinned || !ev.target.closest('.dm-map')) return;
    const mk = ev.target.closest('.dm-mk');
    const pref = ev.target.closest('.pref');
    const id = mk ? mk.dataset.r : pref ? pref.dataset.pref : nearest(ev, S.mode === 'cn' ? 70 : 34);
    if (!id || id === want) return;
    want = id;
    clearTimeout(timer);
    timer = setTimeout(() => activate(want), reduced() ? 0 : 90);   // 稍作停留才换，划过时不乱跳
  };
  el.onpointerleave = () => { clearTimeout(timer); want = null; };

  el.onclick = ev => {
    const t = ev.target;
    const link = t.closest('.dm-ev');
    if (link) {   // 跳到「签诗文化」某章，或切回中国面板的灵签源流
      document.dispatchEvent(new CustomEvent(link.dataset.sign ? 'dm-sign' : 'dh-goto', { detail: link.dataset.sign || +link.dataset.v }));
      return;
    }
    const f = t.closest('[data-filter]');
    if (f) {
      filterBy(S.filter === f.dataset.filter ? null : f.dataset.filter);
      return;
    }
    const shake = t.closest('[data-shake]');
    if (shake) {
      const [m, rid, i] = shake.dataset.shake.split(':');
      const e = region(rid).entries[+i];
      const c = S.lots[e.lots.corpus];
      let k;
      do { k = Math.floor(Math.random() * c.count); } while (c.count > 1 && k === (S.pick[shake.dataset.shake] ?? 0));
      S.pick[shake.dataset.shake] = k;
      const fig = shake.closest('.dm-entry');
      fig.outerHTML = entryHTML(e, +i, region(rid));
      return;
    }
    if (t.closest('[data-pin]')) { S.pinned = !S.pinned; paintSlip(); syncMarks(); return; }
    if (t.closest('[data-back]')) { S.pinned = false; S.active[S.mode] = null; paintSlip(); syncMarks(); return; }
    if (t.closest('[data-zoom-close]')) { t.closest('.dm-zoom').remove(); return; }
    // 手机：在主图上点地区先放大，放大框里再选县和点位
    if (S.mode === 'jp' && zoomable() && !t.closest('.dm-zoom') && t.closest('.dm-map')) {
      const hit = t.closest('.pref') || t.closest('.dm-mk') || t.closest('.inset');
      const id = hit ? (hit.dataset.pref || hit.dataset.r || 47) : null;
      if (id) { openZoom(id); return; }
    }
    const mk = t.closest('.dm-mk');
    const pref = t.closest('.pref');
    if (mk || pref) {
      const id = mk ? mk.dataset.r : pref.dataset.pref;
      if(S.filter && !region(id).entries.some(e=>e.icon===S.filter)) return;
      if (S.pinned && S.active[S.mode] === id) activate(id, false);
      else activate(id, true);

      return;
    }
    if (t.closest('.dm-map') && S.pinned) { S.pinned = false; paintSlip(); syncMarks(); }
  };
  el.onkeydown = ev => {
    if (ev.key === 'Escape' && S.pinned) { S.pinned = false; paintSlip(); syncMarks(); }
  };
  el.onfocusin = ev => {
    const mk = ev.target.closest?.('.dm-mk');
    if (mk && !S.pinned) activate(mk.dataset.r);
  };

  render();
}

// 面板切回原视图时，撤掉地图挂在容器上的事件
export function leaveDivMap(el) {
  if (!el) return;
  el.onpointermove = el.onpointerleave = el.onclick = el.onkeydown = el.onfocusin = null;
}
