// Only the draw screen loads the painted scene. One orientation per visit.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const portrait = matchMedia('(max-aspect-ratio: 4/5)');
const assets = new Map();
function asset(name) {
  if (!assets.has(name)) {
    const image = new Image();
    image.alt = '';
    image.src = new URL('../assets/moon/'+name+'.webp',import.meta.url);
    assets.set(name,image);
    image.onerror = () => assets.delete(name);
  }
  return assets.get(name);
}
const lake = () => portrait.matches ? 'night-tall' : 'night';
export function prepareMoon(){
  if (!quiet.matches) [lake(),'dial','moon','peony','sakura','petal','blossom','star'].forEach(asset);
}

function compose(stage,rites) {
  function layer(name, cls, parent=stage) {
    const node = name ? asset(name).cloneNode() : document.createElement('div');
    node.className = cls;
    parent.append(node);
    return node;
  }
  layer(lake(),'lake');
  const sky=layer(null,'moon-sky');
  layer('moon','full-moon',sky);
  layer('dial','gold-dial',sky);
  layer('peony','moon-lamp left-lamp');
  layer('sakura','moon-lamp right-lamp');
  // Three depths of wind. The sprites are taken from the same painted sheet.
  for(let i=0;i<24;i++){
    const spark=i%3===0;
    const node=layer(spark?'star':i%7===0?'blossom':'petal',spark?'firefly':'falling');
    node.style.left=(i*37%98)+'%';
    node.style.top=(i*23%93)+'%';
    node.style.width=(spark?11+i%8:9+(i*13%19))+'px';
    node.style.animationDelay=-(i*.73)+'s';
    node.style.animationDuration=(spark?1.2+i%4*.42:3.8+i%5*.61)+'s';
  }
  const fan=layer(null,'moon-fan');
  for (const el of rites){
    const face=el.querySelector('.reveal-card .paper,.reveal-front img');
    const card=layer(null,'leaf leaf-'+el.dataset.sys,fan);
    card.append(face.cloneNode(true));
  }
}

export async function showMoon(isCurrent, rites) {
  const dialog=document.querySelector('#star-passage');
  if(quiet.matches || !dialog.showModal || !isCurrent()) return;
  const stage=dialog.querySelector('.moon-stage');
  const skip=dialog.querySelector('button');
  let finish,timeout,loading;
  const ended=new Promise(resolve=>{finish=resolve;});
  const cancel=e=>{e.preventDefault();finish();};
  const leave=()=>{if(!isCurrent()) finish();};
  try {
    compose(stage,rites);
    dialog.showModal();
    skip.onclick=dialog.oncancel=cancel;
    window.addEventListener('hashchange',leave);
    quiet.addEventListener('change',finish);
    const ready=Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
    await Promise.race([ready,ended,new Promise(resolve=>{loading=setTimeout(resolve,1000);})]);
    if(!stage.querySelector('.lake').naturalWidth || !isCurrent()) return;
    stage.classList.add('running');
    timeout=setTimeout(finish,4600);
    await ended;
  } finally {
    clearTimeout(timeout);
    clearTimeout(loading);
    quiet.removeEventListener('change',finish);
    window.removeEventListener('hashchange',leave);
    skip.onclick=dialog.oncancel=null;
    if(dialog.open) dialog.close();
    stage.classList.remove('running');
    stage.replaceChildren();
  }
}
