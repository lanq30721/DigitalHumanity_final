// Decorative star rain for the ceremony and its result.
const palette = ['255,247,226', '255,211,142', '180,217,255', '222,194,255', '144,232,237'];
const random = Math.random;
const TAU = Math.PI * 2;

function makeSprite(rgb, flare) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const g = sprite.getContext('2d');
  const halo = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  halo.addColorStop(0, '#fff');
  halo.addColorStop(.18, '#fff');
  halo.addColorStop(.23, 'rgba(' + rgb + ',.88)');
  halo.addColorStop(.47, 'rgba(' + rgb + ',.32)');
  halo.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, 64, 64);

  if (flare) {
    g.fillStyle = 'rgba(' + rgb + ',.95)';
    g.beginPath();
    g.moveTo(32, 2);
    g.quadraticCurveTo(34, 29, 54, 32);
    g.quadraticCurveTo(34, 35, 32, 62);
    g.quadraticCurveTo(30, 35, 10, 32);
    g.quadraticCurveTo(30, 29, 32, 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(32, 32, 3.2, 0, TAU);
    g.fill();
  }
  return sprite;
}

export function createStarlight(canvas) {
  const ctx = canvas.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let scene = '';
  let width = 0, height = 0, ratio = 1;
  let frame = 0, last = 0, time = 0, swell = 0;
  let rain = [], embers = [], sprites;

  function grain(y) {
    const depth = random();
    const flare = depth > .75 && random() < .26;
    const color = Math.floor(random() * (depth > .68 ? palette.length : 3));
    return {
      x: random() * width, y, depth, flare, color,
      phase: random() * TAU, rhythm: 1.3 + random() * 2.6,
      radius: flare ? 13 + depth * 11 : 4.2 + depth * 6.8,
      speed: 13 + depth ** 2 * 82,
      tail: depth > .82 ? 10 + (depth - .82) * 176 : 0,
    };
  }

  function resize() {
    if (!scene || !ctx) return;
    const box = canvas.getBoundingClientRect();
    const nextRatio = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.25 : 2);
    if (width === box.width && height === box.height && ratio === nextRatio && rain.length) return;
    width = box.width;
    height = box.height;
    ratio = nextRatio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.round(Math.min(485, Math.max(144, width * height / 2650)));
    rain = Array.from({ length: count }, () => grain(random() * height));
    embers = [];
  }

  function paint(now) {
    frame = 0;
    const dt = last ? Math.min((now - last) / 1000, .045) : 0;
    last = now;
    time += dt;
    swell = Math.max(0, swell - dt / 1.9);
    const strength = scene === 'draw' ? 1.08 : .94;
    ctx.clearRect(0, 0, width, height);

    for (const p of rain) {
      p.y += p.speed * (1 + swell * .85) * dt;
      p.x += (p.speed * .19 + 8 * Math.sin(time * .68 + p.phase)) * dt;
      if (p.y > height + 26 || p.x > width + 28) Object.assign(p, grain(-12 - random() * 26));
      const twinkle = (.52 + .48 * Math.sin(time * p.rhythm + p.phase)) ** 2;
      const light = (p.flare ? .16 + .84 * twinkle : .57 + .43 * twinkle) * strength * (.58 + p.depth * .56);
      const size = p.radius * (p.flare ? .48 + .52 * twinkle : 1);
      if (p.tail && light > .2) {
        const trail = p.tail * (1 + swell) * (.65 + twinkle * .45);
        ctx.strokeStyle = 'rgb(' + palette[p.color] + ')';
        ctx.globalAlpha = light * .49;
        ctx.lineWidth = .65 + p.depth * .4;
        ctx.beginPath();
        ctx.moveTo(p.x - trail * .17, p.y - trail);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.globalAlpha = Math.min(1, light * (1 + swell * .5));
      ctx.drawImage(sprites[p.color][Number(p.flare)], p.x - size / 2, p.y - size / 2, size, size);
    }

    for (const p of embers) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 74 * dt;
      ctx.globalAlpha = (1 - p.age / p.life) ** 1.6;
      ctx.drawImage(sprites[p.color][Number(p.flare)], p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    embers = embers.filter(p => p.age < p.life);
    ctx.globalAlpha = 1;

    if (!motion.matches) frame = requestAnimationFrame(paint);
  }

  function sync() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    canvas.hidden = !scene || !ctx;
    if (canvas.hidden || document.hidden) return;
    sprites ??= palette.map(rgb => [makeSprite(rgb, false), makeSprite(rgb, true)]);
    resize();
    frame = requestAnimationFrame(paint);
  }

  window.addEventListener('resize', () => {
    if (motion.matches) sync();
    else resize();
  });
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);

  return {
    show(view) {
      const next = view === 'draw' || (view === 'result' && !matchMedia('(max-width:900px)').matches) ? view : '';
      if (scene === next) return;
      scene = next;
      embers = [];
      swell = view === 'result' && !motion.matches ? .7 : 0;
      sync();
    },
    charge() {
      if (!motion.matches) swell = 1;
    },
    burst(element) {
      if (!scene || !ctx || motion.matches || document.hidden) return;
      const bounds = element.getBoundingClientRect();
      const x = bounds.left + bounds.width * .5;
      const y = bounds.top + bounds.height * .41;
      const color = [1, 0, 2][Number(element.dataset.light)];
      for (let i = 0; i < 34; i++) {
        const angle = random() * TAU;
        const speed = 34 + random() * 164;
        const flare = i % 11 === 0;
        embers.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 16,
          age: 0, life: .6 + random() * .9, color: i % 4 ? color : i % palette.length,
          size: flare ? 17 + random() * 13 : 4 + random() * 8, flare,
        });
      }
    },
  };
}
