// Full-viewport celestial transition. Only the draw screen loads its two textures.
const skies = [];
const tau = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => (x=clamp(x), x*x*(3-2*x));
export function prepareSky(){
  if (skies.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const file of ['sky-well','cloud-sea']){
    const img = new Image();
    img.src = new URL('../assets/bg/'+file+'.webp',import.meta.url);
    skies.push(img);
  }
}

function glow(c,x,y,r,rgb,power=1){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  for(const [stop,a] of [[0,1],[.08,.86],[.27,.45],[.57,.13],[1,0]])
    g.addColorStop(stop,'rgba('+rgb+','+a*power+')');
  c.fillStyle=g;
  c.fillRect(x-r,y-r,2*r,2*r);
}
function spark(c,x,y,r,stretch=1){
  c.save();
  c.translate(x,y);
  c.scale(r*stretch,r);
  c.beginPath();
  c.moveTo(-1,0);
  for(let k=0;k<4;k++){
    c.bezierCurveTo(-.04,-.015,-.015,-.04,0,-1);
    c.rotate(Math.PI/2);
  }
  if (r>9){
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'#fff');
    g.addColorStop(.25,'#ffffffcb');
    g.addColorStop(1,'#ffffff00');
    c.fillStyle=g;
  } else c.fillStyle='white';
  c.fill();
  c.restore();
}
function comet(c,x,y,size,angle,tail,gold){
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  const hue=gold?'255,166,58':'68,175,255';
  for(const b of [1,.44,.09]){
    const g=c.createLinearGradient(-tail,0,0,0);
    g.addColorStop(0,'rgba('+hue+',0)');
    g.addColorStop(.68,'rgba('+hue+','+(b===1 ? .23 : .62)+')');
    g.addColorStop(1,'#fff');
    c.fillStyle=g;
    c.beginPath();
    c.moveTo(0,0);
    c.lineTo(-tail,-size*b);
    c.lineTo(-tail,size*b);
    c.fill();
  }
  glow(c,0,0,size*1.32,hue);
  glow(c,0,0,size*.46,'223,243,255');
  spark(c,0,0,size*.4,1.6);
  c.restore();
}
function rainbow(c,x,y,r,t){
  c.save();
  c.translate(x,y);
  c.rotate(t*.28);
  const g=c.createRadialGradient(0,0,r*.82,0,0,r*1.03);
  ['#709fff00','#706eff66','#36eeffbb','#fffb96aa','#ff685888','#ff4c6800'].forEach((v,i)=>g.addColorStop(i/5,v));
  c.fillStyle=g;
  for(let k=0;k<2;k++){
    const alpha=c.globalAlpha;
    for(let j=0;j<48;j++){
      const angle=-.88+j*.032;
      c.globalAlpha=alpha*Math.sin(Math.PI*j/48)**2;
      c.beginPath();c.moveTo(0,0);
      c.arc(0,0,r*1.04,angle,angle+.034);
      c.fill();
    }
    c.globalAlpha=alpha;
    c.rotate(Math.PI);
  }
  c.restore();
}

export function crossSky(isCurrent){
  const dialog=document.querySelector('#star-passage');
  const canvas=dialog.querySelector('canvas');
  const c=canvas.getContext('2d',{alpha:false});
  if(!c || !dialog.showModal || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve(true);
  prepareSky();
  const dust=Array.from({length:148},()=>[Math.random(),Math.random(),Math.random()]);
  let frame, start, w,h,unit;
  function fit(){
    w=dialog.clientWidth; h=dialog.clientHeight;
    const density=Math.min(devicePixelRatio,1.7,Math.sqrt(1920000/(w*h)));
    canvas.width=Math.round(w*density);
    canvas.height=Math.round(h*density);
    c.setTransform(density,0,0,density,0,0);
    unit=Math.min(w,h);
  }
  function paint(t){
    const [well,sea]=skies;
    const cx=w*.5, cy=h*.425, extent=Math.hypot(w,h);
    c.fillStyle='#162e67';c.fillRect(0,0,w,h);
    if(t<1.87){
      const dive=ease((t-1.18)/.69);
      const scale=extent*(1.14+.08*t+1.82*dive);
      c.save();
      c.translate(cx,cy);
      c.rotate(-.19*t-.35*dive);
      if(well.naturalWidth) c.drawImage(well,-scale/2,-scale/2,scale,scale);
      c.globalCompositeOperation='lighter';
      for(const [a,b,d] of dust){
        const angle=a*tau-t*.35;
        const r=((b+.8-t*.26)%1)*scale*.18;
        c.globalAlpha=clamp(r/(scale*.1))*.85;
        spark(c,Math.cos(angle)*r,Math.sin(angle)*r,.65+2*d);
      }
      c.restore();
      c.globalCompositeOperation='lighter';
      const light=unit*(.085+.19*ease(t)+.4*dive);
      glow(c,cx,cy,light,'58,162,255');
      glow(c,cx,cy,light*.42,'159,228,255');
      c.save();c.translate(cx,cy);c.scale(1,.042);
      glow(c,0,0,light*1.52,'140,224,255');c.restore();
      spark(c,cx,cy,light*.44,2.8);
    }else{
      const u=clamp((t-1.87)/2.38);
      const rise=ease((t-3.14)/.75);
      const zoom=1.14-.11*u;
      const sh=Math.max(h,w/1.6)*zoom, sw=sh*1.6;
      if(sea.naturalWidth) c.drawImage(sea,cx-sw*(.456+.057*u),(h-sh)*.77,sw,sh);
      c.globalCompositeOperation='lighter';
      for(const [a,b,d] of dust){
        c.globalAlpha=(.4+.36*Math.cos(a*75+t*2))*d;
        spark(c,((a+1-.08*u)%1)*w,b*h*.74,1+2*d);
      }
      c.globalAlpha=1;
      const flight=1-Math.pow(1-u,2.25);
      const x=w*(-.09+.59*flight),y=h*(.09+.373*flight);
      const angle=Math.atan2(.373*h,.59*w);
      const tail=.79*extent;
      for(const [a,b,d] of dust){
        const lag=(a+t*.6)%1;
        const reach=lag*extent*.58;
        const offset=(b-.5)*(unit*.28*lag+4);
        c.globalAlpha=(1-lag)*(.46+.53*d);
        c.fillStyle=d>.66?'#ffce84':'#6bdcff';
        const px=x-reach*Math.cos(angle)-offset*Math.sin(angle);
        const py=y-reach*Math.sin(angle)+offset*Math.cos(angle);
        c.beginPath();c.ellipse(px,py,1+d*4,.4+d,angle,0,tau);c.fill();
        if(d>.91) spark(c,px,py,3+4*b);
      }
      c.globalAlpha=1;
      for(let i=1;i<=3;i++){
        const k=clamp((t-1.92-i*.15)/1.7);
        comet(c,x-w*(.12+i*.125)*(1-k),y-h*.055*i*(1-k),unit*.034,angle-.055*i,tail*.63,false);
      }
      c.globalAlpha=1-rise;
      comet(c,x,y,unit*.115,angle,tail,false);
      if(rise>0){
        c.globalAlpha=rise;
        comet(c,x,y,unit*.136,angle,tail,true);
        rainbow(c,x,y,unit*(.14+.20*rise),t-3.8);
        glow(c,x,y,unit*.39,'255,104,8',rise);
        glow(c,x,y,unit*.19,'255,194,78',rise);
        for(let i=0;i<6;i++){
          c.save();c.translate(x,y);c.rotate(i*tau/6+t*.06);
          c.scale(1,.012);
          glow(c,0,0,unit*(.25+.15*Math.sin(i*5+t)),'255,209,147');
          c.restore();
        }
        spark(c,x,y,unit*.18,1.65);
      }
    }
    c.globalCompositeOperation='source-over';
    c.globalAlpha=clamp(1-Math.abs(t-1.87)*4.8)+ease((t-3.94)/.42);
    c.fillStyle=t<3?'#eefaff':'#fffbef'; c.fillRect(0,0,w,h);
    c.globalAlpha=1;
  }
  return new Promise(resolve=>{
    const skip=dialog.querySelector('button');
    function end(skipped){
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',fit);
      dialog.oncancel=skip.onclick=null;
      if(dialog.open) dialog.close();
      canvas.width=canvas.height=1;
      resolve(skipped);
    }
    function tick(now){
      if(!isCurrent()) return end(true);
      start??=now;
      const t=(now-start)/1000;
      if(t>=4.36) return end(false);
      try { paint(t); } catch { return end(true); }
      frame=requestAnimationFrame(tick);
    }
    skip.onclick=()=>end(true);
    dialog.oncancel=e=>{e.preventDefault();end(true)};
    dialog.showModal();
    fit();
    window.addEventListener('resize',fit);
    frame=requestAnimationFrame(tick);
  });
}
