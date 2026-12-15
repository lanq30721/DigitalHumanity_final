// 文化展只读本地语料，不接入抽签逻辑。
const names = ['判词分布','意象共现','主题提取','跨本寻句','签诗细读','版本校勘','吉凶与人事'];
// 阅读顺序：吉凶怎么分 → 吉凶要人做什么 → 写了什么 → 怎么流传 → 细读一首（各地卜法见中国、日本两块面板的「占卜地图」）
const ORDER = [0,6,1,2,3,5,4];
const groups = ['上段','中段','下段','不明'];
const rules = {
  gy:[['上签','中上签'],['中签'],['中下签','下签']],
  gd:[['上上','大吉','上吉'],['中吉','上平','中平'],['下平','下吉','下下']],
  wt:[['上上','上吉'],['中吉','中平'],['下下']],
  ss:[['大吉','吉'],['半吉','小吉','末小吉','末吉'],['凶']]
};
rules.ky = [...rules.ss,['不明']];
// Gephi 导出的两张全图，挂在「意象共现」「主题提取」两章
const swatch = list => `<ul class="dh-swatch">${list.map(([c,t,small])=>`<li><i style="--c:${c}"></i><span>${t}${small?`<small>${small}</small>`:''}</span></li>`).join('')}</ul>`;
const gephi = (src,alt,title,text,legend) => `<figure class="dh-gephi"><a href="${src}" target="_blank" rel="noopener" title="在新页面打开原图">
  <img src="${src}" alt="${alt}" loading="lazy"></a><figcaption><h4>${title}</h4><p>${text}</p>${legend}<p class="dh-note">点图在新页面打开原图，可放大细读。用 Gephi 绘制。</p></figcaption></figure>`;
const shades = ['#347b79','#c69b50','#934d58','#a1acbb'];
const topics = ['未通与转机','劳心与自省','功名与富贵','云开月明','劝君与家门','花木与春风'];
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const btn = (type,value,label,on=false,attrs='') =>
  `<button type="button" data-dh="${type}" data-v="${esc(value)}" aria-pressed="${on}" ${attrs}>${label}</button>`;
const options = (list,current) => list.map(([v,l])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(l)}</option>`).join('');
const toggle = (type,labels,sel) => `<div class="dh-switch">${labels.map((l,i)=>btn(type,i,l,i===sel)).join('')}</div>`;
const pct = (n,d) => Number((100*n/d).toFixed(1))+'%';
const state = {page:0, echo:'gy38-ss38', length:4, mode:0, set:'ss', grade:2, word:'月', near:'云', focus:'', topic:3, story:0, pos:0, dm:'any', db:0, hit:86};
let data, pending;
const box = () => document.querySelector('#dh-body');
const shell = () => document.querySelector('#ex-var');
const get = key => data.sets[key];
const read = id => get(id.slice(0,2)).rows.find(r=>r.id===id);
const has = (r,w) => r.t.some(l=>l.includes(w));
function poem(r,words=[]) {
  const key=r.id.slice(0,2);
  const lines=r.l.map((line,i)=>{
    const indices=new Set();
    for(const w of words.filter(Boolean)){
      for(let j=0;j<r.t[i].length;j++) if(r.t[i].startsWith(w,j))
        for(let m=0;m<w.length;m++) indices.add(j+m);
    }
    return Array.from(line,(ch,j)=>indices.has(j)?`<mark>${esc(ch)}</mark>`:esc(ch)).join('');
  });
  return `<div class="dh-poem"><b>${get(key).name} · 第 ${r.n} ${['ss','ky','fs'].includes(key)?'番':'签'}</b><em>${esc(r.g)}</em>
    <div lang="${key==='fs'||key==='ky'?'ja':'zh'}">${lines.join('<br>')||'本条有判词，未收录诗文'}</div></div>`;
}

function reader(rows,title,words=[]) {
  if(!rows.length) return '<p>本组未见匹配的签诗。</p>';
  state.pos=Math.max(0,Math.min(rows.length-1,state.pos));
  return `<aside class="dh-reader" aria-live="polite"><div class="dh-turn"><span>${title}</span>
    <div><button type="button" data-dh="prev" aria-label="上一签" ${state.pos?'':'disabled'}>‹</button>
    <select id="dh-pos" aria-label="跳至签诗">${options(rows.map((r,i)=>[i,`${i+1} / ${rows.length}`]),state.pos)}</select>
    <button type="button" data-dh="next" aria-label="下一签" ${state.pos+1===rows.length?'disabled':''}>›</button></div></div>
    ${poem(rows[state.pos],typeof words==='function'?words(rows[state.pos]):words)}</aside>`;
}

// 「用其中，执两端」：每套百签画成三只签筒（吉 · 中 · 凶），筒高即支数，筒口连成一条线——中国是山，日本是谷
function shape(){
  const band = key => [0,1,2].map(i=>get(key).rows.filter(r=>rules[key][i].includes(r.g)).length);
  const tube = (key, big) => {
    const n=band(key), W=big?360:150, H=big?250:96, base=big?205:70, top=big?150:52, w=big?66:26, xs=[W*.2,W*.5,W*.8];
    const y=v=>base-v/100*top*1.45;
    const P=xs.map((x,i)=>[x,y(n[i])]);
    const cx=2*P[1][1]-(P[0][1]+P[2][1])/2;
    const curve=`M${P[0][0]-w*.6},${P[0][1]+(P[0][1]-P[1][1])*.25} L${P[0][0]},${P[0][1]} Q${P[1][0]},${cx} ${P[2][0]},${P[2][1]} L${P[2][0]+w*.6},${P[2][1]+(P[2][1]-P[1][1])*.25}`;
    const sticks=(x,yt,i)=>big?Array.from({length:7},(_,k)=>{const sx=x-w*.33+k*w*.11, h=10+((k*37+i*11)%9);return `<line x1="${sx}" y1="${yt}" x2="${sx+(k-3)*.8}" y2="${yt-h}" class="sh-st"/>`;}).join(''):'';
    const tubes=n.map((v,i)=>{const x=xs[i], yt=y(v);return `${sticks(x,yt,i)}<rect x="${x-w/2}" y="${yt}" width="${w}" height="${base-yt}" rx="${big?7:3}" style="fill:${shades[i]}"/>
      <text x="${x}" y="${yt-(big?22:6)}" class="sh-n">${v}</text>${big?`<text x="${x}" y="${base+24}" class="sh-b">${['吉','中','凶'][i]}</text>`:''}`;}).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${get(key).name}：吉 ${n[0]}、中 ${n[1]}、凶 ${n[2]}">
      <line x1="${W*.06}" y1="${base}" x2="${W*.94}" y2="${base}" class="sh-ground"/>${tubes}<path d="${curve}" class="sh-curve"/></svg>`;
  };
  const card=(key,cap,big)=>`<figure class="sh-card${big?' big':''}">${tube(key,big)}<figcaption>${cap}</figcaption></figure>`;
  return `<section class="dh-shape">
    <div class="sh-head"><h3>用其中，执两端</h3><p>《中庸》说舜「执其两端，用其中于民」。同奉观音的两套百签，正好各取一半：中国的签把最多的一份放在中间，日本的签把吉、凶各推到一端。</p></div>
    <div class="sh-pair">
      ${card('gy','<b>中国 · 观音灵签</b>　中段 51 支，凶藏进「中签」','big')}
      <div class="sh-vs" aria-hidden="true">山<i></i>谷</div>
      ${card('ss','<b>日本 · 浅草寺观音百签</b>　两端 82 支，凶直接写出','big')}
    </div>
    <div class="sh-row"><span class="sh-lab">同国不同神，形状一样</span>${card('gd','关帝灵签')}${card('wt','黄大仙灵签')}<span class="sh-lab">同一签谱的另一传本</span>${card('ky','清水寺观音百签')}</div>
    <p class="dh-note">筒高为百签中各段的支数，三档分法见下方「签文等级设置一览」。观音与关帝分不出差别（χ² 检验 p = 0.71），观音与浅草差别显著（p &lt; 0.001）。</p>
  </section>`;
}

function grades(){
  const {mode,set,grade}=state;
  const split = key => {
    const bands=rules[key];
    if(mode===1) return bands.flat().map(g=>({name:g,list:[g],color:bands.findIndex(a=>a.includes(g))}));
    if(mode===2) return [{name:'其余已知',list:[...bands[0],...bands[1],...bands[2].slice(0,-1)],color:0},
      {name:bands[2].at(-1),list:bands[2].slice(-1),color:2},...(key==='ky'?[{name:'不明',list:['不明'],color:3}]:[])];
    return bands.map((list,i)=>({name:groups[i],list,color:i}));
  };
  // 每套百签画成一根签条：签条长度即一百支，自上而下按段着色，数字写在签旁
  const slip = key =>{
    const s=get(key), jp=key==='ss'||key==='ky';
    const parts=split(key).map((v,i)=>{
      const n=s.rows.filter(r=>v.list.includes(r.g)).length;
      const label=`${v.name} ${n}`;
      const attrs=`title="${s.name} · ${label} 支" aria-label="${s.name} · ${label} 支"`;
      const on=key===set&&i===grade;
      return {n,on,
        seg:n?btn('grade',key+i,`<i></i><span>${n>=6?`${esc(v.name)} <em>${n}</em>`:''}</span>`,on,attrs+` style="flex-grow:${n};--c:${shades[v.color]}"`):'',
        link:n&&n<6?btn('grade',key+i,label,on,attrs):''};
    });
    return `<figure class="dh-slip ${jp?'jp':'cn'}"><div class="dh-stick">${parts.map(p=>p.seg).join('')}</div>
      <figcaption><b>${esc(s.name)}</b>${parts.some(p=>p.link)?`<span class="dh-keys">${parts.map(p=>p.link).join('')}</span>`:''}</figcaption></figure>`;
  };
  const sel=split(set)[grade];
  const rows=get(set).rows.filter(r=>sel.list.includes(r.g));
  const f=get('fs').rows;
  const follow=f.filter(r=>r.g.includes('凶後'));
  return shape()+`<div class="dh-line"><h3>一百支签里，有多少支报忧？</h3>${toggle('mode',['三档对照','原始等级','只看最低档'],mode)}</div>
    <div class="dh-split"><div>
    <p class="dh-note">一根签条即一百支签，自上而下为${mode===2?'其余与最低档':'上、中、下'}。点签条上的颜色读原签。${mode===1?'同色之间的细线分隔原级。':mode===2?'只计下签、下下或凶。':''}</p>
    <div class="dh-slips"><div class="dh-label">中国 · 三套百签</div>${['gy','gd','wt'].map(slip).join('')}
    <i aria-hidden="true"></i><div class="dh-label">日本 · 两个传本</div>${slip('ss')}${slip('ky')}</div>
    </div><div>${reader(rows,`${get(set).name} · ${sel.name}`)}
    <p class="dh-note">本组原级　${sel.list.join('、')}</p>
    <h4>${['「下吉」也算凶吗？','都是中段，语气相同吗？','最低档相差多少？'][mode]}</h4>
    <p>${['按三档合并，三套中国百签共 67 / 300 落在下段（22.3%），浅草寺为 30 / 100。关帝的「下吉」带一个吉字，按位置归入下段仍有争议。切换到最低档，看看差距怎样变。','观音用「中签」接住一半以上的结果。黄大仙有 29 支「中吉」，清水寺有 6 支「半吉」。一旦都写成「中」，读者能听出的那点喜意就消失了。','三套中国百签共 59 / 300（19.7%），浅草寺为 30 / 100。关帝有 24 支下下，黄大仙只有 18 支。两套之间相差 6 个百分点，恰好等于关帝与浅草寺的差距。'][mode]}</p>
    </div></div>
    <div class="dh-coda"><h4>把「后来」写进判词</h4><p>伏见稻荷所收 ${f.length} 支和歌签，有 ${follow.length} 支明写「凶後吉」「小凶後吉」或「凶後大吉」。若只数「凶」字，一支许诺转机的签就会被读反。台南六十甲子签的资料没有独立等级，两者都另读。</p>
    <div class="dh-keys">${btn('storyJump',3,'读伏见的月与灯火 →')}${btn('pair',33,'同诗何以异判？看第 33 番 →')}</div></div>
    <details><summary>签文等级设置一览</summary>${['gy','gd','wt','ss'].map(key=>`<p>${key==='ss'?'浅草寺、清水寺':get(key).name}　${rules[key].map((a,i)=>groups[i]+' · '+a.join('、')).join('　')}</p>`).join('')}
    <p>三档用于观察各本如何分配等级，彼此没有等距关系。清水寺第 19 番不明，保留在 100 支分母里。第 40 番缺诗但有等级。两寺同源，不合并为 200 个独立样本。比例描述所收版本，不能推及整个国家或实际求签频率。</p></details>`;
}

function network(){
  const {word,near,focus}=state;
  const links=data.edges.filter(e=>e.a===word||e.b===word).map(e=>({w:e.a===word?e.b:e.a,n:e.count})).sort((a,b)=>b.n-a.n);
  const visible=links.slice(0,10);
  if(near && !visible.some(v=>v.w===near)) visible[9]=links.find(v=>v.w===near);
  const coords=visible.map(({w,n},i)=>{
    const rad=2*Math.PI*i/visible.length;
    return {w,n,x:250+198*Math.cos(rad),y:152+114*Math.sin(rad)};
  });
  const node=w=>data.nodes.find(n=>n.word===w);
  const dot=({w,n,x,y})=>btn('neighbor',w,`${w}<small>${n}</small>`,near===w,`style="left:${x/5}%;top:${y/3.04}%;--tone:${['#87517f','#5f7020','#b0562e','#2a7d6a'][node(w).group-1]}"`);
  const pool=[...data.core,'ky'];
  const hits=key=>get(key).rows.filter(r=>has(r,word)&&(!near||has(r,near)));
  const rows=focus?hits(focus):data.core.flatMap(hits);
  return `<div class="dh-line"><h3>哪些字，常在同一首诗里相逢？</h3>
   <div class="dh-select"><label>中心词 <select id="dh-word">${options([...data.nodes].sort((a,b)=>b.count-a.count).map(v=>[v.word,v.word+' · '+v.count]),word)}</select></label>
   <label>同行词 <select id="dh-near">${options([['','不限'],...links.map(v=>[v.w,v.w+' · '+v.n])],near)}</select></label></div></div>
   <div class="dh-split"><div>
   <div class="dh-orbit"><svg viewBox="0 0 500 304" aria-hidden="true"><ellipse cx="250" cy="152" rx="198" ry="114" fill="none" stroke="#ba914c" stroke-dasharray="2 5"/>
   ${coords.map(c=>`<line x1="250" y1="152" x2="${c.x}" y2="${c.y}" stroke="${near===c.w?'#b27824':'#749ca8'}" stroke-opacity=".72" stroke-width="${1+4*c.n/links[0].n}"/>`).join('')}</svg>
   ${btn('neighbor','',`${word}<small>${node(word).count} 首</small>`,!near,'class="dh-hub"')}${coords.map(dot).join('')}</div>
   <p class="dh-note">点外围词看两词共现，点中心看单词。数字为命中首数，线越粗共现越多。只画最常见的十条邻边，另选的词会替换末位。词色与下方全图相同，是按模块度做社群发现的结果。</p>
   <div class="dh-keys">${['月','云','君','心','贵人','春','舟','功名'].map(w=>btn('word',w,w,w===word)).join('')}</div>
   </div><div>
   <h4>${word} ${near?' × '+near:''}　各本所占比例</h4>
   <div class="dh-hits">${pool.map(key=>{
     const n=hits(key).length, total=get(key).rows.filter(r=>r.l.length).length;
     return btn('focus',key,`<span>${get(key).name}</span><i style="--fill:${pct(n,total)}"></i><span>${n}/${total}</span>`,focus===key,n?'':'disabled');
   }).join('')}</div>
   <p class="dh-note">点签系单独读。再点返回五本合计，清水寺仅供对照。</p>
   ${reader(rows,focus?get(focus).name+' · '+rows.length+' 首':'五本合计 · '+rows.length+' 首',[word,near])}</div></div>
   ${gephi('assets/gephi/word-network.webp','字词共现网络全图：心、君、天、月、云等字词按共现连线，分为四色社群','全图 · 字词共现网络',
     `先统一繁简与日文新字体，再用人工选定的 ${data.nodes.length} 个检索词逐句匹配五本汉诗，同一首诗只计一次。<b>节点</b>：一个字或词，大小表示出现的诗数。<b>边</b>：两个词出现在同一首签诗中，权重为共现的诗数（无向）。<b>颜色</b>：按模块度做社群发现的结果，上方环图沿用同一分组。`,
     swatch([['#e5cbe1','劝诫与人事','心 君 时 须 莫 福 家 守'],['#cfd98c','行路与天地','天 山 日 水 路 难 风 逢'],['#febfa0','云月与光明','月 云 明 光 渐 暗 分明'],['#abdacd','花木与时令','春 花 遇 雨 秋 木']]))}
   <div class="dh-coda"><h4>月光有几种用法？</h4><p>「云」与「月」同现于 25 首，浅草寺占 13 首。观音第 38 签等云散，黄大仙第 10 签却要借一阵狂风。把词连在一起只找到了相似的天色，还得看谁在等，谁想改变它。</p>${btn('storyJump',0,'读三首云月诗 →')}</div>
`;
}
function model(){
  const {topic,focus}=state;
  const t=data.topics[topic];
  const rows=t.members.filter(m=>m.startsWith(focus)).map(read);
  return `<div class="dh-line"><h3>谁在劝人，谁在写景？</h3><span class="dh-note">460 首汉诗 · 非负矩阵分解（NMF）</span></div>
    <div class="dh-split"><div><p>同为七言四句，关帝有 41 首归在「劝君与家门」，黄大仙却有 43 首落在「花木与春风」。把两者合成一个「中国」平均值，最鲜明的写法反而消失了。</p>
    <div class="dh-heat"><b>主主题</b>${['观音','关帝','黄大仙','甲子','浅草'].map((n,i)=>`<b>${n}<small>${get(data.core[i]).rows.length} 首</small></b>`).join('')}
    ${data.topics.map((t,i)=>btn('topic',i,topics[i],i===topic&&!focus)+data.core.map(key=>{
      const n=t.members.filter(m=>m.startsWith(key)).length;
      const total=get(key).rows.length;
      return btn('topic',i+key,`${n}<small>${pct(n,total)}</small>`,i===topic&&focus===key,`aria-label="${get(key).name} · ${topics[i]} ${n} 首" style="--a:${n/total*1.5}" ${n?'':'disabled'}`);
    }).join('')).join('')}</div>
    <p class="dh-note">点色块读该签系的代表诗，点左侧题名读所有签系。深浅按列内比例，签诗按该主题权重从高到低列出。</p></div>
    <div><h4>${topics[topic]} · ${rows.length} 首</h4><p>${t.words.join('　')}</p>
    ${reader(rows,focus?get(focus).name:'五本合读',t.words)}
    <p class="dh-note">高亮显示主题权重最高的十个字词。题名由人根据关键词和代表诗拟定。</p></div></div>
    ${gephi('assets/gephi/theme-cluster.svg','签与主题网络全图：460 支签各连向一个主题，按签系着色','全图 · 签与主题',
      '460 首签诗各连向 NMF 权重最高的一个主题，形成六簇。小点是签，颜色表示签系；红色大点是主题，题名按关键词与代表诗拟定。',
      swatch([['#e6d16a','观音灵签 · 100 首'],['#ffb4d5','关帝灵签 · 100 首'],['#bfd1fb','黄大仙灵签 · 100 首'],['#70e4de','台南六十甲子签 · 60 首'],['#ffb689','浅草寺观音百签 · 100 首'],['#b22c00','主题','待时通变 · 枉费心机 · 功名富贵 · 云开月明 · 家门祸福 · 花木春风']]))}
    <div class="dh-coda"><h4>云何时开，月何时明？</h4><p>按比例看，台南 18 / 60，比浅草寺 21 / 100 更常落在「云开月明」。两地都让人「渐渐」看见转机。只拿观音的 11 / 100 与浅草寺比较，便会错过台南这一支呼应。</p>${btn('storyJump',2,'换一条长江读下去 →')}</div>
    <details><summary>如何提取主题？</summary><p>沿用网络的五本汉诗。只取原诗，按行提取单字和相邻双字，去部分高频虚词等，保留至少 4 首出现的词项。使用平滑 TF-IDF 并逐首 L2 归一，固定随机种子 42，NMF 乘法更新 300 次，主题向量归一后按最高权重归组。为展陈可读性选六组，未验证最优组数。</p>
    <p>每首可能含多个主题。字形归一无法消除多义，五言、七言的篇幅及同套重句都会影响结果。清水寺与浅草寺同源，伏见稻荷为和歌，均不参与拟合。图中分布只描述这批文本。</p></details>`;
}

const stories=[
 ['云与月','云遮住月亮，谁来拨开？',['gy38','wt10','ss2'],['云','月','待','借','乞'],
 '观音签把行动放在云散之后。短短一句「宽心祈待」，既安抚了读者，也替他安排了等待的时间。黄大仙签末句忽然发问，向人借一阵狂风。「我」已经有了想做的事，只少一股外力。浅草寺的「乞」又换了求助对象，把转机托付给冥冥中的护佑。',
 '三首分别判为下签、中平、小吉，却都留下了重新见光的可能。只读等级，会漏掉签诗替求签者保留的行动余地。'],
 ['君与我','一首签诗，向谁说话？',['gd76','wt57','ss4'],['君','听','聽','買'],
 '关帝第 76 签两次说「君」。第一次把人请到面前，第二次把判断交还给他。善恶由君自作，祸福也就有了来由。黄大仙第 57 签没有一句告诫。听到巷口卖花声，买下一枝，脚步便慢了下来。读者得自己从这段节奏里想象「中吉」的滋味。',
 '关帝有 31 首含「君」，黄大仙有 4 首，浅草寺只有 2 首。再细看浅草寺，第 4 番是「君恩」，第 13 番是「東君」。把字频当作直接对读者说话的次数，两处都会算错。'],
 ['渡江','长江一样阔，相逢还是不相逢？',['tn23','tn33','ss57'],['长江','不相逢','得相逢','静'],
 '台南两首起句相同，第 23 签手里已有钓线，担心的仍是鱼水不能相逢。第 33 签把镜头从江上移回「户内」，等到末句，鱼水「不相逢」变成了「得相逢」。同一条江，能替两种相反的期待起头。',
 '浅草寺第 57 番的「吉」也没有抹去水深。直到第三句浪静，第四句才重新整理钓钩。把三首并读，最值得比较的是转折发生在哪里。词句相似可以提示对读，单凭相似还不能断定传播方向。'],
 ['灯与镜','「凶」能持续多久？',['ss7','fs7','fs10'],['凶','暗','闇','月'],
 '浅草寺第 7 番登舟等风，末句却又竖起千万重山。伏见第 7 番也先写迷途，黑暗里出现了想借来的三盏灯。判词「凶後吉」把先后两段写进同一个名字。这里的同号只为并读，两套签没有按号配对的依据。',
 '伏见第 10 番从月缺写到月满，又从月满回到月缺，说月亮正是人的镜子。「吉凶相半」放在这首歌旁边，也可以读成一个循环。用一个分数表示吉凶，就很难留下这层时间感。']
];
function echoes(){
  const len=state.length;
  const matches=data.echoes.filter(e=>e.words[0].length>=len);
  const current=matches.find(e=>e.a+'-'+e.b===state.echo)||matches.find(e=>e.a==='gy38')||matches[0];
  const comment={
    'gy38-ss38':'观音签的「静」后又添「处期」，接下去让人等云散，再行事。浅草寺把「静」留在句末，后半首转到久别在外的人。同样五字开头，一首落在行动的时机，一首落在牵挂。',
    'gy90-ss90':'第一句都让一封信飞上天。第三句还共享「途成好事」，末尾又有「贵人推」。四字门槛能抓住前两处，三字的呼应要靠人读出来。',
    'gd91-ss87':'关帝在句前添了「佛說」，把淘金比作读书用功。浅草寺将它和「鑿石方逢玉」排成一联，末句担忧的是意志不坚。换成清水寺的「淘汰始見金」，这条五字重合就消失了。',
    'gd1-tn36':'关帝用这句祝寿语收束一首大吉签。台南把它放到开头，下一句才问你何须叹苦。整句一致，也可能是两本都借了熟语。',
    'gy32-ss32':'两首都在石头里藏玉，也都等来良匠。把门槛调到五字，这对签便消失了。图里没有命中，未必意味着读者看不出联系。'
  };
  const label=e=>e.a+'-'+e.b;
  const compare=(a,b)=>matches.filter(e=>e.a.startsWith(a)&&e.b.startsWith(b));
  const list=(a,b)=>{
    const pairs=compare(a,b);
    return `<div><b>${get(a).name} × ${get(b).name}　${pairs.length} 对</b><div class="dh-keys">${pairs.map(e=>btn('echo',label(e),read(e.a).n+' / '+read(e.b).n+'　'+e.words.filter(w=>w.length>=len).join('、'),e===current)).join('')}</div></div>`;
  };
  const cn=data.core.slice(0,4);
  return `<div class="dh-line"><h3>一句签诗，走过几本签谱？</h3>${toggle('length',['至少四字','至少五字','至少六字'],len-4)}</div>
  <div class="dh-quick dh-keys">${matches.filter(e=>comment[label(e)]).map(e=>btn('echo',label(e),e.words[0],e===current)).join('')}</div>
  <div class="dh-duo">${[current.a,current.b].map(id=>poem(read(id),current.words.filter(w=>w.length>=len))).join('')}</div>
  <p>${comment[label(current)]||'把高亮的一段放回原诗，看看它在开头点出困境，还是在结尾留下转机。相同的字句可以引向不同的判词。'}</p>
  ${current.a==='gd91'?btn('pair',87,'对照清水寺第 87 番 →'):''}
  <p class="dh-note">逐句比较统一字形后的连续字串，点下方签号并读。每对签只计一次，列出未被更长重合覆盖的字串。清水寺缺一首，两寺间的同号对照另见「版本校勘」。重句可源于套语、共享典故或承袭，仅凭命中无法断定谱系。</p>
  ${retrieval()}
  <h4 class="dh-lists-h">全部重合清单</h4>
  <div class="dh-lists">${['浅草寺对读','清水寺对读','中国各本互读'].map((t,i)=>`<section><h4>${t}</h4>${cn.map((a,j)=>i===2?cn.slice(j+1).map(b=>list(a,b)).join(''):list(a,i?'ky':'ss')).join('')}</section>`).join('')}</div>`;
}

// 方法探索「藏起签号以后」：遮住中文签号，用浅草寺每一番去检索一百首中文观音签。
// 数据由 tools/build_retrieval.py 从「中日观音签互文检索」的结果压缩而来。
const hitNotes={
  86:'第一、二句按原次序对上「花发……阳台」「车……进宝财」，第三句各写各的，末句又都落在「声雷」。连续四字查不到它，检索却把它排进一万对里的前二。',
  90:'第一、三、四句的「一信向天飞」「途成好事」「贵人推」都在同一句位，只有第二句仅剩一个「归」。浅草第 96 番的「宝货满船归」反倒更像中文第 90 签的第二句：中文 90 反查，前两名正是浅草 90 和 96。',
  44:'「盘中黑白子」对「黑白盘中未决时」，词序互换，两首都谈「一着」。中文四句都在棋局里，浅草后两句转去写天龙降雨：同一个比喻，一边展开，一边截断。',
  82:'都从「火发连天」起笔。浅草接新愁旧愆、无船可渡，判凶；中文接「一朵莲」「终不害」，判中签。同一个开头，走向相反的判词。',
  79:'互排第一，分数却只有 0.089，连一个连续双字都不共享。名次第一不等于有渊源，这一对留作反例。',
  80:'浅草「忠正帝王宣」整句出现在中文第 1 签末句，所以检索先找回第 1 签；中文第 80 签也在第二句留下「帝王宣」。只看同号或只看第一名，都会漏掉一半。'
};
function lcsMarks(x,y){
  const m=x.length,n=y.length,L=Array.from({length:m+1},()=>new Array(n+1).fill(0));
  for(let i=m-1;i>=0;i--) for(let j=n-1;j>=0;j--) L[i][j]=x[i]===y[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  const a=new Set(),b=new Set();
  for(let i=0,j=0;i<m&&j<n;){
    if(x[i]===y[j]){a.add(i);b.add(j);i++;j++;}
    else if(L[i+1][j]>=L[i][j+1]) i++; else j++;
  }
  return [L[0][0],a,b];
}
const marked=(line,set,k)=>Array.from(line,(ch,j)=>set.has(j)&&k>=2?`<mark class="${k>=3?'':'rt-faint'}">${esc(ch)}</mark>`:esc(ch)).join('');
function retrieval(){
  const R=data.retrieval;
  if(!R) return '';
  const st=R.stats, lots=R.lots, c=st.controls;
  const tier=d=>d.r===1&&d.top.length===1?1:d.r<=5?2:3;
  const count=t=>lots.filter(d=>tier(d)===t).length;
  const d=lots[state.hit-1], a=read('ss'+d.n), b=read('gy'+d.n);
  const rows=a.t.map((x,i)=>{
    const [k,ma,mb]=lcsMarks(x,b.t[i]);
    return `<tr><th>${'一二三四'[i]}</th><td lang="ja">${marked(a.l[i],ma,k)}</td><td>${marked(b.l[i],mb,k)}</td><td>${k>=2?k:'—'}</td></tr>`;
  }).join('');
  const top=d.top.filter(n=>n!==d.n);
  const bar=(label,v,max,note='',cls='')=>`<div class="rt-bar ${cls}"><span>${label}</span><i style="--w:${Math.max(v/max*100,1.5)}%"></i><b>${note||v}</b></div>`;
  const max=14;
  return `<section class="dh-rt" id="dh-rt">
  <p class="dh-label">方法探索 · 互文检索</p>
  <div class="dh-line"><h3>藏起签号以后，还能找回同号吗？</h3></div>
  <p>上面的对读只认连续四字以上的重合，中日观音百签里只抓到 ${st.longpairs} 对。换一种问法：遮住中文签号，拿浅草寺每一番的五言诗，去一百首七言观音签里按字面相似度排序。如果两套签只是共用一个词库，排第一的候选会随机落在任何一号；如果有文字连同编排位置一起传下来，同号就会被找回。</p>
  <div class="rt-fig">
    <figure class="rt-grid-wrap"><div class="rt-grid" role="group" aria-label="浅草寺一百番，按同号中文签的检索名次着色">${lots.map(x=>`<button type="button" class="rt-c t${tier(x)}" data-dh="hit" data-v="${x.n}" aria-pressed="${x.n===state.hit}" title="第 ${x.n} 番：同号中文签排第 ${x.r}">${x.n}</button>`).join('')}</div>
      <figcaption><span><i class="t1"></i>同号排第一 ${count(1)} 番</span><span><i class="t2"></i>第 2–5 名 ${count(2)} 番</span><span><i class="t3"></i>5 名以外 ${count(3)} 番</span><small>每格一番，点格子逐句对读</small></figcaption></figure>
    <div class="rt-side">
      <h4>同号排第一的番数</h4>
      ${bar('中文观音灵签',st.top1.observed,max,'','rt-main')}
      ${bar('随机打乱签号',st.top1.mean,max,`平均 ${st.top1.mean.toFixed(1)}`,'rt-null')}
      ${bar('关帝灵签',c.gd.top1,max)}
      ${bar('黄大仙灵签',c.wt.top1,max)}
      <p class="dh-note">中文签号整首打乱 ${st.B.toLocaleString('en')} 次，95% 的情况不超过 ${st.top1.q95} 番，没有一次达到 ${st.top1.observed}。关帝、黄大仙同为百首七言，同法只找回 ${c.gd.top1}、${c.wt.top1} 番，与随机无异。</p>
      <p><b>${st.top1.observed} 番不是 100 番。</b>大多数签找不回同号，浅草寺的观音签不是中文观音签的逐号翻译；但有一小批签，文字和位置一起留了下来。</p>
    </div>
  </div>
  <div class="rt-pair">
    <div class="rt-pair-head"><b>浅草寺第 ${d.n} 番 × 观音灵签第 ${d.n} 签</b><span>同号排第 ${d.r}${d.back!==d.r?`，反查排第 ${d.back}`:''} · 相似度 ${d.s}${top.length?` · 检索第一是观音第 ${top.join('、')} 签`:''}</span></div>
    <table class="rt-table"><thead><tr><th>句位</th><th>浅草寺 · ${esc(a.g)}</th><th>观音灵签 · ${esc(b.g)}</th><th>顺序共字</th></tr></thead><tbody>${rows}</tbody></table>
    <p>${hitNotes[d.n]||(d.r===1?'同号在一百个候选里排第一。把标出的字放回原句，看它们是否落在同一句位。':d.r<=5?'同号进了前五，没有排第一。相近的字句也可能来自别的号。':'这一番的同号候选在前五以外。大多数签是这样：两套签在这一号上没有可辨认的文字关系。')}</p>
    <div class="dh-keys">${Object.keys(hitNotes).map(n=>btn('hit',n,`第 ${n} 番`,+n===state.hit)).join('')}</div>
  </div>
  <h4>再拆到句：相同的片段留在相同的位置</h4>
  <p>把四百句对四百句逐一比较，按原次序至少三字对得上（中间可以插字，如「閑愁足是非」与「只恐闲愁惹是非」对上「闲愁是非」）的共 ${st.line_pairs} 组。其中同号的 ${st.position3.observed} 组全在同一句位，来自 ${new Set(R.lines.map(l=>l.pair)).size} 对签。打乱签号时，同号同句位平均只有 ${st.position3.mean.toFixed(1)} 组；门槛提到四字，实测 ${st.position4.observed} 组，随机平均 ${st.position4.mean.toFixed(1)} 组。</p>
  <ol class="rt-method">
    <li><b>统一字形</b>Unicode NFKC 后按本项目的繁简、日本新字体单字表归一，原文不改。</li>
    <li><b>计分</b>单字与句内相邻双字各建一组 TF-IDF 向量，权重为词频 × (1 + ln[(诗数 + 1)/(含该词的诗数 + 1)])，两组余弦相似度等权平均。签号、等级、句位都不进分数。</li>
    <li><b>检索</b>每一番对一百首候选排序，并列不算第一；双向各查一次，记录「互为第一」（${st.mutual} 对）。</li>
    <li><b>置换检验</b>分数矩阵不动，把中文签号整首打乱 ${st.B.toLocaleString('en')} 次（种子 ${st.seed}），数同号独占第一的次数。另按每十号分段打乱，排除「按主题分段编排」造成的近邻：平均 ${st.block.mean.toFixed(1)}，95% 不超过 ${st.block.q95}。</li>
    <li><b>稳健性</b>去掉含四字重合的 ${100-st.omit4.n} 番，仍有 ${st.omit4.observed}/${st.omit4.n}；只用单字 ${st.unigrams} 番，只用双字 ${st.bigrams} 番；以清水寺代浅草 ${c.ky.top1}/${c.ky.n}；以卜易居本代中文底本 ${c.by.top1}/${c.by.n}。清水寺与浅草同源，作阳性对照：${c.jp.top1}/${c.jp.n} 全部找回。</li>
  </ol>
  <p class="dh-note">字面相似测不到同义改写，79、92 两番是弱匹配。项目所收的中文七言本不是宋版，现有配对判断不了是五言扩成七言，还是七言缩成五言。日髙衣紅（2020）据南宋、明版与日本元禄版考察《天竺灵签》的传承（<a href="https://doi.org/10.34524/jsartdesign.1.0_3" target="_blank" rel="noopener">原文</a>），下一步可按这条线索逐字核对 86、90、95、98 与 96。</p>
</section>`;
}

function reading(){
  const [,title,ids,words,a,b]=stories[state.story];
  const f=get('fs').rows;
  return `<div class="dh-line"><h3>${title}</h3>${toggle('story',stories.map(s=>s[0]),state.story)}</div>
    <div class="dh-triptych">${ids.map(id=>poem(read(id),words)).join('')}</div>
    <div class="dh-prose"><p>${a}</p><p>${b}</p></div>
    ${state.story===3?`<div class="dh-fs">${reader(f,'伏见稻荷 · 和歌逐番读')}<p>本地第 1 至 32 番缺第 25 番。所收 31 支中，各原级的数量如下。<br>${[...new Set(f.map(r=>r.g))].map(g=>esc(g)+' '+f.filter(r=>r.g===g).length).join('　')}</p></div>`:''}
    <p class="dh-note">以上为本展的文本解读。高亮沿用统一字形检索，正文保留原字。</p>`;
}

// 「吉凶与人事」：按词表给每首签诗标出对人提出的要求，与等级三档交叉。
// 词表与课程报告中的 Python 版一致；统一字形后逐首匹配，同首同类只计一次。
const lexicon = {
  ACT: '须(?!臾)|宜|莫|勿|休(?!休)|劝|切莫|好将|好把|且|不可|何须|勤|努力|用心|守|谨|慎|忍|耐|立志|坚持',
  COND: '若|但(?!见)|只要|只须|方[能知得可为成显逢遂见是]|始[得知见逢成为可]|才[得能]|自然',
  VIRT: '忠|(?<!真)正(?!是|值|好|当|月)|善|德|诚|孝|仁|义|志|修|积|宽心|放心|存心|心田|心地|心正|方寸|安心',
  TURN: '终|渐|到头|他日|异日|来日|后来|一朝|自有|待|时来|云开|雾散|春来|春回|否极|回头|转'
};
const measures = [
  ['any','任一要求','行动、条件或德行，至少一类','约一半签诗直接对人提出要求',
   d=>`上段 ${d[0]}，中段 ${d[1]}，下段 ${d[2]}。上下两段相差约 6 个百分点，置换检验 p = 0.37，等级与「有没有提出要求」的关联很弱（Cramér's V = 0.06）。差距的 95% 区间从 −7 到 +20 个百分点，样本还不足以断言两段完全相同。能说的是：看不出等级决定一首签诗会不会叫人做事。`],
  ['ACT','祈使','须 · 宜 · 莫 · 守 · 休','下签更常直接下令',
   d=>`上段 ${d[0]}，下段 ${d[2]}。好签多说「宜」，坏签多说「莫」「守」「休」。差距不显著（p = 0.20），但方向一致：坏消息往往附带一条具体的做法。`],
  ['COND','条件','若 · 方 · 始 · 自然','好签更爱附加条件',
   d=>`上段 ${d[0]}，下段 ${d[2]}（p = 0.04）。观音第一签「若得此签非小可，人行忠正帝王宣」把上签写成有前提的许诺：好运要配得上。`],
  ['VIRT','德行','忠 · 正 · 善 · 志 · 修 · 积','上签反而更常谈德行',
   d=>`上段 ${d[0]}，下段只有 ${d[2]}（p = 0.004），是四类里差距最大的一类。好运常被写成积德、修身、守正的回报，下签则少谈德行、多谈等待。`],
  ['TURN','转机','终 · 渐 · 待 · 自有 · 云开','转机不随等级增减',
   d=>`上段 ${d[0]}，中段 ${d[1]}，下段 ${d[2]}（p = 0.86）。下签写「待」「渐」「终」的比例与上签相同：签诗不把未来封死。`]
];
let coded;
function codeRows(){
  if(coded) return coded;
  const rx=Object.fromEntries(Object.entries(lexicon).map(([k,v])=>[k,new RegExp(v,'g')]));
  coded=['gy','gd','wt','ss'].flatMap(key=>get(key).rows.filter(r=>r.t.length).map(r=>{
    const text=r.t.join('｜'), hits={};
    for(const k in rx) hits[k]=[...new Set([...text.matchAll(rx[k])].map(m=>m[0]))];
    hits.any=[...hits.ACT,...hits.COND,...hits.VIRT];
    return {r,band:rules[key].findIndex(b=>b.includes(r.g)),hits};
  }).filter(x=>x.band>=0));
  return coded;
}
function wilson(x,n){
  const z=1.96,p=x/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [p,c-h,c+h];
}
function deeds(){
  const rows=codeRows(), max=.8, x=v=>`${(v/max*100).toFixed(1)}%`;
  const stat=(m,b)=>{const sub=rows.filter(c=>c.band===b), k=sub.filter(c=>c.hits[m].length).length; return [k,sub.length,...wilson(k,sub.length)];};
  const tag=s=>`${s[0]}/${s[1]}（${Math.round(100*s[2])}%）`;
  const lines=measures.map(([m,name,words])=>`<div class="dd-row"><b>${name}<small>${words}</small></b><div class="dd-track">
    ${[0,1,2].map(b=>{const s=stat(m,b);return `<i class="dd-ci" style="left:${x(s[3])};width:${x(s[4]-s[3])};--c:${shades[b]};top:${8+b*18}px"></i>`+
      btn('deed',m+b,groups[b][0],state.dm===m&&state.db===b,`class="dd-dot" style="left:${x(s[2])};--c:${shades[b]};top:${b*18}px" title="${name} · ${groups[b]} ${tag(s)}" aria-label="${name} · ${groups[b]} ${tag(s)}，95% 区间 ${Math.round(100*s[3])}%–${Math.round(100*s[4])}%"`);}).join('')}
    </div></div>`).join('');
  const [m,name,,head,say]=measures.find(v=>v[0]===state.dm);
  const pick=rows.filter(c=>c.band===state.db&&c.hits[m].length).map(c=>c.r);
  const hitOf=new Map(rows.map(c=>[c.r.id,c.hits[m]]));
  return `<div class="dh-line"><h3>上签和下签，都在叫人做什么？</h3><span class="dh-note">400 首有等级的签诗 · 词表编码</span></div>
    <div class="dh-split"><div>
    <p class="dh-note">观音、关帝、黄大仙、浅草寺四本，按本展的三档合并等级。圆点是含有该类字词的签诗比例，横线是 95% 置信区间（Wilson）。点圆点读对应的签。</p>
    <div class="dd-legend">${[0,1,2].map(b=>`<span><i style="--c:${shades[b]}"></i>${groups[b]}</span>`).join('')}</div>
    <div class="dd-chart"><div class="dd-row dd-axis"><b></b><div class="dd-track">${[0,.2,.4,.6].map(v=>`<span style="left:${x(v)}">${v*100}%</span>`).join('')}</div></div>${lines}</div>
    <table class="dd-table"><caption>数据表</caption><tr><th></th>${groups.slice(0,3).map(g=>`<th>${g}</th>`).join('')}</tr>
    ${measures.map(([mm,nn])=>`<tr><th>${nn}</th>${[0,1,2].map(b=>`<td>${tag(stat(mm,b))}</td>`).join('')}</tr>`).join('')}</table>
    </div><div>
    <h4>${head}</h4><p>${say([0,1,2].map(b=>tag(stat(m,b))))}</p>
    ${reader(pick,`${name} · ${groups[state.db]} · ${pick.length} 首`,r=>hitOf.get(r.id)||[]).replace('dh-reader','dh-reader dd-reader')}
    </div></div>
    <div class="dh-coda"><h4>分数之外的那一天</h4>
    <p>网站把中式签与日本签的等级各折成 0–100 再平均。以默认的观音签配浅草寺，一万种组合里有 24.6% 落在 30 分以下（弹出「今天要加油哦」），13.8% 在 80 分以上（换关帝签为 25.4% 与 15.5%，换黄大仙签为 32.0% 与 3.4%）。30 分以下的组合中，84% 至少有一张签写着行动、条件、德行或转机；全部组合是 88%。</p>
    <p>低分的一天得到的解语指引，和平均水平相差不大。分数是随机的，随机的哈希数并不必然决定你的一天；签纸上要人去做、去等、去守的事，并不随分数减少。这也是为什么我们设计 30 分和 80 分为阈值的两个彩蛋：它们标记的是运气，不是这一天值不值得努力。</p>
    <div class="dh-keys">${btn('deed','COND0','读「若得此签」的上签 →')}${btn('deed','TURN2','读写着转机的下签 →')}</div></div>
    <details><summary>编码方式</summary>
    <p>以一首签诗为单位，在统一字形后的诗句中匹配词表，同首同类只计一次。清水寺与浅草寺同源，不重复计；台南六十甲子签没有等级，伏见稻荷为和歌，都不进入统计。三档是本展的划分，观音、关帝、黄大仙、浅草寺的原级见「判词分布」。差异用置换检验（一万次，打乱等级标签）。弹窗比例由 draw-pools.json 中 100 × 100 种组合逐一计算，假设每支签被抽中的机会相同。</p>
    <p>词表只看字面。它会漏掉隐含的要求，比如关帝第 66 签「耕耘只可在乡邦」、观音第 78 签「为有身中百艺强」；也会误判，比如「持」在「仗佛持」里不是让人坚持（已从词表删去）。「天」「运」「贵人」多半写景或指外力，没有计入要求。下一步是对随机抽出的签诗做人工双人编码，用 Cohen's κ 检验词表，再决定数字能否放大。四本合计时各本分布不同，黄大仙上段只有 13 首。所有比例只描述这批文本。</p>
    ${Object.entries(lexicon).map(([k,v])=>`<p class="dh-note">${{ACT:'祈使',COND:'条件',VIRT:'德行',TURN:'转机'}[k]}　${esc(v.replace(/\(\?<?!.*?\)/g,'').replace(/\[([^\]]+)\]/g,'[$1]').split('|').join('、'))}</p>`).join('')}
    </details>`;
}
function paint(){
  const archive=document.querySelector('#dh-archive');
  archive.hidden=state.page!==5;
  box().hidden=state.page===5;
  document.querySelectorAll('#dh-nav button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.v===state.page)));
  if(data && !box().hidden) box().innerHTML=[grades,network,model,echoes,reading,null,deeds][state.page]();
}
function changePage(i){
  state.page=i;
  state.pos=0;
  state.focus='';
  paint();
  shell().scrollTop=0;
}
function bind(selectPair){
  const host=shell();
  document.addEventListener('dh-goto',e=>queueMicrotask(()=>changePage(e.detail)));
  host.querySelector('#dh-nav').innerHTML=ORDER.map((p,k)=>btn('page',p,`<small>0${k+1}</small>${names[p]}`)).join('');
  host.addEventListener('click',e=>{
    const b=e.target.closest('[data-dh]');
    if(!b) return;
    const {dh,v}=b.dataset;
    if(dh==='page') return changePage(+v);
    if(dh==='pair'){changePage(5);selectPair(+v);return;}
    if(dh==='storyJump'){state.story=+v;changePage(4);return;}
    if(dh==='next'||dh==='prev') state.pos+=dh==='next'?1:-1;
    else {
      state.pos=0;
      if(dh==='mode'){state.mode=+v;state.grade=state.mode===2?1:state.mode===1?0:2;}
      if(dh==='grade'){state.set=v.slice(0,2);state.grade=+v.slice(2);}
      if(dh==='focus') state.focus=state.focus===v?'':v;
      if(dh==='topic'){state.topic=+v[0];state.focus=v.slice(1);}
      if(dh==='story') state.story=+v;
      if(dh==='deed'){state.dm=v.slice(0,-1);state.db=+v.slice(-1);}
      if(dh==='length') state.length=+v+4;
      if(dh==='echo') state.echo=v;
      if(dh==='hit') state.hit=+v;
      if(dh==='word'){state.word=v;state.near='';state.focus='';}
      if(dh==='neighbor'){state.near=v===state.near?'':v;state.focus='';}
    }
    if (dh==='hit') {
      paint();
      box().querySelector('.rt-pair')?.scrollIntoView({block:'nearest',inline:'nearest'});
      return;
    }
    if (dh==='echo'||dh==='length') {
      paint();
      box().querySelector('.dh-duo').scrollIntoView({block:'nearest',inline:'nearest'});
      return;
    }
    const buttonIndex=[...box().querySelectorAll('[data-dh="'+dh+'"]')].indexOf(b);
    paint();
    box().querySelectorAll('[data-dh="'+dh+'"]')[buttonIndex]?.focus({preventScroll:true});
    if(matchMedia('(max-width: 760px)').matches && ['topic','grade','neighbor','word','focus','deed'].includes(dh))
      box().querySelector('.dh-reader')?.scrollIntoView({block:'nearest',inline:'nearest'});
  });
  host.addEventListener('change',e=>{
    const {id,value}=e.target;
    if(id==='dh-pos') state.pos=+value;
    else if(id==='dh-word'||id==='dh-near'){
      state.focus='';state.pos=0;
      if(id==='dh-word'){state.word=value;state.near='';}
      else state.near=value;
    } else return;
    paint();
    document.getElementById(id)?.focus({preventScroll:true});
  });
}

export async function culture(getJSON,selectPair,archive=false){
  if(!shell().dataset.ready){
    bind(selectPair);
    shell().dataset.ready='true';
  }
  changePage(archive?5:0);
  if(data) return;
  try {
    pending ||= Promise.all([getJSON('data/culture.json'),getJSON('data/retrieval.json').catch(()=>null)]).then(([c,r])=>({...c,retrieval:r}));
    data=await pending;
    paint();
  } catch(e) {
    pending=null;
    box().textContent='文化语料载入失败，请重新打开探索。'+e.message;
  }
}

