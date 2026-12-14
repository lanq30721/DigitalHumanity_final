// 背景音乐。默认不出声，点了才播放。
// 内置两段用 Web Audio 在浏览器里实时生成的氛围音乐（本站原创，没有版权问题）：
//   星夜（首页与抽签）：D 大调五声音阶的风铃，配低音长音
//   签堂（其余页面）：都节调式（D、降E、G、A、降B）的低音风铃，偶尔一声颂钵
// 另外可以在 data/music.json 里加有授权的音频文件（CC0、CC BY 署名、公有领域录音等）。
// 有三个板块并排的地方（三路抽签、结果页、探索页），鼠标停在哪个板块上，就从那一类曲库里随机放一首：
// 中式（group: cn）、日式（jp）、塔罗（tarot）；离开板块回到原来的背景音乐。示例结果页不跟随鼠标。
// 右上角菜单可以手动锁定某一类。

const SCENES = {
  home: { id: 'gen:home', title: '星夜', drone: [73.42, 110], chime: [587.33, 659.25, 739.99, 880, 987.77, 1174.66], gap: [1.8, 4.2], cutoff: 900, bowl: 0 },
  detail: { id: 'gen:detail', title: '签堂', drone: [73.42, 55], chime: [293.66, 311.13, 392, 440, 466.16, 587.33], gap: [2.6, 5.6], cutoff: 650, bowl: 13 },
};
const KEY = 'cyberdiv.bgm.v1';
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let ctx = null, master = null, verb = null;
let gen = null;         // 正在播放的生成音乐 { bus, nodes, timers }
let file = null;        // 正在播放的音频文件 <audio>
let playing = false, scene = 'home', current = null;
let tracks = [];
let credits = [];
let zone = null, zoneTimer = 0, demo = false;
const GROUPS = { cn: '中式', jp: '日式', tarot: '塔罗' };
const prefs = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
prefs.vol ??= 0.6;
prefs.mode ??= 'auto';
const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 存不了就只在本次有效 */ } };

function ensureCtx() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  // 用衰减的噪声做一段混响，让风铃有寺庙里的余音
  const len = Math.floor(ctx.sampleRate * 3.4), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
  verb = ctx.createConvolver();
  verb.buffer = buf;
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  verb.connect(wet).connect(master);
}

function tone(freq, t, dur, peak, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + 0.1);
}

function startGen(p) {
  const bus = ctx.createGain();
  bus.connect(master);
  bus.connect(verb);
  const nodes = [], timers = [];
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = p.cutoff; lp.Q.value = 0.7;
  lp.connect(bus);
  const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
  lfo.frequency.value = 0.05; lfoGain.gain.value = p.cutoff * 0.35;
  lfo.connect(lfoGain).connect(lp.frequency);
  lfo.start(); nodes.push(lfo);
  p.drone.forEach((f, i) => [-5, 5].forEach(cents => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = i ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = cents;
    g.gain.value = 0.06;
    o.connect(g).connect(lp);
    o.start(); nodes.push(o);
  }));
  const chime = () => {
    const t = ctx.currentTime + 0.05, f = pick(p.chime) * (Math.random() < 0.18 ? 2 : 1);
    tone(f, t, 3.8, 0.055, bus);
    tone(f * 2.01, t, 1.5, 0.01, bus);
    timers.push(setTimeout(chime, rand(...p.gap) * 1000));
  };
  timers.push(setTimeout(chime, 500));
  if (p.bowl) {
    const bowl = () => {
      const t = ctx.currentTime + 0.05;
      [[1, 0.045, 7], [2.76, 0.02, 5], [5.4, 0.01, 3.4]].forEach(([m, a, d]) => tone(146.83 * m, t, d, a, bus));
      timers.push(setTimeout(bowl, rand(p.bowl, p.bowl * 1.6) * 1000));
    };
    timers.push(setTimeout(bowl, 2500));
  }
  return { bus, nodes, timers };
}

function stopGen(g, fade = 1.2) {
  if (!g) return;
  g.timers.forEach(clearTimeout);
  const t = ctx.currentTime;
  g.bus.gain.setValueAtTime(g.bus.gain.value, t);
  g.bus.gain.linearRampToValueAtTime(0, t + fade);
  setTimeout(() => { g.nodes.forEach(n => { try { n.stop(); } catch { /* 已停 */ } }); g.bus.disconnect(); }, fade * 1000 + 100);
}

function fadeAudio(el, to, ms, done) {
  const from = el.volume, t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / ms);
    el.volume = from + (to - from) * k;
    if (k < 1) requestAnimationFrame(step); else done?.();
  };
  requestAnimationFrame(step);
}

const optionsFor = sc => [SCENES[sc], ...tracks.filter(t => !t.group && (t.scene === sc || t.scene === 'both'))];
const pool = g => tracks.filter(t => t.group === g);
// 现在该放什么：手动锁定的类别 > 鼠标所在的板块 > 本页原来的背景音乐
function effective() {
  const g = prefs.mode !== 'auto' ? prefs.mode : demo ? null : zone;
  const list = g ? pool(g) : [];
  if (!list.length) return chosen(scene);
  if (current && current.group === g) return current; // 同一类里已经在放，就不换歌
  return list[Math.floor(Math.random() * list.length)];
}
function update() {
  if (!playing) return;
  const c = effective();
  if (!current || c.id !== current.id) playChoice(c);
}
const chosen = sc => optionsFor(sc).find(o => o.id === prefs[sc]) || SCENES[sc];

function stopCurrent() {
  if (gen) { stopGen(gen); gen = null; }
  if (file) { const el = file; file = null; fadeAudio(el, 0, 700, () => el.pause()); }
  current = null;
}

function playChoice(choice) {
  stopCurrent();
  current = choice;
  if (choice.id.startsWith('gen:')) {
    ensureCtx();
    ctx.resume();
    gen = startGen(choice);
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(0.4 * prefs.vol, t + 1.6);
  } else {
    file = new Audio(choice.file);
    file.loop = true; file.volume = 0;
    const el = file;
    el.play().then(() => fadeAudio(el, prefs.vol, 1200)).catch(() => { if (file === el) { file = null; current = null; playChoice(chosen(scene)); } });
  }
}

let ui = {};
function render() {
  ui.btn.setAttribute('aria-pressed', String(playing));
  ui.btn.setAttribute('aria-label', playing ? '暂停背景音乐' : '播放背景音乐');
  document.body.classList.toggle('bgm-on', playing);
  if (ui.pop.hidden) return;
  const cur = chosen(scene);
  const modes = [['auto', '跟随板块'], ...Object.entries(GROUPS).filter(([g]) => pool(g).length)];
  ui.pop.innerHTML = `<p class="bgm-title">风格</p>
    <div class="bgm-modes" role="radiogroup" aria-label="风格">${modes.map(([k, t]) => `<label><input type="radio" name="bgm-mode" value="${k}"${prefs.mode === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
    <p class="bgm-title">背景音乐 · ${scene === 'home' ? '首页' : '详情页'}${current?.group ? `<small>正在放：${esc(GROUPS[current.group])} · ${esc(current.title)}</small>` : ''}</p>
    <div class="bgm-list" role="radiogroup" aria-label="曲目">${optionsFor(scene).map(o => `<label class="bgm-item"><input type="radio" name="bgm-track" value="${esc(o.id)}"${o.id === cur.id ? ' checked' : ''}>
      <span><b>${esc(o.title)}</b><small>${o.id.startsWith('gen:') ? '本站实时生成 · 无版权限制' : `${esc(o.artist || '')}${o.license ? ` · ${esc(o.license)}` : ''}`}</small></span></label>`).join('')}</div>
    <label class="bgm-vol">音量<input type="range" min="0" max="1" step="0.05" value="${prefs.vol}" id="bgm-vol"></label>
    <button type="button" class="btn sm-text${playing ? '' : ' primary'}" id="bgm-play">${playing ? '暂停' : '播放'}</button>`;
}

function toggle() {
  playing = !playing;
  if (playing) playChoice(effective());
  else stopCurrent();
  render();
}

export async function initBgm() {
  ui = { btn: document.getElementById('bgm'), more: document.getElementById('bgm-more'), pop: document.getElementById('bgm-pop') };
  if (!ui.btn) return;
  try {
    const r = await fetch('data/music.json', { cache: 'no-cache' });
    if (r.ok) { const d = await r.json(); tracks = (d.tracks || []).filter(t => t.id && t.file && t.title); credits = d.credits || []; }
  } catch { tracks = []; }
  ui.btn.addEventListener('click', toggle);
  ui.more.addEventListener('click', e => {
    e.stopPropagation();
    ui.pop.hidden = !ui.pop.hidden;
    ui.more.setAttribute('aria-expanded', String(!ui.pop.hidden));
    render();
  });
  ui.pop.addEventListener('click', e => {
    e.stopPropagation();
    if (e.target.id === 'bgm-play') toggle();
  });
  ui.pop.addEventListener('change', e => {
    if (e.target.name === 'bgm-track') {
      prefs[scene] = e.target.value; savePrefs();
      if (playing && !current?.group) playChoice(chosen(scene));
    }
    if (e.target.name === 'bgm-mode') { prefs.mode = e.target.value; savePrefs(); update(); render(); }
  });
  ui.pop.addEventListener('input', e => {
    if (e.target.id !== 'bgm-vol') return;
    prefs.vol = Number(e.target.value); savePrefs();
    if (gen && master) master.gain.setTargetAtTime(0.4 * prefs.vol, ctx.currentTime, 0.1);
    if (file) file.volume = prefs.vol;
  });
  // 跟随鼠标：停在某个板块上 0.5 秒才换，离开 1 秒后回到原来的背景音乐，免得来回划过时频繁切歌
  document.addEventListener('pointerover', e => {
    const z = e.target.closest?.('[data-bgm]')?.dataset.bgm || null;
    if (z === zone) { clearTimeout(zoneTimer); return; }
    clearTimeout(zoneTimer);
    zoneTimer = setTimeout(() => { zone = z; update(); if (!ui.pop.hidden) render(); }, z ? 500 : 1000);
  });
  document.addEventListener('click', () => { if (!ui.pop.hidden) { ui.pop.hidden = true; ui.more.setAttribute('aria-expanded', 'false'); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !ui.pop.hidden) { ui.pop.hidden = true; ui.more.setAttribute('aria-expanded', 'false'); ui.more.focus(); } });
  // 切到别的标签页时停下发声，回来再继续
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else if (playing) ctx.resume();
  });
  render();
}

// 页面切换时换场景：首页与抽签用「首页」曲目，其余页面用「详情页」曲目
export function setBgmScene(v) {
  const next = v === 'ask' || v === 'draw' ? 'home' : 'detail';
  zone = null;
  clearTimeout(zoneTimer);
  scene = next;
  update();
  if (ui.pop && !ui.pop.hidden) render();
}

export function setBgmDemo(on) { demo = !!on; update(); }

export const bgmTracks = () => tracks;
export const bgmCredits = () => credits;
