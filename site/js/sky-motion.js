// 原画的星仪只露出一角。以轴心为原点，镜像补齐内轮，保留外侧金框。
const art = document.querySelector('.sky-art');
const hero = new Image();
hero.onload = () => {
  const wheel = art.querySelector('.armillary canvas').getContext('2d');
  const radius = wheel.canvas.width / 2;
  wheel.translate(radius, radius);
  for (const x of [1, -1]) for (const y of [1, -1]) {
    wheel.save();
    wheel.scale(x, y);
    wheel.drawImage(hero, 1648, 60, 192, 192, -radius, 0, radius, radius);
    wheel.restore();
  }
};
if (!matchMedia('(max-width:600px)').matches) hero.src = new URL('../assets/bg/hero.jpg', import.meta.url);
