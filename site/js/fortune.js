import { lexicon } from './culture.js?v=16';
import { norm } from './text.js';

export const japaneseRanks = ['凶','末吉','末小吉','小吉','半吉','吉','大吉'];

// 吉凶得分：中式签与日本签各按本签谱等级折成 0–100，再平均。≥80、≤30 时弹出彩蛋。
const chineseRanks = [
  ['下签','中下签','中签','中上签','上签'],
  ['下下','下平','下吉','中平','上平','中吉','上吉',['大吉','上上']],
  ['下下','中平','中吉','上吉','上上'],
];
const LUCKY = 80, UNLUCKY = 30;
function normalize(rank, scale) {
  const index = scale.findIndex(level => Array.isArray(level) ? level.includes(rank) : level === rank);
  return index < 0 ? null : index / (scale.length - 1) * 100;
}
export function fortuneScore(results) {
  const record = results.cn && results.cn.rec;
  const g = record && record.grade ? record.grade.trim().split(/\s+/).pop() : '';
  const scale = record && record.id.includes('wongtaisin') ? chineseRanks[2]
    : g.endsWith('签') ? chineseRanks[0] : chineseRanks[1];
  const china = normalize(g, scale);
  const japan = normalize(results.jp && results.jp.rec.rank ? results.jp.rec.rank.trim() : '', japaneseRanks);
  if (china === null || japan === null) return null;
  return { china, japan, total: (china + japan) / 2 };
}
const fmt = n => String(Math.round(n * 10) / 10);
const eggs = {
  lucky: ['上上之兆', '月满星明。\n好运来时，正是用力的时候。'],
  unlucky: ['否极泰来', '灯在手中，云会散开。\n行动起来会有好消息！']
};
export function renderFortune(results, celebrate) {
  const score = fortuneScore(results);
  const readout = document.querySelector('#fortune-score');
  readout.hidden = !score;
  if (!score) return;
  readout.querySelector('strong').textContent = fmt(score.total);
  readout.querySelector('small').textContent = '中式签 ' + fmt(score.china) + ' · 日本签 ' + fmt(score.japan) + ' · 各占一半';
  const kind = score.total >= LUCKY ? 'lucky' : score.total <= UNLUCKY ? 'unlucky' : '';
  const dialog = document.querySelector('#fortune-egg');
  if (!celebrate || !kind || !dialog.showModal) return;
  dialog.className = 'fortune-egg ' + kind;
  dialog.querySelector('h2').textContent = eggs[kind][0];
  dialog.querySelector('.egg-score strong').textContent = fmt(score.total);
  dialog.querySelector('.egg-line').textContent = eggs[kind][1];
  const btn = dialog.querySelector('.egg-btn');
  btn.onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  btn.focus();
}
const phone = matchMedia('(max-width:849px)');
const names = { cn:'灵签', jp:'御神签', tarot:'塔罗', compare:'对读' };
let observer;
let active;
let resizeTimer;
function watch(sections,select) {
  observer?.disconnect();
  if(!phone.matches || !sections.length) return;
  const offset=Math.round(innerHeight*.38);
  observer = new IntersectionObserver(entries=>{
    if(document.body.dataset.view!=='result') return;
    for(const e of entries) if(e.isIntersecting) select(e.target.dataset.music || 'compare');
  },{rootMargin:`-${offset}px 0px -${Math.max(0,innerHeight-offset-8)}px 0px`});
  sections.forEach(([,el])=>observer.observe(el));
}

export function setReading(onScene) {
  stopReading();
  const nav = document.querySelector('#reading-nav');
  const cards = [...document.querySelectorAll('#slips .slip')];
  const sections = cards.map(el => [el.dataset.music,el]);
  if (document.querySelector('#compare').childElementCount) sections.push(['compare',document.querySelector('#compare')]);
  nav.replaceChildren();
  nav.hidden = !cards.length;
  function select(key) {
    active = key;
    document.body.dataset.reading = key;
    for(const b of nav.children) b.setAttribute('aria-pressed',String(b.dataset.key===key));
    if(document.body.dataset.view==='result') onScene(['cn','jp','tarot'].indexOf(key));
  }
  sections.forEach(([key,el],i)=>{
    const b = document.createElement('button');
    b.dataset.key = key;
    b.textContent = names[key];
    b.onclick = ()=>el.scrollIntoView({block:'start',behavior:'instant'});
    nav.append(b);
    const next = sections[i+1];
    if(next && el.matches('.slip')){
      const link = document.createElement('button');
      link.className = 'read-next';
      link.textContent = '↓  ' + (next[0]==='compare'?'看看吉凶怎么分':'继续读'+names[next[0]]);
      link.onclick=()=>nav.children[i+1].click();
      el.append(link);
    }
  });
  if(!cards.length) return;
  select(sections[0][0]);
  watch(sections,select);
  phone.onchange=()=>{select(active); watch(sections,select);};
  window.addEventListener('resize', refresh);
  function refresh(){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>watch(sections,select),150);
  }
  stopReading=()=>{window.removeEventListener('resize',refresh);clearTimeout(resizeTimer);phone.onchange=null;observer?.disconnect();};
}
export let stopReading=()=>{};

const grade = rec => (rec.grade || rec.rank || '').trim().split(/\s+/).pop();
const questions = {
  ACT:'诗里劝人做什么，或别做什么？',
  COND:'这句话为好结果设了什么条件？',
  VIRT:'这句诗怎样评价人的品行？',
  TURN:'事情要到什么时候才会变化？'
};
function closeRead(el,rec){
  const text=rec.lines.join('，');
  el.replaceChildren('第'+rec.number+' · '+grade(rec)+'　');
  const normalized=norm(text);
  for(const [type,pattern] of Object.entries(lexicon)){
    const hit=new RegExp(pattern).exec(normalized);
    if(!hit || normalized.length!==text.length) continue;
    const mark=document.createElement('mark');
    const prompt=document.createElement('small');
    mark.textContent=text.slice(hit.index,hit.index+hit[0].length);
    prompt.textContent='读到「'+mark.textContent+'」，'+questions[type];
    el.append(text.slice(0,hit.index),mark,text.slice(hit.index+hit[0].length),prompt);
    return;
  }
  el.append(text);
}

// Compare raw labels within each book. Reuse the exhibition's three groups.
export function compareBooks(host, books, rules, tarot) {
  const labels = ['上段','中段','下段'];

  const panels = books.map(({pool,rule,rec})=>{
    const bins = rules[rule].map(set=>pool.records.filter(r=>set.includes(grade(r))));
    return {pool,rec,bins,selected:bins.findIndex(bin=>bin.some(r=>r.id===rec.id))};
  });
  if(panels.length!==2) return;
  const [cn,jp] = panels;
  const tilt = (jp.selected-cn.selected)*4;
  host.innerHTML = `<h3>两本签谱，怎样说吉凶？</h3>
    <div class="balance" style="--tilt:${tilt}deg" aria-hidden="true">
      <div><b>${grade(cn.rec)}</b><b>${grade(jp.rec)}</b></div>
      <i>✧</i>
    </div>
    <p>${tilt===0?'这两支签落在同一档。':tilt<0?'浅草寺签的判词更吉。':cn.pool.name+'的判词更吉。'}哪一档最常见？点色条换一首，找找诗里给人的提醒。</p>
    <div class="book-grid"></div>
    <p class="book-note">每本各 ${jp.pool.records.length} 支。按本展的分档，${cn.pool.name}有 ${cn.bins[1].length} 支居中，浅草寺有 ${jp.bins[1].length} 支居中。分档只用于比较这两本签谱。</p>
    <div class="turn-meaning"></div>
    <div class="book-links"><a href="#explore-culture">看百签分布 →</a><a href="#deeds">吉签也有条件吗？ →</a></div>`;
  for(const {pool,bins,selected,rec} of panels) {
    const panel = document.createElement('section');
    panel.innerHTML = `<h4>${pool.name} · ${grade(rec)}</h4><div class="book-bar"></div><small></small><blockquote aria-live="polite"></blockquote>`;
    const bar=panel.querySelector('.book-bar');
    const pos=bins.map(bin=>bin.findIndex(r=>r.id===rec.id));
    function show(i){
      const bin=bins[i], r=bin[pos[i]];
      for(const b of bar.children) b.setAttribute('aria-pressed',String(b===bar.children[i]));
      panel.querySelector('small').textContent=labels[i]+' · '+[...new Set(bin.map(grade))].join('、');
      closeRead(panel.querySelector('blockquote'),r);
    }
    bins.forEach((bin,i)=>{
      const b=document.createElement('button');
      b.style.flex=bin.length+' 1 0';
      b.setAttribute('aria-label',pool.name+labels[i]+bin.length+'支，换读一首');
      b.textContent=labels[i][0]+' '+bin.length;
      b.disabled=!bin.length;
      b.onclick=()=>{ pos[i]=(pos[i]+1)%bin.length; show(i); };
      bar.append(b);
    });
    show(selected<0?0:selected);
    host.querySelector('.book-grid').append(panel);
  }
  if(tarot){
    const el=host.querySelector('.turn-meaning');
    el.innerHTML='<h4></h4><p aria-live="polite"></p><button></button>';
    let rev=tarot.orient==='rev';
    const update=()=>{
      el.querySelector('h4').textContent='换个方向读「'+tarot.rec.name_zh+'」 · '+(rev?'逆位':'正位');
      el.querySelector('p').textContent=tarot.words?.[rev?'逆位':'正位']?.迷津 || tarot.rec[rev?'meaning_rev':'meaning_up'];
      el.querySelector('button').textContent=rev?'对照正位':'对照逆位';
    };
    el.querySelector('button').onclick=()=>{rev=!rev;update();};
    update();
    el.insertAdjacentHTML('beforeend','<small>正逆位改变读法，不计入吉凶。两种提醒中，哪一句会让你改变下一步？</small>');
  }
}