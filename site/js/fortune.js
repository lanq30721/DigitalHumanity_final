// Each scale runs from the lowest to the highest grade.
export const japaneseRanks = ['凶', '末吉', '末小吉', '小吉', '半吉', '吉', '大吉'];
const chineseRanks = [
  ['下签', '中下签', '中签', '中上签', '上签'],
  ['下下', '下平', '下吉', '中平', '上平', '中吉', '上吉', ['大吉', '上上']],
  ['下下', '中平', '中吉', '上吉', '上上'],
];

function normalize(rank, scale) {
  const index = scale.findIndex(level => Array.isArray(level) ? level.includes(rank) : level === rank);
  return index < 0 ? null : index / (scale.length - 1) * 100;
}

export function fortuneScore(results) {
  const record = results.cn?.rec;
  const grade = record?.grade?.trim().split(/\s+/).at(-1);
  const scale = record?.id?.includes('wongtaisin') ? chineseRanks[2]
    : grade?.endsWith('签') ? chineseRanks[0] : chineseRanks[1];
  const china = normalize(grade, scale);
  const japan = normalize(results.jp?.rec?.rank?.trim(), japaneseRanks);
  if (china === null || japan === null) return null;
  return { china, japan, total: (china + japan) / 2 };
}

const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

export function renderFortune(results, { celebrate = false } = {}) {
  const score = fortuneScore(results);
  const readout = document.querySelector('#fortune-score');
  const result = readout.closest('.result');
  readout.hidden = !score;
  result.classList.toggle('has-fortune', !!score);
  result.classList.toggle('dark-fortune', !!score && score.total < 50);
  if (!score) return;

  result.style.setProperty('--fortune-darkness', 1 - score.total / 100);
  readout.querySelector('strong').textContent = format.format(score.total);
  readout.querySelector('small').textContent =
    `中式签 ${format.format(score.china)} · 日本签 ${format.format(score.japan)} · 各占 50%`;

  if (!celebrate) return;
  const lucky = score.total >= 80;
  const unlucky = score.total <= 30;
  if (!lucky && !unlucky) return;
  const dialog = document.querySelector('#fortune-egg');
  const image = dialog.querySelector('img');
  dialog.classList.toggle('lucky', lucky);
  dialog.querySelector('h2').textContent = lucky ? '恭喜好运！' : '今天要加油哦';
  dialog.querySelector('p').textContent = `${format.format(score.total)} 分`;
  image.alt = lucky ? '抱着金色星星的玉桂狗' : '随机打气表情包';
  // 贴图只在本地有（有版权，不进公开仓库）；线上找不到就不显示图片，只留文字
  image.hidden = false;
  image.onerror = () => { image.hidden = true; };
  image.src = lucky ? 'assets/fortune/cinnamoroll-star.webp'
    : `assets/fortune/encouragement-${1 + Math.floor(Math.random() * 7)}.webp`;
  if (!dialog.open) dialog.showModal();
}
