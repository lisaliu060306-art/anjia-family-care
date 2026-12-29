const S = require('./store'), L = S.L
/** Adds what the screen needs to show next to each lab row. */
exports.lab = it => {
  const st = L.state(it)
  return { ...it, st, word: st === 'high' ? '↑ 偏高' : st === 'low' ? '↓ 偏低' : st ? '异常标记' : '' }
}
