// Offline sky artwork for the draw sequence. Run from web/ with Playwright and Chrome.
const {chromium}=require('playwright');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const page=await browser.newPage();
  for(const vortex of [true,false]){
   const uri=await page.evaluate(vortex=>{
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    const w=c.width=vortex?1280:1920,h=c.height=vortex?1280:1200;
    const img=ctx.createImageData(w,h);
    let seed=6731;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const values=Float32Array.from({length:65536},()=>random()*2-1);
    const mix=(a,b,t)=>a+(b-a)*t;
    const sat=t=>Math.max(0,Math.min(1,t));
    const smooth=t=>t*t*(3-2*t);
    function noise(x,y){
      const X=Math.floor(x),Y=Math.floor(y);
      const i=(Y*256+X)&65535;
      const u=smooth(x-X),v=smooth(y-Y);
      return mix(mix(values[i],values[i+1&65535],u),mix(values[i+256&65535],values[i+257&65535],u),v);
    }
    function fbm(x,y,n=6){
      let t=0,a=.58;
      while(n--){t+=a*noise(x,y);const u=x*1.68-y*1.27+13;y=y*1.68+x*1.27+52;x=u;a*=.51}
      return t;
    }
    const blue=[13,21,70],sky=[66,142,235],white=[254,254,255],shade=[80,136,222];
    const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
    // Clouds are layered height fields lit from their upper or inner edge.
    const field=new Float32Array(w*h),rad=new Float32Array(w*h),mist=new Float32Array(w*h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const id=j*w+i,x=(i-w*.5)/h,y=j/h;
      if(vortex){
        const r=rad[id]=Math.hypot(x,y-.5);
        const theta=Math.atan2(y-.5,x)+r*1.25;
        const X=Math.cos(theta),Y=Math.sin(theta);
        const a=fbm(4*X+r*3,4*Y-r*5);
        const b=fbm(X*r*13+.32*a,Y*r*13+.24*a,7);
        field[id]=r-.146+.021*a+.09*b+.006*noise(X*14,Y*14);
        mist[id]=fbm(6*X,6*Y+r*6)+.3*fbm(37*X,37*Y);
      }else{
        const a=fbm(x*6,y*7);
        mist[id]=fbm(3*x,15*y+2*a);
        const bulge=.22*Math.exp(-Math.pow((x-.21)*7,2))+.135*Math.exp(-Math.pow((x+.34)*9,2));
        const b=fbm(x*15+1.45*a,y*15+a,7);
        field[id]=y-.834+.08*x+bulge+.063*a+.074*b;
      }
    }
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const id=j*w+i,x=(i-w*.5)/h,y=j/h,r=rad[id],m=mist[id],f=field[id];
      const dx=vortex?x/(r+.001):.44,dy=vortex?(y-.5)/(r+.001):1;
      const slope=d=>(f-(field[id-Math.round(d*dy)*w-Math.round(d*dx)]??f))*h/d;
      const sun=sat(.15+.14*slope(18)+.09*slope(5)+.031*slope(1));
      let col;
      if(vortex){
        const glow=sat((r-.028)*8+.16*m);
        col=blend([10,25,74],[119,202,255],glow);
        const streak=sat((m+.12)*1.1)*sat((r-.022)*11)*sat(1.8-r*10);
        col=blend(col,white,sat(streak*.72+.55*glow**3));
        const edge=sat(1-f*21);
        const light=sat(.27+sun*.7+edge*.6+.08*m);
        const cloud=blend([59,131,217],[240,253,255],light);
        col=blend(col,cloud,smooth(sat((f+.015)*66)));
        col=blend(col,[96,168,244],sat((r-.27)*3)*.77);
      }else{
        col=blend(blue,sky,sat((y+.075*x)*1.25)**1.45);
        col=blend(col,[183,219,255],sat((y-.54)*3.4+.15*m)**2);
        const line=y-.793+.08*x+.023*m+.019*noise(24*x,y*9);
        col=blend(col,[225,242,255],.8*sat(line*260)*sat(1-line*17));
        const cloud=blend(shade,white,sat(.24+.65*sun+.49*sat(1-f*19)-f*.8));
        col=blend(col,cloud,smooth(sat((f+.001)*520)));
        col=blend(col,[168,201,255],sat((y-.8)*3));
      }
      const grain=(random()-.5)*3;
      for(let k=0;k<3;k++) img.data[4*id+k]=col[k]+grain;
      img.data[4*id+3]=255;
    }
    ctx.putImageData(img,0,0);
    return c.toDataURL('image/webp',.91).split(',')[1];
   },vortex);
   fs.writeFileSync('site/assets/bg/'+(vortex?'sky-well':'cloud-sea')+'.webp',Buffer.from(uri,'base64'));
  }
 } finally {await browser.close()}
})();
