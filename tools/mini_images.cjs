const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const settings = {
  'bg/hero.jpg':[1000,78], 'bg/hero-tall.jpg':[619,80],
  'bg/orbit-vault.webp':[960,76], 'bg/torii-yugure.webp':[960,76],
  'deco/celestial-gilt.webp':[760,78], 'deco/morandi-melody.webp':[520,79],
  'deco/nanmu-lots.webp':[512,87], 'deco/fortune-cn.webp':[640,80],
  'moon/dial.webp':[470,80], 'moon/moon.webp':[340,80], 'moon/night-tall.webp':[500,78],
  'oracle/astral.webp':[1100,74], 'oracle/water.webp':[1100,74], 'oracle/crest.webp':[600,76],
  'bg/rack-asagiri.webp':[1000,78]
};
for(const light of ['gold','blue','twins']) settings['oracle/'+light+'.webp']=[470,82];
const tarot = fs.readdirSync(path.join(root,'assets/tarot')).filter(n=>n.endsWith('.jpg'));
for(const name of tarot) settings['tarot/'+name]=[368,72];
for (const rel of ['assets/gephi/theme-cluster.svg','vendor/lunar.js']) {
  const file=path.join(root,rel);
  const code=fs.readFileSync(file,'utf8');
  if (rel.endsWith('.js') && /[`]|\\\r?\n/.test(code)) continue;
  fs.writeFileSync(file,code.replace(/^[ \t]+/gm,''));
}
function compact(name, fn) {
  const file=path.join(root,'data',name+'.json');
  const obj=JSON.parse(fs.readFileSync(file,'utf8'));
  fn(obj);
  fs.writeFileSync(file,JSON.stringify(obj));
}
compact('draw-pools',({pools:{cn}})=>{
  if(cn.records && cn.sets?.guanyin && JSON.stringify(cn.records)===JSON.stringify(cn.sets.guanyin.records)) delete cn.records;
});
compact('archive',data=>{
  const keys=[...new Set(data.items.flatMap(Object.keys))];
  data.fields=keys;
  data.items=data.items.map(item=>{
    const row=keys.map(key=>item[key]);
    while(row.length && row[row.length-1]===undefined) row.pop();
    if(row.includes(undefined)) throw Error('Non-contiguous archive fields');
    return row;
  });
});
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
