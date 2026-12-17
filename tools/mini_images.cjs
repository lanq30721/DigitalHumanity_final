// All transforms are limited to the disposable staging tree. Keep the map unchanged.
const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const settings = {
  'bg/hero.jpg':[1100,84], 'bg/hero-tall.jpg':[619,87],
  'bg/orbit-vault.webp':[1080,84], 'bg/torii-yugure.webp':[1080,84],
  'deco/celestial-gilt.webp':[840,85], 'deco/morandi-melody.webp':[520,79],
  'deco/nanmu-lots.webp':[512,87],
  'moon/dial.webp':[470,80], 'moon/moon.webp':[340,80], 'moon/night-tall.webp':[500,78],
  'oracle/silk.webp':[1570,87], 'oracle/ripple.webp':[510,87],
  'oracle/opal.webp':[1400,80], 'oracle/pluck.webp':[900,80], 'bg/rack-asagiri.webp':[1000,78]
};
for(const light of ['gold','blue','twins']) settings['oracle/'+light+'.webp']=[470,85];
const tarot = fs.readdirSync(path.join(root,'assets/tarot')).filter(n=>n.endsWith('.jpg'));
for(const name of tarot) settings['tarot/'+name]=[368,74];
(async()=>{
  for(const [rel,[width,quality]] of Object.entries(settings)){
    const file = path.join(root,'assets',rel);
    const bytes = fs.readFileSync(file);
    const out = await sharp(bytes).resize({width,withoutEnlargement:true})
      .webp({quality,alphaQuality:78,effort:5}).toBuffer();
    const converted = file.replace(/\.jpg$/,'.webp');
    if(converted===file && out.length>=bytes.length) continue;
    fs.writeFileSync(converted,out);
    if(file!==converted) fs.unlinkSync(file);
  }
  for(const rel of ['css/site.css','index.html','js/sky-motion.js','js/atlas.js','data/draw-pools.json']){
    const file = path.join(root,rel);
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/assets\/(bg\/hero(?:-tall)?|tarot\/[\w${}-]+)\.jpg/g,'assets/$1.webp'));
  }
})().catch(err=>{console.error(err); process.exitCode=1});
