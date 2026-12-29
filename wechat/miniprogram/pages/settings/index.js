const S = require('../../store'), ai = require('../../ai')

Page(S.page({
  data: { busy: false, agreed: false, error: '', good: '' },
  paint() {
    const { doc } = S, bytes = doc.records.flatMap(r => r.files).reduce((n, f) => n + f.size, 0)
    this.setData({ ai: S.ai(), stored: S.phase === 'open', keep: S.remembered, stats: `${doc.people.length} 位家人 · ${doc.records.length} 条记录 · 附件 ${S.size(bytes)}（最多约 200 MB）` })
  },
  agree() { this.setData({ agreed: !this.data.agreed }) },
  async run(go) {
    if (this.data.busy) return
    this.setData({ busy: true, error: '', good: '' })
    try { await go() } catch (e) { this.setData({ error: e.message }) } finally { this.setData({ busy: false }); this.paint() }
  },
  probe() { this.run(async () => this.setData({ good: '连接正常，正在使用 ' + (await ai.check()).model + '。' })) },
  on() { if (this.data.agreed) this.run(async () => { await ai.check(); await S.save({ ...S.doc, wxai: { on: true, at: Date.now() } }) }) },
  off() { this.run(() => S.save({ ...S.doc, wxai: undefined })) },
  async remember(e) { try { await S.remember(e.detail.value) } catch { S.alert('没有保存成功，请再试一次。') } this.paint() },
  lock() { S.lock() },
  restore() { wx.navigateTo({ url: '/pages/restore/index' }) },
  async backup() {
    if (!this.data.stored) return
    if (this.file) return this.send()
    if (this.data.packing) return
    this.setData({ packing: true })
    try { this.file = await S.backup() } catch (e) { return S.alert(e.message) } finally { this.setData({ packing: false }) }
    // WeChat only opens the share sheet from a tap, so ask for one.
    if (await S.confirm('备份已打包好。点「确定」后，请选择发送给「文件传输助手」。')) this.send()
    else this.file = null
  },
  send() {
    const filePath = this.file
    this.file = null
    wx.shareFileMessage({ filePath, fileName: filePath.split('/').pop(), fail: e => { if (!/cancel/i.test(e.errMsg)) S.alert('没有发送成功，请再点一次「导出加密备份」。') } })
  },
}))
