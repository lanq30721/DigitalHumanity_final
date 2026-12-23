const luckyName = /段老师|段思宇|段|思宇/u;
export const isGardenName = name => luckyName.test(name || '');

export function gardenPools(pools) {
  const cn = Object.values(pools.cn.sets).flatMap(set => set.records)
    .filter(rec => /(?:^|\s)上上签?$/u.test(rec.grade?.trim()));
  const jp = pools.jp.records.filter(rec => rec.rank?.trim() === '大吉');
  return cn.length && jp.length ? {cn, jp} : null;
}

const portraits = [
  [3,1080,1495,'M153 870 Q96 815 92 717 Q76 604 124 455 L147 350 Q164 280 236 303 L370 362 Q458 340 470 454 L627 470 Q727 369 810 328 Q901 287 916 390 Q928 469 956 587 Q990 709 964 784 Q994 857 962 897 L747 897 L156 875Z',-15,-23,120],
  [2,1200,1600,'M90 990 Q120 841 137 778 Q78 610 68 421 Q32 258 81 220 Q135 194 250 245 Q364 110 471 59 Q512 44 528 231 L588 294 Q737 16 825 12 Q890 25 916 201 Q1003 417 1000 521 Q1083 663 1014 719 L1047 747 Q1078 826 1046 897 L1190 1100 L1140 1490 L65 1490Z',12,5,82],
  [1,1001,1001,'M288 993 Q166 919 238 732 Q209 675 189 588 Q161 518 217 505 L252 510 Q211 435 268 235 Q273 184 290 65 Q309 5 413 50 L519 179 L593 176 Q807 1 895 8 Q941 19 934 154 Q1012 342 935 493 L900 522 Q884 588 812 614 Q846 797 777 966Z',0,4,94]
];
function paintGarden(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.scale(2,2);
  function flower(x,y,size,color,tilt) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(tilt);
    ctx.scale(size,size);
    for (let i=0;i<5;i++) {
      ctx.rotate(Math.PI*2/5);
      ctx.beginPath();
      ctx.ellipse(0,-.53,.37,.58,0,0,Math.PI*2);
      ctx.fillStyle=color;
      ctx.fill();
      ctx.strokeStyle='#ffffff9c';
      ctx.lineWidth=.04;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0,0,.27,0,Math.PI*2);
    ctx.fillStyle='#f5c765';
    ctx.fill();
    ctx.restore();
  }
  for(const flip of [false,true]) {
    ctx.save();
    if(flip){ctx.translate(480,0);ctx.scale(-1,1);}
    for(let i=0;i<15;i++) {
      const x=4+i*9.5, y=147+(i*47%88)+i*3;
      ctx.strokeStyle='#759e91';
      ctx.lineWidth=1.8;
      ctx.beginPath();
      ctx.moveTo(x+7,293);
      ctx.quadraticCurveTo(x-26,y+53,x,y);
      ctx.stroke();
      for(let j=0;j<3;j++){
        ctx.beginPath();
        ctx.ellipse(x-5+(j%2?7:-7),y+23+j*16,5,14,j%2?.7:-.8,0,Math.PI*2);
        ctx.fillStyle=['#76afa4','#9bceb6','#659795'][j];
        ctx.fill();
      }
      flower(x,y,8+i%4*2.5,['#fffaf0','#f8aec8','#9cace9','#fff5dd'][i%4],i);
    }
    ctx.restore();
  }
  ctx.fillStyle='#fffaf1';
  ctx.beginPath();
  ctx.moveTo(0,248);
  ctx.bezierCurveTo(84,219,133,269,240,268);
  ctx.bezierCurveTo(347,269,396,219,480,248);
  ctx.lineTo(480,312);ctx.lineTo(0,312);ctx.fill();
  for(const [x,y,r,c] of [[35,236,21,'#f4abc2'],[64,249,12,'#fffefd'],[85,234,16,'#91a8e0'],[113,251,9,'#ffd3db'],[447,231,19,'#8fa7df'],[411,241,22,'#fff9e7'],[381,246,13,'#f6aabe'],[360,257,9,'#fffaf1']]) flower(x,y,r,c,x);
}
export function showGarden(results, book) {
  let dialog = document.querySelector('#garden');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id='garden';
    dialog.setAttribute('aria-label','今日双签');
    document.body.append(dialog);
  }
  const {cn,jp} = results;
  dialog.innerHTML = `<section class="garden-letter">
    <div class="garden-sky">
      <div class="garden-halo"></div>
      <span class="garden-stars" aria-hidden="true">✧　✦</span>
      <span class="garden-stars right" aria-hidden="true">✦　✧</span>
      <div class="garden-portrait"></div>
      <canvas width="960" height="624" aria-hidden="true"></canvas>
      <button class="garden-prev" aria-label="上一张">‹</button>
      <button class="garden-next" aria-label="下一张">›</button>
    </div>
    <div class="garden-note">
      <div class="garden-dots" role="group" aria-label="选择照片"></div>
      <div class="garden-pair">
        <div><strong>上上</strong><small></small></div>
        <span aria-hidden="true">✧</span>
        <div><strong>大吉</strong><small></small></div>
      </div>
      <p class="garden-blessing"></p>
      <button class="garden-open">展开签文 <span>→</span></button>
    </div>
  </section>`;
  const find = selector => dialog.querySelector(selector);
  find('.garden-pair small').textContent = book + ' · 第' + cn.rec.number + '签';
  find('.garden-pair div:last-child small').textContent = '浅草寺 · 第' + jp.rec.number + '番';
  paintGarden(find('canvas'));
  const dots = find('.garden-dots');
  let current=0;
  function select(index) {
    current=(index+portraits.length)%portraits.length;
    const [id,width,height,path,left,top,size]=portraits[current];
    const image = new URL('../assets/garden/'+id+'.webp',import.meta.url);
    find('.garden-portrait').innerHTML = `<svg viewBox="0 0 ${width} ${height}" style="width:${size}%;left:${left}%;top:${top}%" role="img" aria-label="玲娜贝儿，照片 ${current+1}">
      <defs><clipPath id="garden-cut"><path d="${path}"/></clipPath></defs>
      <image href="${image}" width="${width}" height="${height}" clip-path="url(#garden-cut)"/>
    </svg>`;
    find('.garden-blessing').textContent = ['探头一看，今天有两份好运。','愿你等的消息，和花一起到来。','接好啦，送你一颗小小的心。'][current];
    [...dots.children].forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===current)));
  }
  portraits.forEach((_,i)=>{
    const dot = document.createElement('button');
    dot.setAttribute('aria-label','第'+(i+1)+'张');
    dot.onclick=()=>select(i);
    dots.append(dot);
  });
  find('.garden-prev').onclick=()=>select(current-1);
  find('.garden-next').onclick=()=>select(current+1);
  dialog.onkeydown=e=>{
    if(e.key==='ArrowLeft') select(current-1);
    if(e.key==='ArrowRight') select(current+1);
  };
  find('.garden-open').onclick=()=>dialog.close();
  select(0);
  dialog.showModal();
  find('.garden-open').focus({preventScroll:true});
}
