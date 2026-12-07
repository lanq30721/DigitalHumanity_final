// 抽签：均匀随机。两种模式——
//  1) 普通随机：crypto.getRandomValues，每次都不同。
//  2) 一事一签：用「日期｜昵称｜生辰｜问题｜签系｜第几次」做种子，同样的输入当天得到同一支签。
//     每支签被抽中的概率仍然相同（哈希近似均匀），只是结果可复现，让昵称和生辰有了作用而不假装算命。

// cyrb53：53 位字符串哈希（公有领域）
export function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

// mulberry32：由 32 位种子生成 [0,1) 序列
export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cryptoRandom() {
  const u = new Uint32Array(1);
  crypto.getRandomValues(u);
  return u[0] / 4294967296;
}

// 返回 { index, orient, code }；code 是可展示的「签码」，种子模式下同输入同签码
export function draw(poolSize, { seedParts = null, withOrientation = false } = {}) {
  let rand, code;
  if (seedParts) {
    const h = cyrb53(seedParts.join('｜'));
    rand = mulberry32(h % 4294967296);
    code = h.toString(36).slice(-6).toUpperCase();
  } else {
    rand = cryptoRandom;
    code = Math.floor(cryptoRandom() * 2176782336).toString(36).padStart(6, '0').toUpperCase();
  }
  const index = Math.floor(rand() * poolSize);
  const orient = withOrientation ? (rand() < 0.5 ? 'up' : 'rev') : null;
  return { index, orient, code };
}
