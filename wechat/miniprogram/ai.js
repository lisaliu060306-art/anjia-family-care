// The only file that sends family data anywhere, and only after consent.
const S = require('./store'), L = S.L

async function call(data) {
  if (!wx.cloud) throw Error('请先更新微信到最新版本。')
  let r
  try { r = (await wx.cloud.callFunction({ name: 'anjia', data })).result } catch (e) {
    const m = String(e.errMsg || e.message || '')
    if (/timeout|timed out|超时|-504003/i.test(m)) throw Error('AI 用时太长，请再试一次。如果每次都这样，请把云函数超时时间设为 60 秒。')
    if (/not found|FunctionName|-501000|-504002/i.test(m)) throw Error('云函数 anjia 还没有上传。')
    if (/env|-501001|not init|not enabled/i.test(m)) throw Error('云开发还没有开通。')
    throw Error('连接不到 AI 服务，请检查网络。')
  }
  if (!r || r.error) throw Error(r ? r.error : 'AI 服务暂时不可用。')
  return r
}
exports.check = () => call({ action: 'check' })
exports.chat = async body => { const r = await call({ action: 'chat', ...body }); return { ...r, text: r.text.replace(/\*\*/g, '').trim() } }

// Report pictures pass through cloud storage for a moment. Anything left by a crash is removed next time.
const LEFT = 'uploads'
const left = () => wx.getStorageSync(LEFT) || []
async function forget(ids) {
  if (!ids.length) return
  try {
    const { fileList } = await wx.cloud.deleteFile({ fileList: ids })
    const gone = fileList.filter(f => f.status === 0 || /not exist|-503003/i.test(f.errMsg || '')).map(f => f.fileID)
    wx.setStorageSync(LEFT, left().filter(x => !gone.includes(x)))
  } catch {}
}
exports.tidy = () => forget(left())

/** JPEG, large enough for small print, small enough to send. */
async function shrink(path) {
  const { width, height } = await S.api('getImageInfo', { src: path }), long = Math.max(width, height), k = Math.min(1, 2800 / long)
  const { tempFilePath } = await S.api('compressImage', { src: path, quality: 88, ...(k < 1 && { compressedWidth: Math.round(width * k), compressedHeight: Math.round(height * k) }) })
  return tempFilePath
}
exports.shrink = shrink
exports.scan = async path => {
  await exports.tidy()
  const { fileID } = await wx.cloud.uploadFile({ cloudPath: `scan/${S.uid()}.jpg`, filePath: await shrink(path) }).catch(() => { throw Error('图片没有上传成功，请检查网络。') })
  wx.setStorageSync(LEFT, [...left(), fileID])
  try {
    const both = await Promise.all(['table', 'words'].map(part => call({ action: 'scan', file: fileID, part }).catch(e => ({ e }))))
    if (both[0].e && both[1].e) throw both[0].e
    const [t, w] = both.map(r => L.normalize(r.page || {})), warn = [...new Set([...t.unclear, ...w.unclear])]
    if (both[0].e) warn.push('化验表格没有读出来，请重新识别或手动填写。')
    if (both[1].e) warn.push('医院、日期和正文没有读出来，请重新识别或手动填写。')
    if (both[0].cut) warn.push(`表格太长，只读到前 ${t.items.length} 行，后面的请对照原件补上。`)
    const r = { ...w, items: L.verify(t.items), category: w.category === 'other' ? t.category : w.category, warn }
    if (r.category !== 'photo' && !r.text && !r.items.length && !r.conclusion) throw Error('没有读到文字，请拍清楚一些再试。')
    return r
  } finally { forget([fileID]) }
}
