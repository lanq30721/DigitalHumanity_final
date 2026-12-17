// Original layered illustrations. Only the selected effects enter the scene.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const cache = new Map();
function art(name) {
  if (!cache.has(name)) {
    const img = new Image();
    img.alt = '';
    img.onerror = () => cache.delete(name);
    // v=2：背景、光团和纱降了饱和度，换了新的手；带版本号免得浏览器拿旧图
    img.src = new URL('../assets/oracle/'+name+'.webp?v=2',import.meta.url);
    cache.set(name,img);
  }
  return cache.get(name);
}
const lights = ['gold','blue'];
export function prepareOracle(){
  if (!quiet.matches) ['opal','gesture','polaris','silk-gold','silk-blue','coral','aqua','tide','spark','twins',...lights].forEach(art);
}

// 水面下的签面与倒影：复制真实牌面，倒影跟着正逆位一起翻
export function reflectFace(water) {
  if (water.querySelector('.water-reflection')) return;
  const source = water.querySelector('.water-window');
  for (const kind of ['water-depth','water-reflection']) {
    const copy = source.cloneNode(true);
    copy.classList.add(kind);
    copy.setAttribute('aria-hidden','true');
    copy.querySelectorAll('img').forEach(img => { img.alt = ''; });
    water.append(copy);
  }
  const crest = document.createElement('span');
  crest.className = 'water-crest';
  crest.setAttribute('aria-hidden','true');
  water.append(crest);
}

function compose(stage,rites,bands,reverse) {
  function layer(parent, cls, name) {
    const el = name ? art(name).cloneNode() : document.createElement('div');
    el.className = cls;
    parent.append(el);
    return el;
  }
  const far = layer(stage,'oracle-far');
  const horizon = layer(far,'oracle-horizon');
  layer(horizon,'oracle-river','opal');
  layer(horizon,'oracle-dusk');
  // 纱只用金、蓝两色，跟签光一致：中国签金纱，日本签蓝纱，塔罗蓝纱
  const tones = [...rites].map(r => r.dataset.sys==='cn' ? 'silk-gold' : 'silk-blue');
  layer(far,'oracle-current',tones[0] || 'silk-gold');
  const field = layer(stage,'oracle-field');
  // The star and fingers move as one from the catch until the release.
  const catchPoint = layer(field,'oracle-catch');
  const arm = layer(catchPoint,'oracle-arm');
  layer(arm,'oracle-sleeve','gesture');
  layer(arm,'oracle-wrist','gesture');
  layer(catchPoint,'oracle-touch','polaris');
  const shower = layer(field,'oracle-shower');
  for (let i=0;i<15;i++){
    const star = layer(shower,'oracle-comet',['coral','polaris','aqua','polaris'][i%4]);
    star.style.setProperty('--bearing',(i*137)+'deg');
    star.style.setProperty('--reach',(46+i*7%39)+'vmin');
    star.style.width = (3+i%6)+'vmin';
    star.style.animationDelay = (1.23+i%6*.055)+'s';
  }

  for (const rite of rites) {
    const sys = rite.dataset.sys;
    // 光团按签系固定：中国灵签金色，日本御神签蓝色，塔罗双子
    const name = {cn:'gold', jp:'blue'}[sys] || 'twins';
    const ray = layer(field,'oracle-ray ray-'+sys+' light-'+name);
    ray.style.setProperty('--spin', sys==='jp' || (sys==='tarot' && reverse) ? '-1' : '1');
    // Let the outer filaments lag behind the bright core.
    layer(ray,'oracle-echo',name);
    layer(ray,'oracle-wisp',name);
    if(sys!=='tarot'){ const silk = sys==='cn' ? 'silk-gold' : 'silk-blue'; layer(ray,'oracle-mist mist-l',silk); layer(ray,'oracle-mist mist-r',silk); }
    for(let i=0;i<6;i++){
      const fleck = layer(ray,'oracle-fleck',i%2 ? 'spark' : 'polaris');
      fleck.style.setProperty('--bearing',(i*137)+'deg');
      fleck.style.animationDelay = (2.27+i*.096)+'s';
      fleck.style.width = (12+i%4*6)+'px';
    }
    const card = layer(ray,'oracle-card');
    const face = rite.querySelector('.reveal-card .paper,.reveal-front img').cloneNode(true);
    if(sys==='tarot'){
      const water = layer(card,'water-card');
      layer(water,'water-window').append(face);
      reflectFace(water);
    } else card.append(face);
  }

  const near = layer(stage,'oracle-near');
  layer(near,'oracle-surge',tones[tones.length-1] || 'silk-blue');
  for(let i=0;i<21;i++){
    const front = i%4===0;
    const node = layer(front ? near : far,'oracle-spark',front ? ['aqua','coral','polaris'][i%3] : 'spark');
    node.style.left = (i*37%108-4)+'%';
    node.style.top = (i*53%97)+'%';
    node.style.width = (front ? 23+i%33 : 6+i%13)+'px';
    node.style.animationDelay = -(i*.73)+'s';
    node.style.animationDuration = (front ? 2.1 : 4.3) + (i%4)*.37+'s';
  }
}

// The hand and lights share a plane so the point of contact stays aligned.
function track(dialog,stage){
  const planes = ['far','field','near'].map(key=>stage.querySelector('.oracle-'+key));
  function move(event){
    const x = event.clientX/dialog.clientWidth-.5;
    const y = event.clientY/dialog.clientHeight-.5;
    planes.forEach((el,i)=>{
      const depth = [-20,12,52][i];
      el.style.transform = 'translate3d('+x*depth+'px,'+y*depth+'px,0)';
    });
  }
  dialog.addEventListener('pointermove',move);
  return ()=>dialog.removeEventListener('pointermove',move);
}

export async function showOracle(isCurrent,rites,bands,reverse) {
  const dialog = document.querySelector('#star-passage');
  if(quiet.matches || !dialog.showModal || !isCurrent()) return;
  const stage = dialog.querySelector('.oracle-stage');
  const skip = dialog.querySelector('button');
  let finish,timeout,loading,untrack;
  const ended = new Promise(resolve=>{finish=resolve;});
  const cancel = e=>{e.preventDefault();finish();};
  const leave = ()=>{if(!isCurrent()) finish();};
  try {
    compose(stage,rites,bands,reverse);
    dialog.showModal();
    skip.onclick=dialog.oncancel=cancel;
    window.addEventListener('hashchange',leave);
    quiet.addEventListener('change',finish);
    const ready = Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
    const deadline = new Promise(resolve=>{loading=setTimeout(resolve,1200);});
    const decoded = await Promise.race([ready,ended,deadline]);
    if(!decoded || !isCurrent()) return;
    const scan = stage.querySelector('.ray-tarot .oracle-card img');
    stage.style.setProperty('--ratio', String(scan.naturalWidth / scan.naturalHeight));
    untrack = track(dialog,stage);
    stage.classList.add('running');
    timeout=setTimeout(finish,9200);
    await ended;
  } finally {
    clearTimeout(timeout);
    clearTimeout(loading);
    untrack?.();
    quiet.removeEventListener('change',finish);
    window.removeEventListener('hashchange',leave);
    skip.onclick=dialog.oncancel=null;
    if(dialog.open) dialog.close();
    stage.classList.remove('running');
    stage.replaceChildren();
  }
}
