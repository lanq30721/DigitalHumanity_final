// 背景音乐。移动端默认跟随场景，手动暂停后记住选择。
// 内置两段用 Web Audio 在浏览器里实时生成的氛围音乐（本站原创，没有版权问题）：
//   星夜（首页与抽签）：D 大调五声音阶的风铃，配低音长音
//   签堂（其余页面）：都节调式（D、降E、G、A、降B）的低音风铃，偶尔一声颂钵
// 另外可以在 data/music.json 里加有授权的音频文件（CC0、CC BY 署名、公有领域录音等）。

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
const prefs = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
prefs.vol ??= 0.6;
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

// 手机上的配乐走 Web Audio：<audio> 在 iOS 上每次换曲都要一次点击，
// 而已经解锁的 AudioContext 可以随场景换曲。短版每首约 200 KB，解码后常驻缓存。
const buffers = new Map();
function loadBuffer(url) {
  if (!buffers.has(url)) {
    buffers.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(data => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
      .catch(error => { buffers.delete(url); throw error; }));
  }
  return buffers.get(url);
}
function startBuffer(choice) {
  const bus = ctx.createGain();
  bus.gain.value = 2.5;   // master 按合成音的 0.4 倍音量走，这里补回 prefs.vol
  bus.connect(master);
  const g = { bus, nodes: [], timers: [] };
  loadBuffer(choice.file).then(buffer => {
    if (gen !== g) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(bus);
    src.start();
    g.nodes.push(src);
  }).catch(() => {
    // 解不出来就退回这个场景的合成音，不让按钮显示在播却没声音
    if (gen !== g) return;
    stopGen(g, .1);
    gen = startGen(motifs[choice.scene] || SCENES[choice.scene] || SCENES.home);
  });
  return g;
}

function fadeAudio(el, to, ms, done) {
  cancelAnimationFrame(el.fade);
  const from = el.volume, t0 = performance.now();
  const step = now => {
    const k = Math.max(0, Math.min(1, (now - t0) / ms));
    el.volume = from + (to - from) * k;
    if (k < 1) el.fade = requestAnimationFrame(step); else done?.();
  };
  el.fade = requestAnimationFrame(step);
}

const labels = {cn:'中式',jp:'日式',tarot:'塔罗'};
let base='home', view='', manual=null, selected=null, hover='', timer;
let ui={};
const motifs = {
  cn: { ...SCENES.home, scene:'cn', id:'gen:cn', title:'江月', chime:[294,330,392,440,494,588], gap:[1.6,3.2] },
  jp: { ...SCENES.detail, scene:'jp', id:'gen:jp', title:'花铃' },
  tarot: { ...SCENES.home, scene:'tarot', id:'gen:tarot', title:'星轨', drone:[65.4,98], chime:[262,392,494,587,740], gap:[2,4], cutoff:600 }
};
const pool = key => {
  const files = tracks.filter(t=>t.scene===key);
  return files.length || !motifs[key] ? files : [motifs[key]];
};
const defaults = () => [...pool(labels[base]?'detail':base),SCENES[base] || SCENES.detail,...pool('japan')];
function resolve(){
  if(manual) return manual;
  const candidates=pool(scene);
  if(labels[scene] && candidates.length){
    if(selected?.scene!==scene) selected=pick(candidates);
    return selected;
  }
  return defaults().find(t=>t.id===prefs[base]) || defaults()[0];
}
function sync(){
  const choice=resolve();
  if(playing && current?.id!==choice.id) playChoice(choice);
  if(ui.btn) render();
}
function stopCurrent(){
  if(gen){stopGen(gen,.6);gen=null;}
  if(file){
    const old=file;
    file=null;
    old.onended=null;
    fadeAudio(old,0,500,()=>{old.pause();old.removeAttribute('src');old.load();});
  }
  current=null;
}
function playChoice(choice){
  stopCurrent();
  current=choice;
  if(choice.id.startsWith('gen:') || mobile.matches){
    ensureCtx();
    ctx.resume();
    gen=choice.id.startsWith('gen:') ? startGen(choice) : startBuffer(choice);
    const t=ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value,t);
    master.gain.linearRampToValueAtTime(.4*prefs.vol,t+.8);
    return;
  }
  const audio=file=new Audio(choice.file);
  audio.volume=0;
  audio.loop=!!manual || !labels[choice.scene];
  audio.onended=()=>{
    if(file!==audio || !playing) return;
    const others=pool(scene).filter(t=>t!==choice);
    selected=others.length?pick(others):choice;
    playChoice(selected);
    render();
  };
  audio.play().then(()=>{
    if(file===audio) fadeAudio(audio,prefs.vol,700);
  }).catch(()=>{
    if(file===audio){stopCurrent();playing=false;render();}
  });
}
function render(){
  const cur=resolve();
  for(const button of [ui.btn,document.querySelector('.nb-big')]){
    if(!button) continue;
    button.setAttribute('aria-pressed',String(playing));
    button.setAttribute('aria-label',playing?'暂停背景音乐':'播放背景音乐');
    button.title=(playing?'暂停 · ':'播放 · ')+cur.title;
  }
  document.body.classList.toggle('bgm-on',playing);
  if(ui.pop.hidden) return;
  const opt=t=>'<option value="'+esc(t.id)+'"'+(t.id===cur.id?' selected':'')+'>'+esc(t.title)+'</option>';
  ui.pop.innerHTML='<p class="bgm-title">背景音乐 · '+(manual?'手动选曲':'跟随场景')+'</p>'+
    '<div class="music-styles">'+Object.entries(labels).map(([key,name])=>
      '<button type="button" data-style="'+key+'" aria-pressed="'+(cur.scene===key)+'" '+(pool(key).length?'':'disabled')+'>'+name+'</button>').join('')+'</div>'+
    '<select aria-label="选择曲目" id="music-song">'+Object.entries(labels).map(([k,n])=>
      '<optgroup label="'+n+'">'+pool(k).map(opt).join('')+'</optgroup>').join('')+
      '<optgroup label="原有配乐">'+defaults().map(opt).join('')+'</optgroup></select>'+
    '<button type="button" id="music-auto" aria-pressed="'+!manual+'">'+(manual?'恢复跟随场景':'✓ 跟随场景')+'</button>'+
    '<label class="bgm-vol">音量<input type="range" min="0" max="1" step="0.05" value="'+prefs.vol+'" id="bgm-vol"></label>'+
    '<button type="button" class="btn sm-text primary" id="bgm-play">'+(playing?'暂停':'播放')+'</button>';
}
const mobile = matchMedia('(max-width:900px), (pointer:coarse)');
function rememberPlayback(){
  if(!mobile.matches) return;
  prefs.muted=!playing;
  savePrefs();
}

// If the browser defers Web Audio, resume within a trusted gesture.
// Wait for a running context before scheduling tones or reporting playback.
function autoStart(){
  if(!mobile.matches || prefs.muted || !(window.AudioContext || window.webkitAudioContext)) return;
  const events=['touchend','click','keydown'];
  function disarm(){
    for(const type of events) document.removeEventListener(type,attempt,true);
    document.removeEventListener('visibilitychange',attempt);
  }
  function attempt(event){
    if(playing || prefs.muted) return disarm();
    if(document.hidden || event?.target?.closest?.('.bgm-wrap,.nb-big')) return;
    try {
      ensureCtx();
      ctx.resume().then(()=>{
        if(ctx.state!=='running' || document.hidden) return;
        disarm();
        if(playing || prefs.muted) return;
        playing=true;
        sync();
      }).catch(()=>{ /* try again on the next gesture */ });
    } catch { disarm(); }
  }
  for(const type of events) document.addEventListener(type,attempt,{capture:true,passive:true});
  document.addEventListener('visibilitychange',attempt);
  attempt();
}
function toggle(){
  playing=!playing;
  rememberPlayback();
  if(!playing) stopCurrent();
  sync();
}
function choose(t){
  if(!t) return;
  manual=t;
  if(!labels[t.scene] && t.scene!=='japan'){prefs[base]=t.id;savePrefs();}
  playing=true;
  rememberPlayback();
  if(file && current===t) file.loop=true;
  sync();
}
function follow(key){
  if(key===hover) return;
  hover=key;
  clearTimeout(timer);
  timer=setTimeout(()=>{
    const next=key || base;
    if(scene===next) return;
    scene=next;
    selected=null;
    if(!manual) sync();
  },key?380:950);
}
function locate(target){
  if(view==='result' && matchMedia('(max-width:849px)').matches) return;
  if(!target || target.closest('.bgm-wrap') || !ui.pop.hidden) return;
  if(target.closest('.cn-pick')) return; // 切签系（观音/关帝/黄大仙）不跟着切换配乐
  const zone=target.closest('[data-music],.rite[data-sys],.ex-tabs [data-i]');
  follow(zone?.dataset.music || zone?.dataset.sys || ['cn','jp','tarot'][zone?.dataset.i] || '');
}
export function setBgmScene(v,panel){
  const next=v==='sources'?'sources':['ask','draw'].includes(v)?'home':'detail';
  const area=v==='explore'||(v==='result' && matchMedia('(max-width:849px)').matches)?['cn','jp','tarot'][panel]:'';
  if(v===view && base===(area||next)) return;
  if(v!==view) manual=null;
  view=v;
  clearTimeout(timer);
  hover='';
  base=area||next;
  scene=base;
  selected=null;
  sync();
}
export async function initBgm(){
  ui={btn:document.querySelector('#bgm'),more:document.querySelector('#bgm-more'),pop:document.querySelector('#bgm-pop')};
  const close=()=>{
    ui.pop.hidden=true;
    ui.more.setAttribute('aria-expanded','false');
  };
  ui.btn.onclick=toggle;
  ui.more.onclick=()=>{
    clearTimeout(timer);
    hover=scene===base?'':scene;
    ui.pop.hidden=!ui.pop.hidden;
    ui.more.setAttribute('aria-expanded',String(!ui.pop.hidden));
    render();
  };
  ui.pop.onclick=e=>{
    const k=e.target.dataset.style;
    if(k){
      const list=pool(k).filter(t=>t.id!==resolve().id);
      choose(pick(list.length?list:pool(k)));
    }
    if(e.target.id==='music-auto'){
      manual=null;
      if(file) file.loop=!labels[scene];
      sync();
    }
    if(e.target.id==='bgm-play') toggle();
  };
  ui.pop.onchange=e=>{
    if(e.target.id==='music-song') choose([...tracks,...Object.values(motifs),...defaults()].find(t=>t.id===e.target.value));
  };
  ui.pop.oninput=e=>{
    if(e.target.id!=='bgm-vol') return;
    prefs.vol=Number(e.target.value);savePrefs();
    if(gen) master.gain.setTargetAtTime(.4*prefs.vol,ctx.currentTime,.1);
    if(file){cancelAnimationFrame(file.fade);file.volume=prefs.vol;}
  };
  document.addEventListener('click',e=>{if(!e.target.closest('.bgm-wrap'))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ui.pop.hidden){close();ui.more.focus();}});
  for(const event of ['pointerover','focusin','pointerdown']) document.addEventListener(event,e=>locate(e.target));
  document.addEventListener('visibilitychange',()=>{
    if(ctx){if(document.hidden)ctx.suspend();else if(playing)ctx.resume();}
  });
  autoStart();
  try{
    const res=await fetch('data/music.json',{cache:'no-cache'});
    // 手机只用 assets/audio/lite 里的短版（单声道 32 kbps，每首约 200 KB），电脑用完整配乐
    if(res.ok) tracks=(await res.json()).tracks.filter(t=>!!t.mobile===mobile.matches);
  }catch{tracks=[];}
  sync();
}
