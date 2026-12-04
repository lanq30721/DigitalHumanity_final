// 生成日本面板的静态地图（关西—关东一带），输出 site/data/japan-map.json。
// 底图：Natural Earth 1:50m（公有领域，经 world-atlas 包）。正式版可换成国土地理院「地球地図日本」。
// 只取东经 134.9–140.6°、北纬 34.3–36.4° 的本州中部，所有点位都在这个范围内。
//
//   npm i d3-geo topojson-client world-atlas      （在任意目录装一次）
//   node /path/to/tools/build_japan_map.mjs      （在装了这些包的目录下运行）
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const req = createRequire(join(process.cwd(), 'noop.js'));
const d3 = await import(pathToFileURL(req.resolve('d3-geo')));
const topo = await import(pathToFileURL(req.resolve('topojson-client')));
const world = JSON.parse(readFileSync(req.resolve('world-atlas/countries-50m.json'), 'utf8'));

const here = fileURLToPath(new URL('..', import.meta.url));
const sites = JSON.parse(readFileSync(join(here, 'site/data/sites.json'), 'utf8'));
const japan = topo.feature(world, world.objects.countries).features.find(f => f.id === '392');

const [W0, E0, S0, N0] = [134.9, 140.6, 34.3, 36.4];
// 用四个角点做拟合（d3 的球面多边形要求顺时针，用 MultiPoint 可避开绕向问题）
const box = { type: 'MultiPoint', coordinates: [[W0, S0], [E0, S0], [E0, N0], [W0, N0]] };
const W = 1000;
const proj = d3.geoMercator().fitWidth(W, box);
const [[, y0], [, y1]] = d3.geoPath(proj).bounds(box);
const H = Math.round(y1 - y0);
proj.fitSize([W, H], box).clipExtent([[0, 0], [W, H]]);
const path = d3.geoPath(proj).digits(1);
const grat = d3.geoGraticule().extent([[W0 - 1, S0 - 1], [E0 + 1, N0 + 1]]).step([1, 1]);

const r1 = v => Math.round(v * 10) / 10;
const xy = (lon, lat) => proj([lon, lat]).map(r1);

// 每个地名的放大图：把该地的点位投影到 360×240 的小框里，并算出 1 km 的像素长度
const places = sites.jp_places.map(p => {
  const all = sites.jp.filter(s => s.place === p.id && s.lat);
  const km = s => Math.hypot((s.lon - p.lon) * 111.32 * Math.cos(p.lat * Math.PI / 180), (s.lat - p.lat) * 110.57);
  const list = p.radius_km ? all.filter(s => km(s) <= p.radius_km) : all;
  const far = all.filter(s => !list.includes(s)).map(s => ({ id: s.id, km: Math.round(km(s)) }));
  const pad = 0.006;
  const lons = list.map(s => s.lon), lats = list.map(s => s.lat);
  const b = { type: 'MultiPoint', coordinates: [[Math.min(...lons) - pad, Math.min(...lats) - pad], [Math.max(...lons) + pad, Math.max(...lats) + pad]] };
  const local = d3.geoMercator().fitExtent([[30, 30], [330, 210]], b);
  const [cx, cy] = local([p.lon, p.lat]);
  const east = local([p.lon + 1 / (111.32 * Math.cos(p.lat * Math.PI / 180)), p.lat]);
  return {
    id: p.id, name: p.name, xy: xy(p.lon, p.lat),
    detail: { w: 360, h: 240, km: r1(east[0] - cx), sites: list.map(s => ({ id: s.id, xy: local([s.lon, s.lat]).map(r1) })), far },
  };
});

const out = {
  source: 'Natural Earth 1:50m（公有领域）via world-atlas；Web 墨卡托投影；范围 134.9–140.6°E, 34.3–36.4°N',
  w: W, h: H, land: path(japan), graticule: path(grat()),
  sites: sites.jp.filter(s => s.lat).map(s => ({ id: s.id, xy: xy(s.lon, s.lat) })),
  places,
};
writeFileSync(join(here, 'site/data/japan-map.json'), JSON.stringify(out));
console.log(`site/data/japan-map.json  ${W}×${H}  land ${out.land.length} chars, ${out.sites.length} sites`);
