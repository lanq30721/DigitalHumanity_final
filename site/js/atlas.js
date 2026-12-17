// 地图点位与文本分开，保留同一传本关联多个地点的关系。
const bookNames = {wen:'文王金钱课',jiazi:'天上圣母六十甲子签',sheng:'四圣真君灵签'};
const sources = {wen:'文王金錢課',jiazi:'天上聖母六十甲子籤',sheng:'四聖真君靈籤'};
const blurbs = {
  wen:'本地节录 26 课，依次可读象曰、诗曰和断曰。与台南六十四卦灵签分列。',
  jiazi:'维基文库本共 60 首，附干支和卦头故事，可与台南市民政局整理本对读。',
  sheng:'《正统道藏》正一部。本地仅收《降灵劝世格言》及 49 条目录，未收各签正文。'
};
const points = {
  jiezhou:[34,43], tangyin:[68,35], suzhou:[44,57], putuo:[85,48],
  ganzhou:[37,71], putian:[86,63], hongkong:[42,86], tainan:[68,94]
};
// 这两部已收进签库，点了就在签库里翻
const archived = {wen:'wenwang-jinqianke',jiazi:'tianshang-shengmu'};
let pairData,books,number=1,book='wen';
export function mapPins(regions,selected,esc){
  const ends=regions.map(r=>points[r.id]||[r.x*100,r.y*100]);
  const lines=regions.map((r,i)=>`<line x1="${r.x*100}" y1="${r.y*100}" x2="${ends[i][0]}" y2="${ends[i][1]}" vector-effect="non-scaling-stroke" class="${r.id===selected?'on':''}"/><circle data-act="region" data-id="${esc(r.id)}" class="${r.id===selected?'on':''}" cx="${r.x*100}" cy="${r.y*100}" r="0.9" transform="translate(0 ${r.y*100*(1-1.414)}) scale(1 1.414)"/>`).join('');
  return `<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>`+
    regions.map((r,i)=>`<button class="atlas-pin" type="button" data-act="region" data-id="${esc(r.id)}" aria-pressed="${r.id===selected}" style="left:${ends[i][0]}%;top:${ends[i][1]}%">${esc(r.name)}</button>`).join('');
}
export function shelf(){
  return `<div class="atlas-shelf"><b>古籍别卷</b>${Object.entries(bookNames).map(([k,name])=>`<button type="button" data-book="${k}">${name}</button>`).join('')}</div>`;
}
function pager(length,idx,unit){
  if(length<2)return '';
  return `<div class="atlas-page"><button type="button" data-step="-1" aria-label="上一${unit}" ${idx===1?'disabled':''}>‹</button>
    <select aria-label="选第几${unit}">${Array.from({length},(_,i)=>`<option value="${i+1}" ${idx===i+1?'selected':''}>第 ${i+1} ${unit}</option>`).join('')}</select>
    <button type="button" data-step="1" aria-label="下一${unit}" ${idx===length?'disabled':''}>›</button></div>`;
}
function navigate(el,idx,update){
  el.onchange=e=>{if(e.target.matches('select'))update(+e.target.value,'select')};
  el.onclick=e=>{const step=e.target.closest('[data-step]');if(step)update(idx+Number(step.dataset.step),'[data-step="'+step.dataset.step+'"]')};
}
function restore(el,selector){
  if(selector)(el.querySelector(selector+':not(:disabled)')||el.querySelector('select'))?.focus({preventScroll:true});
}
export async function bindAtlas(el,region,getJSON,esc){
  // 签库卡片顶上是查找栏，内容写进下面的 .lib-body
  const info=el.querySelector('.lib-body')||el.querySelector('.info');
  const shelfButtons=el.querySelectorAll('[data-book]');
  for(const btn of shelfButtons)btn.onclick=async()=>{
    book=btn.dataset.book;
    for(const b of shelfButtons)b.setAttribute('aria-pressed',String(btn===b));
    el.querySelectorAll('.atlas-pin').forEach(b=>b.setAttribute('aria-pressed','false'));
    el.querySelector('.cn-map').classList.add('atlas-reading');
    if(archived[book]){el.dispatchEvent(new CustomEvent('lib-open',{bubbles:true,detail:{set:archived[book]}}));return;}
    info.innerHTML=`<small>古籍别卷　·　未指定地点</small><h3>${bookNames[book]}</h3><p class="sub">${blurbs[book]}</p><div class="atlas-sheet">正在翻开…</div>
      <p class="src"><a target="_blank" rel="noopener" href="https://zh.wikisource.org/wiki/${sources[book]}">维基文库 · ${bookNames[book]} ↗</a></p>`;
    (info.closest('.info')||info).scrollTop=0;
    const block=info.querySelector('.atlas-sheet');
    try{books ||= await getJSON('data/atlas-books.json')}catch{block.textContent='古籍载入失败，请重新选择。';return}
    if(!block.isConnected)return;
    const rows=books[book];
    function show(n,focus){
      const [title,...lines]=rows[n-1];
      block.innerHTML=pager(rows.length,n,book==='wen'?'课':'签')+`<h4>${esc(title)}</h4>${lines.map(l=>`<p>${esc(l)}</p>`).join('')}`;
      navigate(block,n,show);
      restore(block,focus);
    }
    show(1);
  };
  const list=info.querySelector('.list');
  if(!region||!list||!['ganzhou','putian','suzhou','jiezhou'].includes(region.id))return;
  const holder=document.createElement('div');
  holder.className='atlas-pair';
  list.after(holder);
  try{
    [pairData,books]=await Promise.all([pairData || getJSON('data/guandi-jiangdong-variants.json'), books || getJSON('data/atlas-books.json')]);
  }catch{holder.textContent='对照本载入失败，请重新选择地点。';return}
  if(!holder.isConnected)return;
  const {lots,meta:{stats}}=pairData;
  function show(n,focus){
    number=n;
    const row=lots.find(l=>l.number===n);
    const note=books.notes[n-1];
    const open=holder.querySelector('details')?.open;
    const verse=(key,label)=>`<div><b>${label}</b><p lang="zh-Hant">${row[key].map((line,i)=>Array.from(line,(ch,j)=>row.diffs.some(d=>d.line===i+1&&d.pos===j+1)?`<mark>${esc(ch)}</mark>`:esc(ch)).join('')).join('<br>')}</p></div>`;
    holder.innerHTML=`<div class="atlas-caption"><h4>百签对读</h4>${pager(lots.length,n,'签')}</div>
      <div class="atlas-verses">${verse('jiangdong','江东王 · 道藏本')}${verse('guandi','关帝 · 清刊本')}</div>
      <p class="fine" aria-live="polite">第 ${n} 签${row.diffs.length?'有 '+row.diffs.length+' 处字形或用字差异':'四句全同'}。两本逐字比较，${stats.identical} 首相同，${stats.differ} 首有异。</p>
      <details class="atlas-notes" ${open?'open':''}><summary>江东王原注 · 第 ${n} 签</summary>
      ${note.lines.map(l=>`<p lang="zh-Hant">${esc(l)}</p>`).join('')}
      <p>江东王本未标吉凶。同号关帝签为「${esc(note.grade)}」，题作《${esc(note.title)}》。</p></details>`;
    navigate(holder,n,show);
    restore(holder,focus);
  }
  show(number);
}

const suits=[
  ['wands','权杖','火','发芽的枝条伸出云端，像刚萌生的念头。'],
  ['cups','圣杯','水','水从杯沿溢出，落向池中的睡莲。'],
  ['swords','宝剑','风','剑尖托起王冠，远山在云下铺开。'],
  ['pentacles','星币','土','掌心托着一枚星币，花园深处的小径通向远山。']
];
export function suitFrame(){
  return `<div class="suit-frame">${suits.map(([id,name,element],i)=>`<button class="suit-ace" data-suit="${i}" type="button" aria-pressed="false" aria-label="${name}王牌 · ${element}"><img src="assets/tarot/ace-${id}.jpg" alt="" loading="lazy"><span>${name} · ${element}</span></button>`).join('')}</div>`;
}
export function bindSuits(el){
  const line=el.querySelector('.suit-note');
  const original=line.textContent;
  const buttons=el.querySelectorAll('[data-suit]');
  for(const btn of buttons)btn.onclick=()=>{
    const active=btn.getAttribute('aria-pressed')!=='true';
    for(const b of buttons)b.setAttribute('aria-pressed',String(b===btn&&active));
    const [,name,,caption]=suits[+btn.dataset.suit];
    line.textContent=active?name+'王牌 · '+caption:original;
  };
}

