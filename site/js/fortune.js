import { lexicon } from './culture.js?v=16';
import { norm } from './text.js';

export const japaneseRanks = ['凶','末吉','末小吉','小吉','半吉','吉','大吉'];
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