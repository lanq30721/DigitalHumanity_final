// Draw artwork is preloaded only for the ritual. All timings start after decoding.
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const cache = new Map();
const pigments = {cn:'gold',jp:'blue',tarot:'twins'};
const duration = 10700; // 9.2 s scene + 1.5 s of settled, fully visible faces.
function art(name) {
  if (!cache.has(name)) {
    const img = new Image();
    img.alt = '';
    img.onerror = () => cache.delete(name);
    img.src = new URL('../assets/oracle/'+name+'.webp?v=4',import.meta.url);
    cache.set(name,img);
  }
  return cache.get(name);
}
export function prepareOracle(){
  if (!quiet.matches) ['astral','water','polaris','crest',...Object.values(pigments)].forEach(art);
}

// Reflect only what has crossed the waterline. The flipped wrapper shares the
// original's rise, so a reversed tarot scan keeps its actual orientation.
export function reflectFace(water) {
  if (water.querySelector('.water-reflection') || quiet.matches) return;
  const mirror = water.querySelector('.water-window').cloneNode(true);
  mirror.classList.add('water-reflection');
  mirror.setAttribute('aria-hidden','true');
  mirror.querySelectorAll('img').forEach(img=>{img.alt='';});
  mirror.querySelectorAll('p,b,strong').forEach(el=>el.remove());
  water.append(mirror);
  for(const side of ['back','front']) {
    const wave = art('crest').cloneNode();
    wave.className = 'water-ripple ripple-'+side;
    wave.setAttribute('aria-hidden','true');
    water.append(wave);
  }
}

// Keep the star, its wake and its reflection on the same path. Distances
// use CSS units of card spacing and sky height so a resize keeps them aligned.
const flights = {
  cn:    {side:-1, loft:.69, delay:1950, duration:1950},
  jp:    {side: 0, loft:1,   delay:2050, duration:2050},
  tarot: {side: 1, loft:.75, delay:2200, duration:2100}
};
function lightPath({side,loft}) {
  const steps=32;
  return Array.from({length:steps+1},(_,i)=>{
    const t=i/steps, arc=4*t*(1-t);
    const bend=.29+.14*Math.cos(2*Math.PI*(t-.35));
    const x=side ? side*(t+arc*bend) : .16*Math.sin(2*Math.PI*t);
    return {t,arc,x,y:-arc*loft*(1+.18*(1-arc))};
  });
}

// Measure distance along the flight so the visible thread shortens when
// the light slows, even where its path doubles back.
function animateWake(trace,points,timing) {
  trace.setAttribute('d',points.map(({x,y},i)=>(i?'L':'M')+(100*x)+' '+(100*y)).join(''));
  const lengths=[0];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i];
    lengths.push(lengths[i-1]+Math.hypot(a.x-b.x,a.y-b.y));
  }
  const progress=lengths.map(n=>n*100/lengths[lengths.length-1]);
  trace.animate(progress.map((p,i)=>{
    const prev=progress[Math.max(0,i-8)];
    return {strokeDasharray:(p-prev)+' 120',strokeDashoffset:-prev+'px',opacity:points[i].arc*.71};
  }),timing);
}

function flyLights(stage,reverse) {
  if (!stage.animate) return;
  for(const flight of stage.querySelectorAll('.oracle-flight')) {
    const sys=flight.dataset.sys;
    const {delay,duration}=flights[sys];
    const points=lightPath(flights[sys]);
    const timing={delay,duration,fill:'both'};
    const dx=x=>'calc(var(--spread)*'+x.toFixed(4)+')';
    function follow(el,lag,index=0) {
      const frames=points.map(({t,arc,x,y})=>{
        if(index){
          x+=.055*Math.sin(4*t+index*2)*arc;
          y+=.033*Math.cos(3*t+index)*arc;
        }
        const size=index ? .6+.4*Math.cos(14*t+index) : .32+.68*arc;
        return {
          transform:'translate('+dx(x)+',calc(var(--loft)*'+y.toFixed(4)+')) scale('+size.toFixed(3)+')',
          opacity:index ? .9*arc : Math.min(1,t*7,(1-t)*25)
        };
      });
      el.animate(frames,{delay:delay+lag,duration:duration-lag*.26,fill:'both'});
    }
    animateWake(flight.querySelector('path'),points,timing);
    const tilt=sys==='jp'||(sys==='tarot'&&reverse)?-1:1;
    const veil=flight.querySelector('.oracle-mist');
    follow(veil,106);
    veil.querySelector('.oracle-plume').animate([
      {transform:'rotate('+tilt*-42+'deg) scale(.52,1.46)',opacity:0},
      {transform:'rotate('+tilt*7+'deg) scale(1.12,.94)',opacity:.59},
      {transform:'rotate('+tilt*47+'deg) scale(.65,1.52)',opacity:0}
    ],timing);
    const head=flight.querySelector('.oracle-light');
    follow(head,0);
    head.querySelector('.oracle-heart').animate([
      {transform:'scale(.73) rotate('+tilt*-30+'deg)'},
      {transform:'scale(1) rotate('+tilt*-9+'deg)',offset:.30},
      {transform:'scale(1.12) rotate(0deg)',offset:.48},
      {transform:'scale(.92) rotate('+tilt*17+'deg)',offset:.76},
      {transform:'scale(.84) rotate('+tilt*28+'deg)'}
    ],timing);
    flight.querySelectorAll('.oracle-bead').forEach((star,i)=>follow(star,70+i*94,i+1));

    // Water catches the star at impact and releases it into the rising paper.
    const contact=duration/(duration+530);
    const reflection=points.map(({x,t,arc})=>({
      offset:t*contact,opacity:Math.min(1,t*6)*(.98-.64*arc),
      transform:'translateX('+dx(x)+') scale('+(1-.42*arc)+',.14)'
    }));
    const landing=dx(flights[sys].side);
    reflection.push({opacity:0,transform:'translateX('+landing+') scale(1.36,.24)'});
    flight.querySelector('.oracle-glint').animate(reflection,{...timing,duration:duration+530});
  }
}

function compose(stage,rites) {
  function layer(parent, cls, name) {
    const el = name ? art(name).cloneNode() : document.createElement('div');
    el.className = cls;
    parent.append(el);
    return el;
  }
  const far = layer(stage,'oracle-far');
  layer(far,'oracle-sky','astral');
  const field = layer(stage,'oracle-field');
  layer(field,'oracle-water','water');
  const fall = layer(field,'oracle-fall');
  // Successive points trace the same arc and converge at the central ripple.
  for(let i=9;i>=0;i--) {
    const star=layer(fall,'oracle-meteor','polaris');
    star.style.setProperty('--step',i);
  }
  layer(field,'oracle-impact','crest');
  const near = layer(stage,'oracle-near');
  for(let i=0;i<18;i++){
    const star=layer(near,'oracle-drop','polaris');
    star.style.setProperty('--drift',((i*47)%101-50)+'vmin');
    star.style.setProperty('--height',(10+i*17%42)+'vmin');
    star.style.animationDelay=(1.9+i%6*.046)+'s';
    star.style.width=(6+i%5*4)+'px';
  }

  for (const rite of rites) {
    const sys = rite.dataset.sys;
    // Keep the site's system colours and tarot direction independent of grade.
    const ray = layer(field,'oracle-ray ray-'+sys);
    const flight = layer(field,'oracle-flight');
    flight.dataset.sys=sys;
    flight.innerHTML='<svg viewBox="-120 -100 240 100" preserveAspectRatio="none"><path pathLength="100" fill="none"/></svg>';
    layer(layer(flight,'oracle-mist'),'oracle-plume',pigments[sys]);
    layer(layer(flight,'oracle-light'),'oracle-heart',pigments[sys]);
    layer(flight,'oracle-glint',pigments[sys]);
    for(const size of [12,5,15,6,9]){
      const bead=layer(flight,'oracle-bead','polaris');
      bead.style.width=size+'px';
    }
    const water = layer(ray,'water-card oracle-card');
    const face = rite.querySelector('.reveal-card .paper,.reveal-front img').cloneNode(true);
    layer(water,'water-window').append(face);
    reflectFace(water);
  }
}

function track(dialog,stage){
  const planes = ['far','field','near'].map(key=>stage.querySelector('.oracle-'+key));
  function move(event){
    const x = event.clientX/dialog.clientWidth-.5;
    const y = event.clientY/dialog.clientHeight-.5;
    planes.forEach((el,i)=>{
      const depth = [-14,6,24][i];
      el.style.transform = 'translate3d('+x*depth+'px,'+y*depth+'px,0)';
    });
  }
  dialog.addEventListener('pointermove',move);
  return ()=>dialog.removeEventListener('pointermove',move);
}

export async function showOracle(isCurrent,rites,reverse) {
  const dialog = document.querySelector('#star-passage');
  if(quiet.matches || !dialog.showModal || !isCurrent()) return;
  const stage = dialog.querySelector('.oracle-stage');
  const skip = dialog.querySelector('button');
  let finish,timeout,loading,untrack;
  const ended = new Promise(resolve=>{finish=resolve;});
  const cancel = e=>{e.preventDefault();finish();};
  const leave = ()=>{if(!isCurrent()) finish();};
  try {
    compose(stage,rites);
    stage.style.setProperty('--duration',duration+'ms');
    dialog.showModal();
    skip.onclick=dialog.oncancel=cancel;
    window.addEventListener('hashchange',leave);
    quiet.addEventListener('change',finish);
    const ready = Promise.all([...stage.querySelectorAll('img')].map(img=>img.decode()));
    const deadline = new Promise(resolve=>{loading=setTimeout(resolve,2200);});
    const decoded = await Promise.race([ready,ended,deadline]);
    if(!decoded || !isCurrent()) return;
    const scan = stage.querySelector('.ray-tarot .oracle-card img');
    stage.style.setProperty('--ratio', String(scan.naturalWidth / scan.naturalHeight));
    untrack = track(dialog,stage);
    stage.classList.add('running');
    flyLights(stage,reverse);
    timeout=setTimeout(finish,duration);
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
